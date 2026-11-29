import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Ledger } from "../src/ledger.ts";
import { NETWORKS } from "../src/networks.ts";
import { payFetch, type PayDeps } from "../src/pay.ts";
import { chooseRequirement, patchEnvelope, readChallenge } from "../src/x402.ts";

const net = NETWORKS.testnet;
const USDC = net.stablecoins[0].address;
const URL_ = "https://gateway.usebuy.ai/v1/social/x/posts/search";
const resource = { serviceName: "buy", tags: ["search"], url: URL_, description: "Search X posts", mimeType: "application/json" };

const challenge = (amount = "5000", extra: object[] = []) => ({
  x402Version: 2,
  error: "",
  resource,
  accepts: [
    { scheme: "exact", network: "eip155:42220", amount, asset: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C", payTo: "0xSeller", extra: { name: "USDC", version: "2" } },
    { scheme: "exact", network: "eip155:11142220", amount, asset: USDC, payTo: "0xSeller", extra: { name: "USDC", version: "2" } },
    ...extra,
  ],
});
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64");
const r402 = (c = challenge()) => new Response("{}", { status: 402, headers: { "payment-required": b64(c) } });

function setup(seller: (init?: RequestInit) => Response, policy = { dailyCapUsd: 1, askAboveUsd: 0.1, allowHosts: ["gateway.usebuy.ai"] }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "allowance-"));
  const ledger = new Ledger(path.join(dir, "l.db"));
  let signs = 0;
  const calls: RequestInit[] = [];
  const deps: PayDeps = {
    net, policy, ledger,
    sign: async () => { signs++; return "SIGNED"; },
    fetch: (async (_u: string, init?: RequestInit) => { calls.push(init ?? {}); return seller(init); }) as typeof fetch,
  };
  return { deps, ledger, calls, signs: () => signs };
}

const paid = (init?: RequestInit) => { const h = init?.headers as Record<string, string> | undefined; return h?.["PAYMENT-SIGNATURE"] === "SIGNED" && !("X-PAYMENT" in h); };

test("readChallenge reads the v2 header and keeps resource verbatim", async () => {
  const c = await readChallenge(r402());
  assert.equal(c?.x402Version, 2);
  assert.deepEqual(c?.resource, resource);
});

test("chooseRequirement picks our chain and a known stablecoin", async () => {
  const ch = chooseRequirement((await readChallenge(r402()))!, net);
  assert.equal(ch?.requirement.network, "eip155:11142220");
  assert.equal(ch?.usd, 0.005);
});

test("patchEnvelope restores the seller's resource and drops v2 top-level scheme/network", () => {
  const p = patchEnvelope({ x402Version: 2, scheme: "exact", network: "x", resource: { url: URL_ }, payload: {} }, { x402Version: 2, resource, accepts: [] });
  assert.deepEqual(p.resource, resource);
  assert.equal("scheme" in p, false);
});

test("free responses pass through without signing", async () => {
  const s = setup(() => new Response("ok", { status: 200 }));
  const r = await payFetch(s.deps, { url: URL_, reason: "test" });
  assert.equal(r.outcome, "free");
  assert.equal(s.signs(), 0);
});

test("pays once, records a settled receipt with the tx", async () => {
  const s = setup((init) =>
    paid(init) ? new Response('{"ok":1}', { status: 200, headers: { "payment-response": b64({ success: true, transaction: "0xabc" }) } }) : r402(),
  );
  const r = await payFetch(s.deps, { url: URL_, method: "POST", body: "{}", reason: "research celo" });
  assert.equal(r.outcome, "paid");
  assert.equal(s.signs(), 1);
  const [rc] = s.ledger.receipts();
  assert.equal(rc.status, "settled");
  assert.equal(rc.tx, "0xabc");
  assert.equal(rc.reason, "research celo");
  assert.equal(s.ledger.spentSince(0, net.chainId), 0.005);
});

test("a second 402 is a failure, never a second signature, and still counts against the cap", async () => {
  const s = setup(() => r402({ ...challenge(), error: "verify_payment_failed: no_matching_requirements" }));
  const r = await payFetch(s.deps, { url: URL_, reason: "x" });
  assert.equal(r.outcome, "failed");
  assert.match((r as { reason: string }).reason, /no_matching_requirements/);
  assert.equal(s.signs(), 1);
  assert.equal(s.ledger.spentSince(0, net.chainId), 0.005);
});

test("over ask-first creates an approval; approved retry pays; approval is single-use", async () => {
  const s = setup((init) => (paid(init) ? new Response("ok", { status: 200 }) : r402(challenge("500000"))));
  const r1 = await payFetch(s.deps, { url: URL_, reason: "big dataset" });
  assert.equal(r1.outcome, "needs_approval");
  const id = (r1 as { approvalId: string }).approvalId;

  const early = await payFetch(s.deps, { url: URL_, reason: "big dataset", approvalId: id });
  assert.equal(early.outcome, "refused");

  s.ledger.decide(id, "approved");
  const r2 = await payFetch(s.deps, { url: URL_, reason: "big dataset", approvalId: id });
  assert.equal(r2.outcome, "paid");
  const again = await payFetch(s.deps, { url: URL_, reason: "big dataset", approvalId: id });
  assert.equal(again.outcome, "refused");
});

test("daily cap refuses without signing", async () => {
  const s = setup(() => r402(challenge("50000")), { dailyCapUsd: 0.06, askAboveUsd: 1, allowHosts: ["gateway.usebuy.ai"] });
  s.deps.sign = async () => "SIGNED";
  s.deps.fetch = (async (_u: string, init?: RequestInit) => (paid(init) ? new Response("ok") : r402(challenge("50000")))) as typeof fetch;
  assert.equal((await payFetch(s.deps, { url: URL_, reason: "a" })).outcome, "paid");
  const r = await payFetch(s.deps, { url: URL_, reason: "b" });
  assert.equal(r.outcome, "refused");
  assert.match((r as { reason: string }).reason, /daily cap/);
});

test("no payable option on our chain is refused", async () => {
  const c = { ...challenge(), accepts: [challenge().accepts[0]] };
  const s = setup(() => r402(c));
  const r = await payFetch(s.deps, { url: URL_, reason: "x" });
  assert.equal(r.outcome, "refused");
  assert.equal(s.signs(), 0);
});

test("quote pays nothing and reports the decision", async () => {
  const s = setup(() => r402());
  const r = await payFetch(s.deps, { url: URL_, reason: "q", quoteOnly: true });
  assert.equal(r.outcome, "quote");
  assert.equal((r as { decision: string }).decision, "pay");
  assert.equal(s.signs(), 0);
  assert.equal(s.ledger.receipts().length, 0);
});

test("a paid call the seller cannot serve is a failure, not 'paid'", async () => {
  const s = setup((init) => (paid(init) ? new Response('{"error":"provider_error","paymentSettled":false}', { status: 502 }) : r402()));
  const r = await payFetch(s.deps, { url: URL_, reason: "x" });
  assert.equal(r.outcome, "failed");
  assert.match((r as { reason: string }).reason, /did not settle/);
  assert.equal(s.ledger.receipts()[0].status, "failed");
});
