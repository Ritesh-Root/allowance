/**
 * Celo Agent Doctor: a pay-per-request x402 API for agent builders on Celo.
 *   GET /v1/attribution/:hash   is this tx tagged (incl. relayed Altana intents)?   $0.001
 *   GET /v1/agents/:id          ERC-8004 record, owner, problems                    $0.002
 *   GET /v1/x402/lint?url=      does this x402 endpoint settle on Celo?             $0.003
 * Free: GET / (catalogue) and GET /health.
 *
 * env: X402_NETWORK=testnet|mainnet  X402_API_KEY  SELLER_PAY_TO  PORT  RPC_MAINNET  RPC_TESTNET
 */
import { Hono, type Context, type Next } from "hono";
import { serve } from "@hono/node-server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { createPublicClient, getAddress, http, isHash, type PublicClient } from "viem";
import { celo, celoSepolia } from "viem/chains";
import { CELO, CELO_SEPOLIA } from "@altananetwork/sdk";
import { checkAttribution, fetchSupported, InputError, lintEndpoint, lookupAgent, type Supported } from "./checks.js";
import { UnsafeUrlError } from "./safeFetch.js";

const NET = process.env.X402_NETWORK === "mainnet" ? "mainnet" : "testnet";
const PAY_TO = process.env.SELLER_PAY_TO;
if (!PAY_TO) throw new Error("SELLER_PAY_TO is required (the wallet that receives payments)");
if (!process.env.X402_API_KEY) console.warn("warning: X402_API_KEY is not set; the facilitator will refuse to settle");

const FACILITATOR = { mainnet: "https://api.x402.celo.org", testnet: "https://api.x402.sepolia.celo.org" };
const SELL = NET === "mainnet"
  ? { network: "eip155:42220", assets: [
      { asset: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C", extra: { name: "USDC", version: "2" } },
      { asset: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", extra: { name: "Tether USD", version: "1" } },
    ] }
  : { network: "eip155:11142220", assets: [{ asset: "0x01C5C0122039549AD1493B8220cABEdD739BC44E", extra: { name: "USDC", version: "2" } }] };

const PRICES = { attribution: 1000n, agent: 2000n, lint: 3000n }; // USD stablecoin base units (6 decimals)

const chains = {
  mainnet: { client: createPublicClient({ chain: celo, transport: http(process.env.RPC_MAINNET) }) as PublicClient, altana: CELO, chainId: 42220 },
  testnet: { client: createPublicClient({ chain: celoSepolia, transport: http(process.env.RPC_TESTNET) }) as PublicClient, altana: CELO_SEPOLIA, chainId: 11142220 },
};
const pickChain = (c: Context) => {
  const n = c.req.query("network") ?? "mainnet";
  if (n !== "mainnet" && n !== "testnet") throw new InputError("network must be mainnet or testnet");
  return chains[n];
};

let supported: { at: number; value: Supported } | undefined;
async function getSupported() {
  if (!supported || Date.now() - supported.at > 10 * 60_000) supported = { at: Date.now(), value: await fetchSupported([FACILITATOR.mainnet, FACILITATOR.testnet]) };
  return supported.value;
}

const accepts = (amount: bigint) =>
  SELL.assets.map((a) => ({ scheme: "exact" as const, network: SELL.network as `${string}:${string}`, payTo: getAddress(PAY_TO), price: { amount: amount.toString(), asset: getAddress(a.asset), extra: a.extra } }));

const routes = {
  "GET /v1/attribution/:hash": { accepts: accepts(PRICES.attribution), description: "Check a Celo transaction's ERC-8021 attribution tag, including relayed (EIP-7702/Altana) intents", mimeType: "application/json" },
  "GET /v1/agents/:id": { accepts: accepts(PRICES.agent), description: "Read and lint an ERC-8004 agent record on Celo", mimeType: "application/json" },
  "GET /v1/x402/lint": { accepts: accepts(PRICES.lint), description: "Lint an x402 endpoint against Celo's facilitator (assets, EIP-712 names, permit2)", mimeType: "application/json" },
};

const facilitator = new HTTPFacilitatorClient({
  url: FACILITATOR[NET],
  createAuthHeaders: async () => {
    const h = { "X-API-Key": process.env.X402_API_KEY ?? "" };
    return { verify: h, settle: h, supported: h };
  },
});
const server = new x402ResourceServer(facilitator);
server.register("eip155:*", new ExactEvmScheme());

export const app = new Hono();

// Free input checks run BEFORE the paywall, so a malformed request never costs the caller anything.
const precheck = (fn: (c: Context) => void) => async (c: Context, next: Next) => {
  try {
    fn(c);
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400);
  }
  await next();
};
app.use("/v1/attribution/:hash", precheck((c) => {
  if (!isHash(c.req.param("hash") ?? "")) throw new InputError("hash must be a 0x-prefixed 32-byte transaction hash");
  pickChain(c);
}));
app.use("/v1/agents/:id", precheck((c) => {
  if (!/^\d{1,30}$/.test(c.req.param("id") ?? "")) throw new InputError("agent id must be a decimal number");
  pickChain(c);
}));
app.use("/v1/x402/lint", precheck((c) => {
  const u = c.req.query("url");
  if (!u || !/^https:\/\//.test(u)) throw new InputError("url query parameter (https) is required");
}));

app.use(paymentMiddleware(routes, server));

const run = async (c: Context, fn: () => Promise<unknown>) => {
  try {
    return c.json(await fn());
  } catch (e) {
    // >= 400 means the payment is not settled: callers are not charged for errors.
    if (e instanceof InputError || e instanceof UnsafeUrlError) return c.json({ error: e.message }, 422);
    console.error(e);
    return c.json({ error: "check failed", detail: (e as Error).message.split("\n")[0] }, 502);
  }
};

app.get("/v1/attribution/:hash", (c) => run(c, () => checkAttribution(pickChain(c).client, c.req.param("hash"), c.req.query("expect"))));
app.get("/v1/agents/:id", (c) => run(c, () => { const ch = pickChain(c); return lookupAgent(ch.altana, ch.chainId, c.req.param("id")); }));
app.get("/v1/x402/lint", (c) => run(c, async () => lintEndpoint(c.req.query("url")!, (c.req.query("method") ?? "GET").toUpperCase(), await getSupported(), c.req.query("body"))));

app.get("/health", (c) => c.json({ ok: true, network: NET }));
app.get("/", (c) =>
  c.json({
    name: "Celo Agent Doctor",
    about: "Pay-per-request checks for agents and builders on Celo, over x402. You are only charged when a check runs (errors are free).",
    payment: { network: SELL.network, tokens: SELL.assets.map((a) => a.extra.name), payTo: PAY_TO, facilitator: FACILITATOR[NET] },
    endpoints: [
      { method: "GET", path: "/v1/attribution/{txHash}?network=mainnet|testnet&expect=celo_xxx", priceUsd: 0.001, what: "Is this tx tagged with ERC-8021, including relayed Altana/EIP-7702 intents? Which codes, credited to which sender?" },
      { method: "GET", path: "/v1/agents/{agentId}?network=mainnet|testnet", priceUsd: 0.002, what: "ERC-8004 record, owner, 8004scan page, and what is missing" },
      { method: "GET", path: "/v1/x402/lint?url=https://…&method=GET|POST&body={json}", priceUsd: 0.003, what: "Will Celo's facilitator settle this x402 endpoint? Checks assets, EIP-712 name/version, permit2, amounts, payTo" },
    ],
    source: "https://github.com/Ritesh-Root/allowance/tree/main/doctor",
  }),
);

if (process.argv[1]?.endsWith("server.ts") || process.argv[1]?.endsWith("server.js")) {
  const port = Number(process.env.PORT ?? 8787);
  serve({ fetch: app.fetch, port });
  console.log(`Celo Agent Doctor on :${port} (${NET}, payTo ${PAY_TO})`);
}
