#!/usr/bin/env node
/** Owner CLI. The agent uses the MCP server (`allowance mcp`); everything else here is for the human. */
import { parseArgs } from "node:util";
import { NETWORKS, type NetworkName } from "./networks.js";
import { Ledger, startOfUtcDay } from "./ledger.js";
import { hasConfig, home, ledgerPath, readConfig, writeConfig } from "./store.js";
import { balances, grant, initWallet, revoke } from "./wallet.js";

const HELP = `allowance: pocket money for AI agents (Celo + Altana + x402)

Owner commands
  init [--network testnet|mainnet]     create the agent wallet (no transaction)
  grant --daily <usd> --days <n>       give the agent a capped, expiring session key (1 tx)
  revoke                               kill the session on-chain (1 tx)
  status                               wallet, balance, spend today, session, policy
  receipts [--limit n]                 what the agent bought, and why
  approvals                            pending ask-first requests
  approve <id> | deny <id>             answer one
  policy [--ask-above usd] [--allow host,..] [--disallow host,..]
  dashboard                            local web page: spend, receipts, approve/deny, revoke

Agent
  mcp                                  run the MCP server (stdio)
  install-claude                       print the command to add it to Claude Code

Config dir: ${home()}`;

const out = (v: unknown) => console.log(typeof v === "string" ? v : JSON.stringify(v, null, 2));
const usd = (n: number) => `$${n.toFixed(n < 0.01 && n > 0 ? 4 : 2)}`;

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      network: { type: "string", default: "testnet" },
      daily: { type: "string" },
      days: { type: "string", default: "7" },
      limit: { type: "string", default: "20" },
      "ask-above": { type: "string" },
      allow: { type: "string" },
      disallow: { type: "string" },
      force: { type: "boolean", default: false },
    },
  });

  switch (cmd) {
    case "init": {
      if (hasConfig() && !values.force) throw new Error(`A wallet already exists in ${home()}. Use --force to replace it (the old keys are overwritten).`);
      const network = values.network as NetworkName;
      if (!NETWORKS[network]) throw new Error("--network must be testnet or mainnet");
      const cfg = await initWallet(network);
      out(`Wallet created on Celo ${network}: ${cfg.wallet}
Fund it with a little USDC${network === "testnet" ? " (and test CELO for relay fees)" : ""}, then run:
  allowance grant --daily 1 --days 7
Never send transactions from this wallet with another tool: it is an EIP-7702 account.`);
      return;
    }
    case "grant": {
      if (!values.daily) throw new Error("--daily <usd> is required, e.g. --daily 1");
      const dailyCapUsd = Number(values.daily);
      const days = Number(values.days);
      if (!(dailyCapUsd > 0) || !(days > 0)) throw new Error("--daily and --days must be positive numbers");
      const r = await grant({ dailyCapUsd, days }, (s) => process.stderr.write(`  ${s}\n`));
      out(`Session granted: ${usd(dailyCapUsd)}/day, expires ${new Date(r.expiry * 1000).toISOString()}
  tx: ${r.explorer ?? r.tx ?? "(none)"}${r.agentId ? `\n  ERC-8004 agent id: ${r.agentId}` : ""}`);
      return;
    }
    case "revoke": {
      const r = await revoke();
      out(`Session revoked. ${r.explorer ?? r.tx ?? ""}`);
      return;
    }
    case "status": {
      const cfg = readConfig();
      const net = NETWORKS[cfg.network];
      const ledger = new Ledger(ledgerPath());
      const spent = ledger.spentSince(startOfUtcDay(Date.now()), net.chainId);
      const b = await balances(cfg).catch((e) => ({ error: (e as Error).message.split("\n")[0] }));
      out({
        network: cfg.network, wallet: cfg.wallet, agentId: cfg.agentId ?? null, balance: b,
        today: `${usd(spent)} of ${usd(cfg.policy.dailyCapUsd)}`,
        session: cfg.session ? `active until ${new Date((cfg.sessionExpiry ?? 0) * 1000).toISOString()}` : "none",
        policy: cfg.policy,
        pendingApprovals: ledger.approvals("pending").map((a) => a.id),
      });
      return;
    }
    case "receipts": {
      const ledger = new Ledger(ledgerPath());
      const net = NETWORKS[readConfig().network];
      const rows = ledger.receipts(Number(values.limit));
      if (!rows.length) return out("No payments yet.");
      for (const r of rows) {
        out(`${new Date(r.ts).toISOString()}  ${r.status.padEnd(8)} ${usd(r.amount_usd).padStart(8)} ${r.token ?? ""}  ${r.host}
    why: ${r.reason}${r.tx ? `\n    tx:  ${net.explorerTx(r.tx)}` : ""}${r.error ? `\n    note: ${r.error}` : ""}`);
      }
      return;
    }
    case "approvals": {
      const rows = new Ledger(ledgerPath()).approvals("pending");
      if (!rows.length) return out("Nothing waiting.");
      for (const a of rows) out(`${a.id}  up to ${usd(a.max_usd)}  ${a.host}\n    ${a.reason}\n    ${a.url}`);
      return;
    }
    case "approve":
    case "deny": {
      const id = positionals[0];
      if (!id) throw new Error(`usage: allowance ${cmd} <approval id>`);
      const ledger = new Ledger(ledgerPath());
      const a = ledger.approval(id);
      if (!a) throw new Error(`no approval ${id}`);
      if (a.status !== "pending") throw new Error(`${id} is already ${a.status}`);
      ledger.decide(id, cmd === "approve" ? "approved" : "denied");
      out(`${id} ${cmd === "approve" ? "approved" : "denied"}: ${a.host} up to ${usd(a.max_usd)}`);
      return;
    }
    case "policy": {
      const cfg = readConfig();
      const p = { ...cfg.policy };
      if (values["ask-above"]) p.askAboveUsd = Number(values["ask-above"]);
      const split = (s?: string) => (s ? s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean) : []);
      p.allowHosts = [...new Set([...p.allowHosts, ...split(values.allow)])].filter((h) => !split(values.disallow).includes(h));
      writeConfig({ ...cfg, policy: p });
      out({ policy: p, note: "The daily cap is part of the on-chain session; change it with `allowance grant`." });
      return;
    }
    case "dashboard": {
      const { runDashboard } = await import("./dashboard.js");
      out(`Dashboard: ${await runDashboard(Number(process.env.ALLOWANCE_DASHBOARD_PORT ?? 4402))}\n(local only; Ctrl+C to stop)`);
      return;
    }
    case "mcp": {
      const { runMcp } = await import("./mcp.js");
      await runMcp();
      return;
    }
    case "install-claude":
      out(`claude mcp add allowance -- npx -y allowance-agent mcp`);
      return;
    default:
      out(HELP);
  }
}

main().catch((e) => {
  console.error(`error: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  process.exit(1);
});
