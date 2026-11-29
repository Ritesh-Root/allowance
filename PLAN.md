# Allowance — pocket money for AI agents

> Hackathon: Celo "Agents Open for Business" (loops.house) · submit by **Mon 7 Dec 2026, 09:00 GMT**
> Primary track: **Altana Smart Agentic Wallets** · Second: **Self Agent ID** (or Agent Vault)

## One-liner
An MCP server that gives any coding agent (Claude Code, Cursor, Codex) a **capped, expiring, revocable
wallet** on Celo, so it can pay per request for APIs over x402 without asking the human, and gives
the human a **receipt for every cent** and a **one-tap kill switch**.

## The job & the user
- **Job:** "My agent stalls every time a task needs a paid API / dataset / search. Let it pay
  small amounts on its own, inside limits I set, and show me what it bought."
- **Named users:** Ritesh (first user) + 3–5 other devs who install it on their own agents with
  their own wallets (needed: independent users = wallets outside team, not funded by us).

## How it works
```
Human (owner)                       Agent (Claude Code etc.)
  │ 1. allowance init                  │
  │    → Altana smart wallet (CELO)    │
  │    → fund $2–5 USDC / wARS         │
  │ 2. allowance grant                 │
  │    cap $1/day · sellers allowlist  │
  │    · expiry 7d                     │
  │    → session key ─────────────────▶│ 3. MCP tool: pay_fetch(url, reason)
  │                                    │    → policy check (allowlist, per-call max, ask-first)
  │                                    │    → Altana fetchWithX402 (cap check, sign, retry)
  │                                    │    → receipt logged (url, amount, reason, tx)
  │ 4. dashboard / `allowance receipts`◀─┘
  │ 5. allowance revoke  (1 tx, instant)
```

## Building blocks (verified from docs, saved in docs/research/)
| Piece | What we use | Notes |
|---|---|---|
| Altana SDK `@altananetwork/sdk` | `createClient({chains:[CELO], appCode})`, `createWallet`, `grantSession({permissions:{spend,calls}, expiry, x402Tokens})`, `fetchWithX402`, `revokeSession`, `serializeSession` | Celo chain 42220 supported; relay takes fees in USDC/USD₮ |
| ERC-8004 | Auto-registered by Altana on wallet's first action; custom name via `agentIdentity:{name,...}` | Registry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| Attribution (ERC-8021) | Altana `appCode: ["allowance", "<celo_ code from loops registration>"]` | Must be set BEFORE first tx. x402 payments carry no tag → register PayTo |
| x402 on Celo | Facilitator `api.x402.celo.org`; USDC/USD₮/USA₮ = EIP-3009, wARS/wBRL/wMXN/wCOP/wPEN/wCLP/cNGN = Permit2 | Altana: permit2 rail works for any token; EIP-3009 only if token is ERC-1271-aware (Circle USDC yes) |
| buy (usebuy.ai) | 700+ x402 services, gateway `gateway.usebuy.ai/v1/...` | Paid calls count as real use in every track |
| Self Agent ID | `@selfxyz/agent-sdk`, registry `0xaC3DF9AB...5944` on Celo | Passport scan in Self app; proves human behind agent |
| Agent Vault | Existing MCP; we document pairing, not rebuild | Stretch |

## Honest limits (put these in the README)
1. **x402 spend cap is enforced by the SDK, not onchain.** Altana: "The SDK is what signs, so the SDK
   applies the cap." Onchain hard bounds are the **wallet balance** + **session expiry** + **revoke**.
   → Design rule: keep only a small working balance in the agent wallet.
2. **Seller allowlist for x402 is enforced in our MCP**, not onchain (session `calls` only gate
   `execute`). We do allowlist + per-call max + ask-first in our policy layer.
3. Only x402-speaking services can be paid (buy gateway + our demo seller).
4. Real money on mainnet → tiny amounts.

## ⚠️ Day-1 spike (decides the token/rail)
Smart-wallet (ERC-1271) signatures must be accepted by the **Celo facilitator** and by **buy's gateway**.
Test in this order, stop at first success:
1. Altana wallet → USDC (Circle, EIP-3009) → buy gateway cheap route (search, ~$0.001)
2. Altana wallet → USDC → our own x402 seller using Celo facilitator
3. Altana wallet → wARS/wBRL via permit2 → our own seller
If all fail → fallback: session-scoped EOA hot wallet with the same policy layer, Altana for funding/
caps via `execute` transfers (still Altana-track eligible, weaker story).

## Components
```
allowance/
  packages/core      policy engine (caps, allowlist, ask-first), receipt store (SQLite), Altana wrapper
  packages/mcp       MCP server: allowance_status, pay_fetch, quote, receipts, request_topup
  packages/cli       allowance init | grant | revoke | receipts | status
  apps/dashboard     tiny web page: balance, cap left, receipts, Revoke button (owner signs)
  apps/demo-seller   x402 seller (Hono + Celo facilitator): a useful paid endpoint so other teams'
                     agents pay us too (independent-user traffic)
```

### MCP tools (what the agent sees)
| Tool | Does |
|---|---|
| `allowance_status` | balance, cap left today, expiry, allowlist |
| `quote(url)` | hits URL, reads 402, returns price — pays nothing |
| `pay_fetch(url, method, body, reason)` | policy check → pay → return content + receipt id |
| `receipts(since)` | spend log |
| `request_approval(url, amount, reason)` | for over-limit/new seller: pings human, waits |

### Policy (defaults)
- daily cap $1, per-call max $0.10, ask-first above $0.10 or for any seller not on allowlist
- agent cannot edit allowlist or caps (owner-only CLI/dashboard, owner key never in MCP process)
- expiry 7 days; revoke = 1 tx

## Timeline (today Sun 29 Nov → Mon 7 Dec 09:00 GMT)
| Day | Work |
|---|---|
| Sun 29 | Plan ✅ · register on loops.house · create public GitHub repo · get celo_ code · faucets |
| Mon 30 | Day-1 spike (rail test on mainnet with $0.10) · Altana wallet + session on Celo |
| Tue 1  | core + MCP `pay_fetch`/`quote`/`status` working end-to-end with buy · attend Stablecoin livestream (optional) |
| Wed 2  | CLI (init/grant/revoke/receipts) · receipts SQLite · ask-first approval flow |
| Thu 3  | demo-seller x402 endpoint live (register PayTo) · dashboard |
| Fri 4  | Self Agent ID registration · AskBots review round 2 → fix issues · onboard 3–5 devs |
| Sat 5  | real usage days, collect named-user quotes · README + honest limits |
| Sun 6  | demo video (Blender/screen) · submission write-up · onchain activity summary |
| Mon 7  | submit before 09:00 GMT |

## Blocked on Ritesh (only you can do)
- [x] Registered on loops.house → attribution code `celo_87abb5b402ed`, agent wallet `0x476F2F214176De92367502533C75105573b23595`
- [ ] Self app passport scan (Self Agent ID)
- [ ] Fund owner wallet with a few USDC on Celo mainnet (faucet gives 0.10 USD₮ only)
- [ ] Recruit 3–5 dev friends as real users
- [ ] Follow @Celo, @CeloDevs on X

## Judging map (Altana track, 25% each)
- Execution → working MCP + CLI + dashboard, clean repo
- Value prop → "agents stop stalling at paywalls; owner keeps control"
- Traction → tagged txs from wallets of independent devs + buy calls + payments to demo-seller
- Named user + real job → Ritesh's research tasks paid by agent, receipts as proof
