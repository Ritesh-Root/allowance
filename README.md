# Allowance

**Pocket money for AI agents.** Give your coding agent (Claude Code, Cursor, Codex, any MCP client) a
small, capped, expiring, revocable wallet on Celo. It pays for APIs per request over **x402** without
stopping to ask you, inside the rules you set, and keeps a receipt for every cent with the reason it bought it.

Built for the Celo **Agents Open for Business** hackathon (Altana Smart Agentic Wallets track).

## Why

Agents stall at every paywall: a paid search, a dataset, an inference call, a browser session.
Today the choices are "hand the agent your card" or "do that step yourself". Allowance is the middle:
an allowance with rules, like pocket money.

## How it works

```
 you (owner)                                   your agent
 ───────────                                   ──────────
 allowance init        → Altana smart wallet on Celo (EIP-7702, you hold the key)
 fund it with a few USDC
 allowance grant --daily 1 --days 7
                       → session key: $1/day cap, expires in 7 days (1 tx, enforced by Altana)
                                               allowance_pay_fetch(url, reason)
                                                 → 402? read price
                                                 → your policy: allowlist, ask-first, daily cap
                                                 → sign once with the session key (ERC-1271)
                                                 → receipt: what, why, how much, tx
 allowance receipts    ← every payment and its reason
 allowance approve <id>← anything above your ask-first limit or to a new seller
 allowance revoke      → kill switch (1 tx)
```

## Quick start (testnet)

```bash
npm i -g allowance-agent            # or: npx tsx src/cli.ts … from this repo
allowance init --network testnet    # prints the wallet address
# fund it: test CELO from faucet.celo.org/celo-sepolia, test USDC from `buy --sandbox`
allowance grant --daily 0.05 --days 2
claude mcp add allowance -- allowance mcp
```

Then ask your agent: *"Search Reddit for posts about Celo stablecoins using my allowance."*

## Agent tools (MCP)

| Tool | What it does |
|---|---|
| `allowance_status` | Balance, spend left today, expiry, allowlist, ask-first limit |
| `allowance_quote` | Reads a URL's x402 price and what the policy would decide. Pays nothing |
| `allowance_pay_fetch` | Fetches the URL, pays once if it answers 402, returns content + receipt |
| `allowance_receipts` | Recent payments with reason, amount, status, tx |

Owner dashboard: `allowance dashboard` serves a local page (127.0.0.1, token-protected) with spend vs cap, receipts, Approve/Deny for ask-first requests, and the Revoke kill switch.

The agent cannot grant, revoke, approve or change policy. Those are owner commands.

## Owner rules

- **Daily cap**: set in the on-chain session (`grant --daily`) and enforced again from the local ledger.
  Never exceeded, even with an approval.
- **Ask-first**: payments above `--ask-above` (default $0.10) or to a seller not on the allowlist
  wait for `allowance approve <id>`. Approvals are single-use and scoped to one host and amount.
- **Pay once per call**: if the seller rejects a payment, the agent never re-signs in the same call.

## Honest limits

1. **The x402 cap is enforced by software, not by the chain.** Altana enforces a session's spend caps
   inside `execute`. An x402 payment is a signed authorization that the seller settles, so the account
   never sees the amount. Altana's SDK checks the cap before signing, and Allowance checks it again
   against its own ledger (the SDK forgets x402 spend when the process restarts). What the chain does
   bound: **the wallet balance, the session expiry and revocation.** Keep only pocket money in the wallet.
2. **The seller allowlist is ours, not on-chain.** Session `calls` permissions only gate `execute`.
3. **Same machine, same trust.** The owner key sits in `~/.allowance/owner.key`. An agent with a shell on
   your machine could read it. Planned: owner actions from a phone/passkey instead of a local key.
4. **Only x402 sellers.** Most of the web does not speak x402 yet. [buy](https://usebuy.ai) lists 700+ that do.

## What we learned integrating (and fixed in `src/x402.ts` / `src/pay.ts`)

- Altana's signer rewrites the 402's `resource` object; buy then answers `no_matching_requirements`.
  The resource is not covered by the EIP-3009 signature, so we restore it verbatim.
- buy reads `X-PAYMENT` as x402 v1. Sending a v2 envelope there (even alongside `PAYMENT-SIGNATURE`)
  is rejected. We send exactly one header, chosen by the challenge's version.
- A 502 after payment is not a purchase. Receipts say `failed`, with the seller's settlement note.

Details and transaction proofs: [SPIKE.md](SPIKE.md). Plan: [PLAN.md](PLAN.md).

## Built with

[Altana](https://docs.altana.network) smart agentic wallets · [x402 on Celo](https://x402.celo.org) ·
[buy](https://usebuy.ai) · ERC-8004 agent identity · ERC-8021 attribution tags (`celo_87abb5b402ed`).

## Development

```bash
npm install
npm test                       # policy, 402 parsing, payment flow against a fake seller
ALLOWANCE_HOME=/tmp/a npx tsx scripts/e2e-mcp.ts   # live: MCP status → quote → pay → receipts
```

MIT
