import { test } from "node:test";
import assert from "node:assert/strict";
import { lintChallenge, type Supported } from "../src/checks.ts";
import { isPrivateIp, assertPublicUrl } from "../src/safeFetch.ts";

const SUP: Supported = new Map([
  ["eip155:42220", [
    { asset: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C", symbol: "USDC", decimals: 6, name: "USDC", version: "2", assetTransferMethod: "eip3009" },
    { asset: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", symbol: "USDT", decimals: 6, name: "Tether USD", version: "1", assetTransferMethod: "eip3009" },
    { asset: "0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0", symbol: "wBRL", decimals: 18, name: "Real Brasileño", version: "1", assetTransferMethod: "permit2" },
  ]],
]);
const good = { scheme: "exact", network: "eip155:42220", amount: "1000", asset: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C", payTo: "0x9B6121eB5396980edBa817A4Cd46F7CF12226597", maxTimeoutSeconds: 300, extra: { name: "USDC", version: "2" } };
const errors = (r: ReturnType<typeof lintChallenge>) => r.findings.filter((f) => f.level === "error").map((f) => f.message);

test("a correct v2 challenge has no errors", () => {
  assert.deepEqual(errors(lintChallenge({ x402Version: 2, resource: { url: "x" }, accepts: [good] }, true, SUP)), []);
});

test("USDT with the symbol as EIP-712 name is caught", () => {
  const e = errors(lintChallenge({ x402Version: 2, resource: {}, accepts: [{ ...good, asset: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", extra: { name: "USDT", version: "1" } }] }, true, SUP));
  assert.match(e[0], /should be "Tether USD"/);
});

test("permit2 asset without assetTransferMethod is caught", () => {
  const e = errors(lintChallenge({ x402Version: 2, resource: {}, accepts: [{ ...good, asset: "0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0", amount: "10000000000000000", extra: { name: "Real Brasileño", version: "1" } }] }, true, SUP));
  assert.ok(e.some((m) => /permit2/.test(m)));
});

test("unsupported asset, bad amount and zero payTo are errors", () => {
  const e = errors(lintChallenge({ x402Version: 2, resource: {}, accepts: [{ ...good, asset: "0x0000000000000000000000000000000000000001", amount: "1.5", payTo: "0x0000000000000000000000000000000000000000" }] }, true, SUP));
  assert.equal(e.length, 3);
});

test("v1 body-only challenge warns, and v1 network names map to Celo", () => {
  const r = lintChallenge({ x402Version: 1, accepts: [{ ...good, network: "celo", amount: undefined, maxAmountRequired: "1000" }] }, false, SUP);
  assert.deepEqual(errors(r), []);
  assert.equal(r.findings.filter((f) => f.level === "warn").length, 2);
});

test("a $6 USDC price warns about decimals", () => {
  const r = lintChallenge({ x402Version: 2, resource: {}, accepts: [{ ...good, amount: "6000000" }] }, true, SUP);
  assert.ok(r.findings.some((f) => /decimals/.test(f.message)));
});

test("private addresses are refused", async () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "::ffff:127.0.0.1"]) assert.ok(isPrivateIp(ip), ip);
  for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700::1111"]) assert.ok(!isPrivateIp(ip), ip);
  await assert.rejects(assertPublicUrl("https://127.0.0.1/x"));
  await assert.rejects(assertPublicUrl("http://example.com"));
  await assert.rejects(assertPublicUrl("https://user:pw@example.com"));
});
