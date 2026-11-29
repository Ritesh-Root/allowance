// End-to-end: spawn the MCP server like an agent host would, then quote, pay, and read receipts.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "e2e", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", "src/cli.ts", "mcp"], env: { ...process.env } as Record<string, string> }));
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const t = (r.content as { text: string }[])[0].text;
  console.log(`\n=== ${name}\n${t.length > 1200 ? t.slice(0, 1200) + "…" : t}`);
  return JSON.parse(t);
};
console.log("tools:", (await client.listTools()).tools.map((t) => t.name).join(", "));
const search = { url: "https://gateway.usebuy.ai/v1/social/reddit/posts/search", method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "celo blockchain" }) };
await call("allowance_status");
await call("allowance_quote", search);
await call("allowance_pay_fetch", { ...search, reason: "e2e: find recent Reddit posts about Celo for the hackathon README" });
await call("allowance_receipts", { limit: 3 });
await client.close();
