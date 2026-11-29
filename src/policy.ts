/** The owner's rules. Pure: no I/O, so it is easy to test and to explain. */

export type Policy = {
  /** Hard ceiling for all x402 spend in one UTC day. Never exceeded, even with approval. */
  dailyCapUsd: number;
  /** Payments above this wait for the owner's yes. */
  askAboveUsd: number;
  /** Sellers the agent may pay without asking. Host names, e.g. "gateway.usebuy.ai". */
  allowHosts: string[];
};

export const DEFAULT_POLICY: Policy = {
  dailyCapUsd: 1,
  askAboveUsd: 0.1,
  allowHosts: ["gateway.usebuy.ai"],
};

export type PayIntent = {
  host: string;
  amountUsd: number;
  spentTodayUsd: number;
  /** An owner approval that covers this host and amount. */
  approved: boolean;
};

export type Decision =
  | { action: "pay" }
  | { action: "ask"; reason: string }
  | { action: "deny"; reason: string };

const usd = (n: number) => `$${n.toFixed(n < 0.01 ? 4 : 2)}`;

export function hostAllowed(host: string, allowHosts: string[]): boolean {
  const h = host.toLowerCase();
  return allowHosts.some((a) => {
    const x = a.toLowerCase();
    return h === x || (x.startsWith("*.") && h.endsWith(x.slice(1)));
  });
}

export function decide(i: PayIntent, p: Policy): Decision {
  if (!(i.amountUsd >= 0)) return { action: "deny", reason: "price could not be read" };
  const left = p.dailyCapUsd - i.spentTodayUsd;
  if (i.amountUsd > left + 1e-12) {
    return { action: "deny", reason: `daily cap: costs ${usd(i.amountUsd)}, ${usd(Math.max(left, 0))} of ${usd(p.dailyCapUsd)} left today` };
  }
  if (i.approved) return { action: "pay" };
  if (!hostAllowed(i.host, p.allowHosts)) return { action: "ask", reason: `${i.host} is not on the allowlist` };
  if (i.amountUsd > p.askAboveUsd + 1e-12) return { action: "ask", reason: `${usd(i.amountUsd)} is above the ask-first limit of ${usd(p.askAboveUsd)}` };
  return { action: "pay" };
}
