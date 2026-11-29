/** The three checks. Each returns plain JSON with `ok`, findings, and advice a builder can act on. */
import { verifyTx, verifyIntents, fromDataSuffix } from "@celo/attribution-tags";
import { getErc8004Agent, decodeErc8004AgentUri, agentPageUrl, type NetworkConfig } from "@altananetwork/sdk";
import { getAddress, isAddress, isHash, type PublicClient } from "viem";
import { safeFetch } from "./safeFetch.js";

export type Finding = { level: "error" | "warn" | "info"; message: string };

// ───────────────────────────── attribution ─────────────────────────────

export async function checkAttribution(client: PublicClient, hash: string, expect?: string) {
  if (!isHash(hash)) throw new InputError("hash must be a 0x-prefixed 32-byte transaction hash");
  const tx = await client.getTransaction({ hash }).catch(() => null);
  if (!tx) throw new InputError("transaction not found on this network");
  const receipt = await client.getTransactionReceipt({ hash }).catch(() => null);
  const direct = fromDataSuffix(tx.input);
  const intents = (await verifyIntents({ client, hash }).catch(() => null)) ?? [];
  const verified = await verifyTx({ client, hash }).catch(() => null);

  const codes = verified?.codes ?? direct?.codes ?? [];
  const relayed = intents.length > 0;
  const findings: Finding[] = [];
  const status = receipt ? receipt.status : "pending";

  if (status === "reverted") findings.push({ level: "error", message: "The transaction reverted. Failed transactions are never credited." });
  if (!codes.length) {
    findings.push(
      relayed
        ? { level: "error", message: "Relayed intent (EIP-7702 / Altana-style) with no ERC-8021 tag. Altana tags only execute() calls when you pass `attribution` (or set appCode on the client); grantSession, revokeSession and the automatic ERC-8004 mint go out untagged." }
        : { level: "error", message: "No ERC-8021 suffix at the end of the calldata. Attach it where the wallet client is built (withAttribution / dataSuffix), not per call site." },
    );
  } else if (relayed && !direct) {
    findings.push({ level: "info", message: "Tag found inside the relayed intent, not at the end of the outer input. Naive suffix checks will call this untagged; verifyTx credits the intent's sender." });
  }
  if (expect) {
    if (!/^[a-z0-9_]{1,32}$/.test(expect)) throw new InputError("expect must be an attribution code like celo_1a2b3c4d5e6f");
    if (codes.length && !codes.includes(expect)) findings.push({ level: "error", message: `Tagged, but not with ${expect}. Programs credit only the code they assigned; add it to the suffix list.` });
  }
  if (tx.input === "0x" && !codes.length) findings.push({ level: "info", message: "Plain value transfer with empty calldata: tag it by sending the suffix as the data field." });

  return {
    ok: status !== "reverted" && codes.length > 0 && (!expect || codes.includes(expect)),
    hash, status, blockNumber: tx.blockNumber?.toString() ?? null,
    from: tx.from, to: tx.to, creditedSender: verified?.sender ?? (relayed ? intents[0]?.sender : tx.from),
    relayed, codes, expected: expect ?? null,
    intents: intents.map((i) => ({ sender: i.sender, codes: i.attribution?.codes ?? null })),
    findings,
  };
}

// ───────────────────────────── ERC-8004 agent ─────────────────────────────

const REG_TYPE = "https://eips.ethereum.org/EIPS/eip-8004#registration-v1";

export async function lookupAgent(network: NetworkConfig, chainId: number, idRaw: string) {
  if (!/^\d{1,30}$/.test(idRaw)) throw new InputError("agent id must be a decimal number");
  const agentId = BigInt(idRaw);
  const found = await getErc8004Agent(network, agentId).catch(() => null);
  if (!found) throw new InputError(`agent ${idRaw} is not registered on this network`);
  const findings: Finding[] = [];
  let record: Record<string, unknown> | null = null;
  const uri = found.agentUri;

  try {
    if (uri.startsWith("data:")) record = decodeErc8004AgentUri(uri) as unknown as Record<string, unknown>;
    else if (uri.startsWith("https://") || uri.startsWith("ipfs://")) {
      const url = uri.startsWith("ipfs://") ? `https://ipfs.io/ipfs/${uri.slice(7)}` : uri;
      const { res, body } = await safeFetch(url);
      if (!res.ok) findings.push({ level: "error", message: `Record URI answered HTTP ${res.status}.` });
      else record = JSON.parse(body);
    } else if (!uri) findings.push({ level: "error", message: "No agentURI set: the agent is not discoverable." });
    else findings.push({ level: "warn", message: `Unsupported URI scheme: ${uri.slice(0, 30)}…` });
  } catch (e) {
    findings.push({ level: "error", message: `Could not read the record: ${(e as Error).message.split("\n")[0]}` });
  }

  if (record) {
    if (record.type !== REG_TYPE) findings.push({ level: "warn", message: `type should be "${REG_TYPE}".` });
    if (!record.name) findings.push({ level: "warn", message: "No name." });
    if (!record.description) findings.push({ level: "warn", message: "No description: say what job the agent does." });
    const services = Array.isArray(record.services) ? (record.services as { name?: string; endpoint?: string }[]) : [];
    if (!services.length) findings.push({ level: "warn", message: "No services: add at least one endpoint (A2A, MCP, web) so others can reach the agent." });
    const regs = Array.isArray(record.registrations) ? (record.registrations as { agentId?: unknown; agentRegistry?: string }[]) : [];
    const self = regs.find((r) => String(r.agentId) === idRaw && r.agentRegistry?.toLowerCase().startsWith(`eip155:${chainId}:`));
    if (!self) findings.push({ level: "warn", message: `registrations[] does not list this agent (eip155:${chainId}, id ${idRaw}). Write the id back after minting (two-phase registration).` });
  }

  return {
    ok: !!record && !findings.some((f) => f.level === "error"),
    agentId: idRaw, owner: found.owner, uriKind: uri.split(":")[0] || "none",
    page: agentPageUrl(chainId, agentId), record, findings,
  };
}

// ───────────────────────────── x402 lint ─────────────────────────────

type Accept = Record<string, unknown> & { scheme?: string; network?: string; asset?: string; payTo?: string; amount?: string; maxAmountRequired?: string; extra?: Record<string, unknown> };
type SupportedAsset = { asset: string; symbol: string; decimals: number; name: string; version: string; assetTransferMethod: string };
export type Supported = Map<string, SupportedAsset[]>; // network → assets

const V1_NAMES: Record<string, string> = { celo: "eip155:42220", "celo-sepolia": "eip155:11142220" };

export async function fetchSupported(urls: string[]): Promise<Supported> {
  const m: Supported = new Map();
  for (const u of urls) {
    const j = (await (await fetch(`${u}/supported`, { signal: AbortSignal.timeout(8000) })).json()) as { kinds: { network: string; extra?: { supportedAssets?: SupportedAsset[] } }[] };
    for (const k of j.kinds) m.set(k.network, [...(m.get(k.network) ?? []), ...(k.extra?.supportedAssets ?? [])]);
  }
  return m;
}

export function lintChallenge(c: { x402Version?: number; resource?: unknown; accepts?: Accept[] }, viaHeader: boolean, supported: Supported) {
  const findings: Finding[] = [];
  const options: Record<string, unknown>[] = [];
  if (!viaHeader) findings.push({ level: "warn", message: "No PAYMENT-REQUIRED header: the challenge is only in the body (x402 v1 style). v2 clients read the header." });
  if ((c.x402Version ?? 1) < 2) findings.push({ level: "warn", message: `x402Version ${c.x402Version ?? "missing"}: v2 is what @x402/* and Celo's facilitator are verified against.` });
  if (viaHeader && !c.resource) findings.push({ level: "warn", message: "No resource object: some clients and merchants reject envelopes without it." });
  if (!Array.isArray(c.accepts) || !c.accepts.length) {
    findings.push({ level: "error", message: "accepts[] is empty: nothing can be paid." });
    return { findings, options };
  }
  for (const [i, a] of c.accepts.entries()) {
    const f: Finding[] = [];
    const net = a.network ? V1_NAMES[a.network] ?? a.network : undefined;
    const assets = net ? supported.get(net) : undefined;
    if (a.scheme !== "exact") f.push({ level: "error", message: `scheme "${a.scheme}": Celo's facilitator settles "exact" only.` });
    if (!assets) f.push({ level: "info", message: `network ${a.network}: not a Celo network this facilitator settles (fine if another facilitator handles it).` });
    const meta = assets?.find((s) => s.asset.toLowerCase() === String(a.asset ?? "").toLowerCase());
    if (assets && !meta) f.push({ level: "error", message: `asset ${a.asset} is not settled by the Celo facilitator on ${net}.` });
    if (meta) {
      if (a.extra?.name !== meta.name) f.push({ level: "error", message: `extra.name "${a.extra?.name}" should be "${meta.name}" (EIP-712 domain; signatures will not verify). Not the symbol.` });
      if (a.extra?.version !== meta.version) f.push({ level: "error", message: `extra.version "${a.extra?.version}" should be "${meta.version}".` });
      if (meta.assetTransferMethod === "permit2" && a.extra?.assetTransferMethod !== "permit2") f.push({ level: "error", message: `${meta.symbol} settles via Permit2: set extra.assetTransferMethod = "permit2", or clients sign EIP-3009, which this token does not implement.` });
    }
    const raw = a.amount ?? a.maxAmountRequired;
    if (raw === undefined || !/^\d+$/.test(String(raw)) || BigInt(raw) === 0n) f.push({ level: "error", message: `amount "${raw}" must be a positive integer string in base units.` });
    if (!a.payTo || !isAddress(String(a.payTo), { strict: false })) f.push({ level: "error", message: `payTo "${a.payTo}" is not an address.` });
    else if (getAddress(String(a.payTo)) === "0x0000000000000000000000000000000000000000") f.push({ level: "error", message: "payTo is the zero address." });
    if (!a.maxTimeoutSeconds) f.push({ level: "warn", message: "No maxTimeoutSeconds." });
    const usd = meta && raw && /^\d+$/.test(String(raw)) ? Number(BigInt(raw)) / 10 ** meta.decimals : null;
    if (usd !== null && meta && ["USDC", "USDT", "USAT"].includes(meta.symbol) && usd > 5) f.push({ level: "warn", message: `Price is $${usd}: check the decimals (${meta.symbol} has ${meta.decimals}).` });
    options.push({ index: i, network: a.network, asset: meta?.symbol ?? a.asset, amount: raw ?? null, priceUsd: meta && ["USDC", "USDT", "USAT"].includes(meta.symbol) ? usd : null, payTo: a.payTo ?? null, findings: f });
    findings.push(...f.map((x) => ({ ...x, message: `accepts[${i}]: ${x.message}` })));
  }
  return { findings, options };
}

export async function lintEndpoint(url: string, method: string, supported: Supported, reqBody?: string) {
  if (!["GET", "POST"].includes(method)) throw new InputError("method must be GET or POST");
  if (reqBody && reqBody.length > 4096) throw new InputError("body is limited to 4 KB");
  const { res, body } = await safeFetch(url, { method, headers: method === "POST" ? { "content-type": "application/json" } : {}, body: method === "POST" ? reqBody ?? "{}" : undefined });
  if (res.status !== 402) {
    return { ok: false, url, httpStatus: res.status, findings: [{ level: "error", message: `Expected HTTP 402 for an unpaid request, got ${res.status}${res.status >= 300 && res.status < 400 ? " (redirects are not followed)" : ""}.${res.status === 400 || res.status === 422 ? " The endpoint may validate the request before pricing it: pass a valid `body`." : ""}` } as Finding], options: [] };
  }
  const header = res.headers.get("payment-required");
  let c: { x402Version?: number; resource?: unknown; accepts?: Accept[] } | undefined;
  let viaHeader = false;
  if (header) {
    try {
      c = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
      viaHeader = true;
    } catch {
      return { ok: false, url, httpStatus: 402, findings: [{ level: "error", message: "PAYMENT-REQUIRED header is not base64 JSON." } as Finding], options: [] };
    }
  } else {
    try {
      c = JSON.parse(body);
    } catch {
      /* fall through */
    }
  }
  if (!c) return { ok: false, url, httpStatus: 402, findings: [{ level: "error", message: "402 without a readable x402 challenge (no PAYMENT-REQUIRED header, body is not JSON)." } as Finding], options: [] };
  const { findings, options } = lintChallenge(c, viaHeader, supported);
  return { ok: !findings.some((f) => f.level === "error"), url, httpStatus: 402, x402Version: c.x402Version ?? null, options, findings };
}

export class InputError extends Error {}
