# Celo Agent Doctor

A pay-per-request **x402** API on Celo for people building agents. Each check costs a fraction of a
cent in USDC or USD₮, settled through Celo's facilitator. **You are not charged when a check errors**
(the handler answers ≥ 400 and the payment is not settled), and malformed requests are rejected
before the paywall.

| Endpoint | Price | Answers |
|---|---|---|
| `GET /v1/attribution/{txHash}?network=mainnet\|testnet&expect=celo_xxx` | $0.001 | Is this tx tagged with ERC-8021? Which codes, credited to which sender? Decodes **relayed EIP-7702 / Altana intents**, where naive suffix checks report "untagged". |
| `GET /v1/agents/{agentId}?network=…` | $0.002 | ERC-8004 record, owner, 8004scan page, and what is missing (services, registrations back-link, type) |
| `GET /v1/x402/lint?url=https://…&method=GET\|POST&body={json}` | $0.003 | Will Celo's facilitator settle this endpoint? Checks asset support, EIP-712 `name`/`version` (USD₮ is `Tether USD`, not `USDT`), Permit2 `assetTransferMethod`, amounts, `payTo` |

Free: `GET /` (catalogue) and `GET /health`.

## Why these three

Every team in the Celo agent hackathons has to tag transactions, register on ERC-8004 and get x402
right, and each one fails silently: an untagged transaction "never counts", a wrong EIP-712 name makes
every signature fail verification. Found while building [Allowance](../README.md):
Altana's `grantSession` and its automatic ERC-8004 mint go out **untagged** even with `appCode` set;
only `execute` calls carry the tag.

## Pay for it from an agent

```bash
allowance policy --allow <doctor host>      # Allowance (this repo)
# or with buy:
buy curl "https://<doctor host>/v1/attribution/0x…?network=mainnet&expect=celo_xxx"
```

## Run

```bash
npm install
X402_NETWORK=testnet SELLER_PAY_TO=0x… X402_API_KEY=x402_… npm start   # :8787
npm test
```
`X402_API_KEY` comes from https://x402.celo.org (connect a wallet, create a key). Optional
`RPC_MAINNET` / `RPC_TESTNET` (e.g. Chainstack) replace the public RPCs. Safety: user-supplied URLs are
fetched https-only, without following redirects, with private/link-local addresses refused, an 8 s
timeout and a 256 KB cap.
