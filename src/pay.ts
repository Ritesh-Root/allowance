/**
 * payFetch: the one thing the agent does. Fetch a URL; if it answers 402, check the owner's policy,
 * sign once from the session key, retry once, and write a receipt either way.
 *
 * Wallet access is injected (`sign`), so this file is testable without a chain.
 */
import { decide, type Policy } from "./policy.js";
import { startOfUtcDay, type Ledger, type Receipt } from "./ledger.js";
import { chooseRequirement, readChallenge, readSettlement, type Challenge, type Requirement } from "./x402.js";
import type { AllowanceNetwork } from "./networks.js";

export type SignFn = (req: Requirement, challenge: Challenge) => Promise<string>;

export type PayDeps = {
  net: AllowanceNetwork;
  policy: Policy;
  ledger: Ledger;
  sign: SignFn;
  fetch?: typeof fetch;
  now?: () => number;
};

export type PayRequest = {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  /** Why the agent is buying this. Goes on the receipt the owner reads. */
  reason: string;
  /** An approval id the owner said yes to. */
  approvalId?: string;
  /** Read the price and the policy decision, pay nothing. */
  quoteOnly?: boolean;
};

export type PayResult =
  | { outcome: "free"; httpStatus: number; body: string }
  | { outcome: "quote"; priceUsd: number; token: string; payTo: string; decision: string; reason?: string }
  | { outcome: "paid"; httpStatus: number; body: string; receipt: Receipt; explorer?: string }
  | { outcome: "needs_approval"; priceUsd: number; reason: string; approvalId: string }
  | { outcome: "refused"; reason: string; receipt?: Receipt }
  | { outcome: "failed"; reason: string; httpStatus?: number; body?: string; receipt?: Receipt };

const MAX_BODY = 20_000;
const clip = (s: string) => (s.length > MAX_BODY ? s.slice(0, MAX_BODY) + `\n…[${s.length - MAX_BODY} more chars]` : s);

export async function payFetch(d: PayDeps, r: PayRequest): Promise<PayResult> {
  const f = d.fetch ?? fetch;
  const now = d.now ?? Date.now;
  const host = new URL(r.url).host;
  const init: RequestInit = { method: r.method ?? "GET", headers: r.headers, body: r.body };

  const first = await f(r.url, init);
  if (first.status !== 402) return { outcome: "free", httpStatus: first.status, body: clip(await first.text()) };

  const challenge = await readChallenge(first);
  if (!challenge) return { outcome: "failed", reason: "402 without a readable x402 challenge", httpStatus: 402 };
  const choice = chooseRequirement(challenge, d.net);
  if (!choice) {
    const offered = challenge.accepts.map((a) => `${a.network}:${a.asset}`).join(", ");
    return { outcome: "refused", reason: `no payable option on ${d.net.name} in ${d.net.stablecoins.map((s) => s.symbol).join("/")} (offered: ${offered})` };
  }

  let approved = false;
  if (r.approvalId) {
    const ap = d.ledger.approval(r.approvalId);
    if (!ap) return { outcome: "refused", reason: `unknown approval ${r.approvalId}` };
    if (ap.status !== "approved") return { outcome: "refused", reason: `approval ${ap.id} is ${ap.status}` };
    if (ap.host !== host || choice.usd > ap.max_usd + 1e-12) return { outcome: "refused", reason: `approval ${ap.id} covers ${ap.host} up to $${ap.max_usd}, not this request` };
    approved = true;
  }

  const spentToday = d.ledger.spentSince(startOfUtcDay(now()), d.net.chainId);
  const decision = decide({ host, amountUsd: choice.usd, spentTodayUsd: spentToday, approved }, d.policy);

  if (r.quoteOnly) {
    return { outcome: "quote", priceUsd: choice.usd, token: choice.coin.symbol, payTo: choice.requirement.payTo, decision: decision.action, reason: "reason" in decision ? decision.reason : undefined };
  }

  const base = {
    ts: now(), url: r.url, host, method: init.method as string, reason: r.reason, token: choice.coin.symbol,
    amount_atomic: choice.atomic.toString(), amount_usd: choice.usd, pay_to: choice.requirement.payTo,
    tx: null, http_status: null, chain_id: d.net.chainId,
  };

  if (decision.action === "deny") {
    const receipt = d.ledger.addReceipt({ ...base, status: "refused", error: decision.reason });
    return { outcome: "refused", reason: decision.reason, receipt };
  }
  if (decision.action === "ask") {
    const ap = d.ledger.requestApproval({ host, url: r.url, max_usd: choice.usd, reason: `${r.reason} (${decision.reason})` }, now());
    return { outcome: "needs_approval", priceUsd: choice.usd, reason: decision.reason, approvalId: ap.id };
  }

  let header: string;
  try {
    header = await d.sign(choice.requirement, challenge);
  } catch (e) {
    const msg = e instanceof Error ? e.message.split("\n")[0] : String(e);
    const receipt = d.ledger.addReceipt({ ...base, status: "refused", error: `signer refused: ${msg}` });
    return { outcome: "refused", reason: `signer refused: ${msg}`, receipt };
  }
  // Counted from the moment it is signed: the authorization can settle even if the retry fails.
  const receipt = d.ledger.addReceipt({ ...base, status: "signed", error: null });
  if (approved && r.approvalId) d.ledger.decide(r.approvalId, "used", now());

  // One header, chosen by version. buy reads X-PAYMENT as v1 and rejects a v2 envelope sent in it
  // (`no_matching_requirements`), even when PAYMENT-SIGNATURE carries the same value.
  const headerName = challenge.x402Version >= 2 ? "PAYMENT-SIGNATURE" : "X-PAYMENT";
  const second = await f(r.url, { ...init, headers: { ...(r.headers ?? {}), [headerName]: header } });
  const settlement = readSettlement(second);
  const body = clip(await second.text());

  if (second.status === 402 || settlement?.success === false) {
    // Pay once per call: never re-sign here. A seller that broadcast and still said 402 would collect twice.
    const err = (await readChallenge(new Response(null, { status: 402, headers: second.headers })))?.error ?? settlement?.errorReason ?? "seller rejected the payment";
    d.ledger.updateReceipt(receipt.id, { status: "failed", http_status: second.status, error: err, tx: settlement?.transaction ?? null });
    return { outcome: "failed", reason: err, httpStatus: second.status, body, receipt: { ...receipt, status: "failed", error: err } };
  }

  const tx = settlement?.transaction ?? null;
  if (!second.ok) {
    // Paid-for call that the seller could not serve. Kept counted: the authorization stays valid
    // until its deadline. The note tells the owner whether the seller says it settled.
    const err = `seller answered ${second.status}${/"paymentSettled"\s*:\s*false/.test(body) ? " and says the payment did not settle" : ""}: ${body.slice(0, 200)}`;
    d.ledger.updateReceipt(receipt.id, { status: "failed", http_status: second.status, error: err, tx });
    return { outcome: "failed", reason: err, httpStatus: second.status, body, receipt: { ...receipt, status: "failed", error: err, tx } };
  }
  d.ledger.updateReceipt(receipt.id, { status: "settled", http_status: second.status, tx });
  const final = { ...receipt, status: "settled" as const, http_status: second.status, tx };
  return { outcome: "paid", httpStatus: second.status, body, receipt: final, explorer: tx ? d.net.explorerTx(tx) : undefined };
}
