// Update the agent's ERC-8004 record through a tagged Altana `execute` (grantSession is not tagged).
// usage: ALLOWANCE_HOME=… npx tsx scripts/set-agent-record.ts
import { setErc8004AgentUri, encodeErc8004AgentUri, withErc8004Registration, attributionTag, signerFromPrivateKey } from "@altananetwork/sdk";
import { verifyTx } from "@celo/attribution-tags";
import { createPublicClient, http } from "viem";
import { celo, celoSepolia } from "viem/chains";
import { NETWORKS, ATTRIBUTION } from "../src/networks.ts";
import { readConfig, readSecret } from "../src/store.ts";
import { client } from "../src/wallet.ts";

const cfg = readConfig();
if (!cfg.agentId) throw new Error("config has no agentId");
const net = NETWORKS[cfg.network];
const owner = signerFromPrivateKey(readSecret("owner.key"));
const wallet = await client(net).createWallet({ signer: owner });
const record = withErc8004Registration(
  {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: "Allowance",
    description: "Pocket money for AI agents: pays for APIs over x402 from a capped, expiring, revocable Altana wallet on Celo, with a receipt for every payment.",
    image: "",
    services: [{ name: "MCP", endpoint: "https://github.com/Ritesh-Root/allowance" }],
    registrations: [],
  },
  BigInt(cfg.agentId),
  net.chainId,
);
const res = await setErc8004AgentUri(wallet, owner, { agentId: BigInt(cfg.agentId), agentUri: encodeErc8004AgentUri(record) }, {
  network: net.altana,
  attribution: attributionTag(["altana", ...ATTRIBUTION]),
  ...(net.feeToken ? { feeToken: net.feeToken } : {}),
});
const hash = (res as { transactionHash: `0x${string}` }).transactionHash;
console.log("tx", net.explorerTx(hash));
const pub = createPublicClient({ chain: cfg.network === "mainnet" ? celo : celoSepolia, transport: http() });
await pub.waitForTransactionReceipt({ hash });
console.log("attribution", JSON.stringify(await verifyTx({ client: pub, hash })));
