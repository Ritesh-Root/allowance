import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, hostAllowed, type Policy } from "../src/policy.ts";

const P: Policy = { dailyCapUsd: 1, askAboveUsd: 0.1, allowHosts: ["gateway.usebuy.ai", "*.example.com"] };
const base = { host: "gateway.usebuy.ai", amountUsd: 0.005, spentTodayUsd: 0, approved: false };

test("pays a cheap call to an allowlisted seller", () => {
  assert.deepEqual(decide(base, P), { action: "pay" });
});

test("asks for a seller not on the allowlist", () => {
  assert.equal(decide({ ...base, host: "evil.io" }, P).action, "ask");
});

test("asks above the ask-first limit", () => {
  assert.equal(decide({ ...base, amountUsd: 0.5 }, P).action, "ask");
});

test("an owner approval covers allowlist and ask-first", () => {
  assert.equal(decide({ ...base, host: "evil.io", amountUsd: 0.5, approved: true }, P).action, "pay");
});

test("the daily cap is hard: denied even with approval", () => {
  const d = decide({ ...base, amountUsd: 0.2, spentTodayUsd: 0.9, approved: true }, P);
  assert.equal(d.action, "deny");
});

test("exactly hitting the cap is allowed", () => {
  assert.equal(decide({ ...base, amountUsd: 0.1, spentTodayUsd: 0.9 }, P).action, "pay");
});

test("wildcard hosts match subdomains only", () => {
  assert.ok(hostAllowed("api.example.com", P.allowHosts));
  assert.ok(!hostAllowed("example.com.evil.io", P.allowHosts));
  assert.ok(!hostAllowed("notexample.com", P.allowHosts));
});

test("an unreadable price is denied", () => {
  assert.equal(decide({ ...base, amountUsd: NaN }, P).action, "deny");
});
