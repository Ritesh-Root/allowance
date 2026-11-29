/**
 * Local state under ~/.allowance (or $ALLOWANCE_HOME):
 *   config.json   network, wallet address, serialized session, policy   (agent + owner)
 *   session.key   the session private key                               (agent)
 *   owner.key     the wallet's admin key                                (owner CLI only; never read by the MCP server)
 *   ledger.db     receipts and approvals
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Hex } from "viem";
import { DEFAULT_POLICY, type Policy } from "./policy.js";
import type { NetworkName } from "./networks.js";

export type Config = {
  network: NetworkName;
  wallet: `0x${string}`;
  /** serializeSession() output; the key itself is in session.key. */
  session?: unknown;
  sessionExpiry?: number;
  policy: Policy;
  agentId?: string;
};

export const home = () => process.env.ALLOWANCE_HOME ?? path.join(os.homedir(), ".allowance");
const p = (f: string) => path.join(home(), f);

function ensureHome() {
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 });
}

export function writeSecret(name: "owner.key" | "session.key", key: Hex) {
  ensureHome();
  fs.writeFileSync(p(name), key + "\n", { mode: 0o600 });
}

export function readSecret(name: "owner.key" | "session.key"): Hex {
  const f = p(name);
  if (!fs.existsSync(f)) throw new Error(`${f} not found. Run \`allowance init\` first.`);
  return fs.readFileSync(f, "utf8").trim() as Hex;
}

export const hasConfig = () => fs.existsSync(p("config.json"));

export function readConfig(): Config {
  if (!hasConfig()) throw new Error(`No wallet yet. Run \`allowance init\` (config dir: ${home()}).`);
  const c = JSON.parse(fs.readFileSync(p("config.json"), "utf8")) as Config;
  return { ...c, policy: { ...DEFAULT_POLICY, ...c.policy } };
}

export function writeConfig(c: Config) {
  ensureHome();
  fs.writeFileSync(p("config.json"), JSON.stringify(c, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2), { mode: 0o600 });
}

export const ledgerPath = () => {
  ensureHome();
  return p("ledger.db");
};
