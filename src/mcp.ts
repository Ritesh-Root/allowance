/**
 * MCP server: what the agent sees. It holds the session key only; it cannot grant, revoke,
 * change policy or approve its own requests. Those are owner commands in the CLI.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { NETWORKS } from "./networks.js";
import { Ledger, startOfUtcDay } from "./ledger.js";
import { ledgerPath, readConfig } from "./store.js";
import { payFetch } from "./pay.js";
import { balances, loadSession, sessionSigner } from "./wallet.js";

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });

export async function runMcp() {
  const ledger = new Ledger(ledgerPath());
  const server = new McpServer({ name: "allowance", version: "0.1.0" });

  const deps = () => {
    const cfg = readConfig(); // re-read each call so owner policy changes apply at once
    const net = NETWORKS[cfg.network];
    const session = loadSession(cfg);
    if (cfg.sessionExpiry && cfg.sessionExpiry * 1000 < Date.now()) throw new Error("The session expired. Ask the owner to run `allowance grant`.");
    return { cfg, net, deps: { net, policy: cfg.policy, ledger, sign: sessionSigner(session) } };
  };

  const httpArgs = {
    url: z.string().url().describe("The paid API endpoint"),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
    headers: z.record(z.string(), z.string()).optional(),
    body: z.string().optional().describe("Raw request body, e.g. a JSON string"),
  };

  server.registerTool(
    "allowance_status",
    { description: "Show the agent's allowance: wallet, balance, how much of today's cap is left, expiry, allowlist and ask-first limit. Call this before planning paid work." },
    async () => {
      const cfg = readConfig();
      const net = NETWORKS[cfg.network];
      const spent = ledger.spentSince(startOfUtcDay(Date.now()), net.chainId);
      let bal: unknown = "unavailable";
      try { bal = await balances(cfg); } catch (e) { bal = `unavailable: ${(e as Error).message.split("\n")[0]}`; }
      return text({
        network: cfg.network, wallet: cfg.wallet, agentId: cfg.agentId ?? null, balance: bal,
        today: { spentUsd: +spent.toFixed(6), capUsd: cfg.policy.dailyCapUsd, leftUsd: +Math.max(cfg.policy.dailyCapUsd - spent, 0).toFixed(6) },
        askAboveUsd: cfg.policy.askAboveUsd, allowHosts: cfg.policy.allowHosts,
        session: cfg.session ? { expires: cfg.sessionExpiry ? new Date(cfg.sessionExpiry * 1000).toISOString() : null } : "none: owner must run `allowance grant`",
        pendingApprovals: ledger.approvals("pending").length,
      });
    },
  );

  server.registerTool(
    "allowance_quote",
    { description: "Ask a URL its x402 price and whether the owner's policy would allow paying it. Pays nothing.", inputSchema: httpArgs },
    async (a) => {
      const { deps: d } = deps();
      return text(await payFetch(d, { ...a, reason: "quote", quoteOnly: true }));
    },
  );

  server.registerTool(
    "allowance_pay_fetch",
    {
      description:
        "Fetch a URL and, if it answers HTTP 402, pay for it from the allowance (x402, USD stablecoin on Celo) within the owner's rules, then return the content and a receipt. " +
        "Pays at most once per call. If the result is needs_approval, tell the user the approval id and wait; retry with approval_id after they approve.",
      inputSchema: {
        ...httpArgs,
        reason: z.string().min(3).describe("One line: what this purchase is for. The owner reads it on the receipt."),
        approval_id: z.string().optional().describe("Owner-approved id from an earlier needs_approval result"),
      },
    },
    async (a) => {
      const { deps: d } = deps();
      const res = await payFetch(d, { url: a.url, method: a.method, headers: a.headers, body: a.body, reason: a.reason, approvalId: a.approval_id });
      if (res.outcome === "needs_approval") {
        return text({ ...res, tellTheUser: `Approval needed: ${res.reason}. Owner runs: allowance approve ${res.approvalId}` });
      }
      return text(res);
    },
  );

  server.registerTool(
    "allowance_receipts",
    {
      description: "List recent payments with reason, amount, status and transaction.",
      inputSchema: { limit: z.number().int().min(1).max(100).default(20) },
    },
    async (a) => text(ledger.receipts(a.limit)),
  );

  await server.connect(new StdioServerTransport());
}
