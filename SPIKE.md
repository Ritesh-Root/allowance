# Day-1 spike results (29 Nov 2026, Celo Sepolia)

**Verdict: the rail works.** An Altana session key paid a real x402 service (buy gateway) from the
Altana smart wallet (ERC-1271 signature, EIP-3009 USDC). No fallback needed.

## What ran
| Step | Result | Proof |
|---|---|---|
| Altana wallet on Celo Sepolia (EIP-7702, address = owner EOA) | ✅ | `0x9B6121eB5396980edBa817A4Cd46F7CF12226597` |
| `grantSession` with 0.05 USDC/day cap, 24 h expiry, `x402Tokens:[USDC]`, fee in CELO | ✅ | tx `0x600a002d…7b05857` |
| ERC-8004 identity auto-registered on first admin action | ✅ | agentId **1216** (Sepolia registry `0x8004A818…`) |
| Session pays buy gateway `x.posts.search` $0.005 via x402 | ✅ 200 | tx `0x6391cb4b…ffc737`, payer = smart wallet |
| Spend-cap pre-check refuses an over-cap payment | ✅ | `checkX402SpendCap` → ok:false at 0.06 |

Mainnet facts checked read-only: Celo USDC, USD₮ and USA₮ implementations all expose
`transferWithAuthorization(..., bytes signature)` (the ERC-1271-aware overload), so the same rail should
work on mainnet with any of the three. buy's 402 accepts all three on Celo mainnet.

## Gotchas found (each becomes code in `packages/core`)
1. **Altana SDK drops fields from `resource`** (`serviceName`, `tags`), and buy then answers
   `verify_payment_failed: no_matching_requirements`. Fix: sign with `signX402Payment`, then put back the
   402's `resource` object verbatim (it is not covered by the EIP-3009 signature). → also worth an
   Altana product review (5,000 XP).
2. **x402 spend is not remembered across processes** (`spentX402` resets to 0). Our receipt store
   must keep the running total per period and enforce the cap itself, in addition to the SDK check.
3. **Never send plain txs from the wallet key.** It is a 7702 EOA; a raw tx bumps the nonce and the
   relay's stored first authorization (nonce 0) becomes invalid (`invalid auth item nonce`). Burned one
   test wallet this way.
4. **Always supply `sessionSigner`.** Without it the session key lives only in memory and is lost.
5. **Relay fees are big on testnet** (~1 CELO for the first grant). Pass `feeToken: NATIVE_TOKEN` on
   testnet; on mainnet the relay can take fees in USDC/USD₮. Measure mainnet fee before funding.

## Next
- Mainnet run with ~$1 USDC (needs owner funding) + attribution check with `parseAttribution`.
- Start `packages/core` (policy + receipts + patched x402 fetch) and `packages/mcp`.

## Day-1 build, end to end through the MCP server (Celo Sepolia)
| Step | Result | Proof |
|---|---|---|
| `allowance grant --daily 0.05 --days 2` (CLI, owner key) | ✅ | tx `0xee304f76…0931db` |
| MCP `allowance_pay_fetch` → buy Reddit search $0.005 | ✅ 200 | tx `0xb3630987…61c35` |
| buy YouTube search from the same wallet | ✅ 200 | tx `0x734be01e…d350` |
| buy X search from the smart wallet | ❌ 502 `provider_error`, `paymentSettled:false` | works from buy's own EOA wallet; looks provider-side, not yet reported to buy; receipt marked failed |

New gotcha: **send exactly one payment header.** buy reads `X-PAYMENT` as v1; a v2 envelope there is
rejected with `no_matching_requirements` even when `PAYMENT-SIGNATURE` carries the same value.

## Attribution on Altana (checked with `@celo/attribution-tags` `verifyTx`)
| Tx | Tagged? |
|---|---|
| `grantSession` (2×) with client `appCode` set | ❌ intent decoded, `attribution: null` |
| Altana's automatic ERC-8004 registration | ❌ `attribution: null` |
| `setErc8004AgentUri` via `execute` with `attribution: attributionTag([...])` | ✅ `["altana","allowance","celo_87abb5b402ed"]`, sender = our wallet, tx `0x6477a855…2d9b` |

So: only `execute` calls carry the tag. Grants/revokes and the auto identity mint do not count as
tagged activity. The tag sits inside the relayed intent, so a naive "does input end with the suffix"
check says untagged; `verifyTx`/`verifyIntents` decode it. x402 payments carry no tag at all (credited
by registered PayTo / agent wallet).
