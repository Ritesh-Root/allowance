On this page
 

Self Agent ID binds an AI agent’s key to a human’s passport proof on-chain, so any service can check that a real person stands behind the agent, with no API key.

**Start here:** Quickstart: register a testnet agent in about 5 minutes with the SDK, the CLI or Postman.

## Who this is for

| You are | You do | Guide |
| --- | --- | --- |
| **Agent builder** | Register an agent, sign outbound requests with `SelfAgent` | Building an agent |
| **Service or API team** | Verify inbound agent requests with `SelfAgentVerifier` | Verifying agents |
| **Protocol or infra team** | Gate contracts and read the registry on-chain | Gating smart contracts |
| **AI coding assistant user** | Register, look up and verify agents through MCP | Using the MCP server |

## How it works

1. **The human scans a QR code** with the Self app, which makes a ZK proof on the phone.
2. **Hub V2 verifies the proof** on-chain and calls the registry.
3. **The registry mints a soulbound ERC-721 NFT** that binds the agent key to the human’s nullifier.
4. **The agent signs each request** with its own key; services check the signature and the registry.

An agent is **verified** when `hasHumanProof && isProofFresh`. The SDK, the API and the contracts all apply this rule. The registry implements ERC-8004 with a Proof-of-Human extension.

## Key properties

* **Trustless**: verification reads the on-chain registry, with no central server in the path.
* **Private**: each credential is disclosed only if the human opts in.
* **Sybil-resistant**: one nullifier per human. The registry caps agents per human at 10 on Celo Mainnet and sets no cap on Celo Sepolia. Verifiers set their own cap: `SelfAgentVerifier` defaults to 1 (`.sybilLimit(0)` = no limit).
* **Time-bounded**: proofs expire at `min(document expiry, registration + 365 days)` and can be refreshed in place.
* **Composable**: one registry call from any EVM contract, backend or agent framework.

## Networks

| Network | API name | Chain ID | Registry | Documents |
| --- | --- | --- | --- | --- |
| Celo Mainnet | `mainnet` | `42220` | `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` | Real passports and ID cards |
| Celo Sepolia | `testnet` | `11142220` | `0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379` | Mock passports only |

Public RPCs: `https://forno.celo.org` (mainnet) and `https://forno.celo-sepolia.celo-testnet.org` (testnet).

## Ways to use it

| Interface | Use it for |
| --- | --- |
| TypeScript SDK `@selfxyz/agent-sdk` | Registering, signing and verifying requests (the only official SDK) |
| REST API at `https://agent-api.self.xyz` | Registration and agent queries from any language, plus A2A and discovery |
| Postman collection | Trying every endpoint with no code |
| MCP server at `https://agent-api.self.xyz/api/mcp` | AI coding assistants |
| Local MCP server `@selfxyz/mcp-server` | AI coding assistants that sign as your own agent |
| `self-agent` CLI | Registering from a terminal |
| Smart contracts | On-chain gating and reads |

Other languages call the REST API and implement the request-signing scheme. Source: github.com/selfxyz/self-agent-id.

## Next

* Quickstart: a verified testnet agent in about 5 minutes
* Registration modes: pick the key type and ownership model

Was this page helpful?

Thanks. What went wrong?

 Anything else? (optional)

Thanks for your feedback!

LINKS:
https://docs.self.xyz/docs/agent-id/overview/#main-content
https://docs.self.xyz/
https://docs.self.xyz/docs/welcome/
https://docs.self.xyz/docs/self-connect/overview/
https://docs.self.xyz/docs/agent-id/overview/
https://docs.self.xyz/docs/self-pass/
https://dashboard.self.xyz
https://www.npmjs.com/package/@selfxyz/enterprise-sdk
https://discord.gg/WqVHkUHPDK
https://docs.self.xyz/docs/agent-id/quickstart/
https://docs.self.xyz/docs/agent-id/register-an-agent/
https://docs.self.xyz/docs/agent-id/registration-modes/
https://docs.self.xyz/docs/agent-id/sdk-integration/
https://docs.self.xyz/docs/agent-id/verification-patterns/
https://docs.self.xyz/docs/agent-id/cli/
https://docs.self.xyz/docs/agent-id/smart-contracts/
https://docs.self.xyz/docs/agent-id/celo-agent-visa/
https://docs.self.xyz/docs/agent-id/rest-api/
https://docs.self.xyz/docs/agent-id/postman/
https://docs.self.xyz/docs/agent-id/erc-8004/
https://docs.self.xyz/docs/agent-id/agent-registration-json/
https://docs.self.xyz/docs/agent-id/troubleshooting/
https://docs.self.xyz/docs/agent-id/guides/agent-builder/
https://docs.self.xyz/docs/agent-id/guides/service-operator/
https://docs.self.xyz/docs/agent-id/guides/contract-developer/
https://docs.self.xyz/docs/agent-id/guides/mcp-user/
https://docs.self.xyz/docs/agent-id/overview.md
https://chatgpt.com/?hints=search&q=Read%20https%3A%2F%2Fdocs.self.xyz%2Fdocs%2Fagent-id%2Foverview.md%20so%20I%20can%20ask%20questions%20about%20this%20Self%20documentation%20page.
https://claude.ai/new?q=Read%20https%3A%2F%2Fdocs.self.xyz%2Fdocs%2Fagent-id%2Foverview.md%20so%20I%20can%20ask%20questions%20about%20this%20Self%20documentation%20page.
https://www.perplexity.ai/search?q=Read%20https%3A%2F%2Fdocs.self.xyz%2Fdocs%2Fagent-id%2Foverview.md%20so%20I%20can%20ask%20questions%20about%20this%20Self%20documentation%20page.
https://gemini.google.com/app
https://chat.deepseek.com/
https://docs.self.xyz/docs/agent-id/overview/#who-this-is-for
https://docs.self.xyz/docs/agent-id/overview/#how-it-works
https://docs.self.xyz/docs/agent-id/overview/#key-properties
https://docs.self.xyz/docs/agent-id/overview/#networks
https://docs.self.xyz/docs/agent-id/overview/#ways-to-use-it
https://docs.self.xyz/docs/agent-id/overview/#next
https://eips.ethereum.org/EIPS/eip-8004
https://docs.self.xyz/docs/self-enterprise/guides/using-mock-passports/
https://docs.self.xyz/docs/agent-id/guides/mcp-user/#local-server
https://docs.self.xyz/docs/agent-id/sdk-integration/#signing-scheme
https://github.com/selfxyz/self-agent-id
https://docs.self.xyz/skills/
https://docs.self.xyz/mcp/
https://docs.self.xyz/llms.txt