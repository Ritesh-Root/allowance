/**
 * Owner dashboard: `allowance dashboard` serves a local page on 127.0.0.1 showing balance, today's
 * spend against the cap, receipts and pending approvals, with Approve / Deny / Revoke buttons.
 * Every request needs the random token printed at start, so other local pages cannot drive it.
 */
import http from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { NETWORKS } from "./networks.js";
import { Ledger, startOfUtcDay } from "./ledger.js";
import { ledgerPath, readConfig } from "./store.js";
import { balances, revoke } from "./wallet.js";

const PAGE = (token: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Allowance</title>
<style>
:root{--bg:#f6f5f1;--card:#fff;--ink:#1d1d1b;--mute:#6b6a64;--line:#e4e2da;--accent:#2f6f4f;--warn:#b5651d;--bad:#a33a2e}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--card:#1e1e1c;--ink:#ecebe6;--mute:#9b998f;--line:#2e2d2a;--accent:#6fbf93;--warn:#e0a060;--bad:#e07a6e}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,sans-serif}
main{max-width:880px;margin:0 auto;padding:28px 16px 64px}
h1{font-size:22px;margin:0 0 4px}.sub{color:var(--mute);margin:0 0 24px;font-size:13px;word-break:break-all}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:24px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.k{color:var(--mute);font-size:12px;text-transform:uppercase;letter-spacing:.04em}.v{font-size:22px;font-variant-numeric:tabular-nums;margin-top:2px}
.bar{height:6px;background:var(--line);border-radius:3px;margin-top:8px;overflow:hidden}.bar i{display:block;height:100%;background:var(--accent)}
h2{font-size:15px;margin:28px 0 10px}
.row{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:8px}
.top{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}.amt{font-variant-numeric:tabular-nums;font-weight:600}
.why{margin-top:4px}.meta{color:var(--mute);font-size:12px;margin-top:4px;word-break:break-all}
.pill{font-size:11px;padding:1px 8px;border-radius:99px;border:1px solid var(--line)}
.settled{color:var(--accent)}.failed,.refused{color:var(--bad)}.signed{color:var(--warn)}
button{font:inherit;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:6px 14px;cursor:pointer}
button.go{background:var(--accent);border-color:var(--accent);color:#fff}button.bad{color:var(--bad);border-color:var(--bad)}
button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.acts{display:flex;gap:8px;margin-top:10px}.empty{color:var(--mute)}a{color:var(--accent)}
.danger{margin-top:36px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
</style></head><body><main>
<h1>Allowance</h1><p class="sub" id="who">Loading…</p>
<div class="grid" id="stats"></div>
<h2>Waiting for you</h2><div id="approvals"></div>
<h2>Receipts</h2><div id="receipts"></div>
<div class="danger card"><div><strong>Kill switch</strong><div class="meta">Revokes the agent's session key on-chain. It cannot pay again until you grant a new one.</div></div><button class="bad" id="revoke">Revoke session</button></div>
</main><script>
const T=${JSON.stringify(token)};
const api=(p,o={})=>fetch(p,{...o,headers:{'x-allowance-token':T}}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error||r.status);return j});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const usd=n=>'$'+(n>0&&n<0.01?n.toFixed(4):n.toFixed(2));
async function load(){
  const s=await api('/api/state');
  document.getElementById('who').textContent=s.wallet+' · Celo '+s.network+(s.agentId?' · ERC-8004 #'+s.agentId:'');
  const pct=Math.min(100,s.today.capUsd?100*s.today.spentUsd/s.today.capUsd:0);
  const bal=s.balance.error?'unavailable':s.balance.tokens.map(t=>(t.amount??0).toFixed(3)+' '+t.symbol).join(' · ');
  document.getElementById('stats').innerHTML=
   '<div class="card"><div class="k">Spent today</div><div class="v">'+usd(s.today.spentUsd)+' <span class="k">of '+usd(s.today.capUsd)+'</span></div><div class="bar"><i style="width:'+pct+'%"></i></div></div>'+
   '<div class="card"><div class="k">Wallet</div><div class="v" style="font-size:16px">'+esc(bal)+'</div></div>'+
   '<div class="card"><div class="k">Session</div><div class="v" style="font-size:16px">'+(s.sessionExpiry?'until '+new Date(s.sessionExpiry*1000).toLocaleString():'none')+'</div></div>'+
   '<div class="card"><div class="k">Ask first above</div><div class="v">'+usd(s.policy.askAboveUsd)+'</div><div class="meta">'+esc(s.policy.allowHosts.join(', '))+'</div></div>';
  const ap=document.getElementById('approvals');
  ap.innerHTML=s.approvals.length?s.approvals.map(a=>'<div class="row"><div class="top"><span class="amt">up to '+usd(a.max_usd)+'</span><span>'+esc(a.host)+'</span></div><div class="why">'+esc(a.reason)+'</div><div class="meta">'+esc(a.url)+'</div><div class="acts"><button class="go" data-a="approve" data-id="'+esc(a.id)+'">Approve</button><button data-a="deny" data-id="'+esc(a.id)+'">Deny</button></div></div>').join(''):'<p class="empty">Nothing waiting.</p>';
  const rc=document.getElementById('receipts');
  rc.innerHTML=s.receipts.length?s.receipts.map(r=>'<div class="row"><div class="top"><span class="amt">'+usd(r.amount_usd)+' '+esc(r.token)+'</span><span>'+esc(r.host)+'</span><span class="pill '+esc(r.status)+'">'+esc(r.status)+'</span><span class="meta" style="margin:0">'+new Date(r.ts).toLocaleString()+'</span></div><div class="why">'+esc(r.reason)+'</div>'+(r.tx?'<div class="meta"><a target="_blank" rel="noopener" href="'+esc(r.explorer)+'">'+esc(r.tx)+'</a></div>':'')+(r.error?'<div class="meta">'+esc(r.error)+'</div>':'')+'</div>').join(''):'<p class="empty">No payments yet.</p>';
}
document.addEventListener('click',async e=>{const b=e.target.closest('button[data-a]');if(!b)return;b.disabled=true;try{await api('/api/'+b.dataset.a+'/'+b.dataset.id,{method:'POST'})}catch(x){alert(x.message)}load()});
document.getElementById('revoke').onclick=async e=>{if(!confirm('Revoke the agent\\'s session on-chain?'))return;e.target.disabled=true;e.target.textContent='Revoking…';try{const r=await api('/api/revoke',{method:'POST'});alert('Revoked. '+(r.explorer||''))}catch(x){alert(x.message)}e.target.disabled=false;e.target.textContent='Revoke session';load()};
load().catch(e=>document.getElementById('who').textContent='Error: '+e.message);setInterval(()=>load().catch(()=>{}),10000);
</script></body></html>`;

export async function runDashboard(port = 4402) {
  const token = randomBytes(16).toString("hex");
  const ledger = new Ledger(ledgerPath());
  const ok = (req: http.IncomingMessage) => {
    const got = Buffer.from(String(req.headers["x-allowance-token"] ?? ""));
    const want = Buffer.from(token);
    return got.length === want.length && timingSafeEqual(got, want);
  };
  const send = (res: http.ServerResponse, code: number, body: unknown, type = "application/json") => {
    res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    try {
      if (req.method === "GET" && url.pathname === "/") {
        if (url.searchParams.get("t") !== token) return send(res, 403, "Open the link printed by `allowance dashboard`.", "text/plain");
        return send(res, 200, PAGE(token), "text/html; charset=utf-8");
      }
      if (!ok(req)) return send(res, 403, { error: "bad token" });
      if (req.method === "GET" && url.pathname === "/api/state") {
        const cfg = readConfig();
        const net = NETWORKS[cfg.network];
        const spent = ledger.spentSince(startOfUtcDay(Date.now()), net.chainId);
        const bal = await balances(cfg).catch((e) => ({ error: (e as Error).message.split("\n")[0] }));
        return send(res, 200, {
          network: cfg.network, wallet: cfg.wallet, agentId: cfg.agentId ?? null, balance: bal,
          sessionExpiry: cfg.session ? cfg.sessionExpiry ?? null : null, policy: cfg.policy,
          today: { spentUsd: spent, capUsd: cfg.policy.dailyCapUsd },
          approvals: ledger.approvals("pending"),
          receipts: ledger.receipts(50).map((r) => ({ ...r, explorer: r.tx ? net.explorerTx(r.tx) : null })),
        });
      }
      const m = url.pathname.match(/^\/api\/(approve|deny)\/(appr_[0-9a-f]{8})$/);
      if (req.method === "POST" && m) {
        const a = ledger.approval(m[2]);
        if (!a || a.status !== "pending") return send(res, 409, { error: "not pending" });
        ledger.decide(m[2], m[1] === "approve" ? "approved" : "denied");
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && url.pathname === "/api/revoke") return send(res, 200, await revoke());
      send(res, 404, { error: "not found" });
    } catch (e) {
      send(res, 500, { error: (e as Error).message.split("\n")[0] });
    }
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  return `http://127.0.0.1:${port}/?t=${token}`;
}
