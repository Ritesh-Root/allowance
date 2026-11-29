import { signerFromPrivateKey, createClient, CELO_SEPOLIA, deserializeSession, selectX402Requirement, signX402Payment, checkX402Approvals } from '@altananetwork/sdk'
import fs from 'node:fs'
const s = JSON.parse(fs.readFileSync(new URL('../.secrets/spike-testnet.json', import.meta.url)))
const session = deserializeSession(s.session, signerFromPrivateKey(s.sessionKey))
const url = 'https://gateway.usebuy.ai/v1/social/x/posts/search'
const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: 'celo agents' }) }
const r1 = await fetch(url, init)
const body = JSON.parse(Buffer.from(r1.headers.get('payment-required'), 'base64').toString())
const req = body.accepts.find(a => a.network === 'eip155:11142220')
console.log('requirement', JSON.stringify(req))
const client = createClient({ chains: [CELO_SEPOLIA] })
try { console.log('approvals', JSON.stringify(await client.checkX402Approvals?.(session, req) ?? await checkX402Approvals(session, req), (k,v)=>typeof v==='bigint'?v.toString():v)) } catch (e) { console.log('approvals err', e.message) }
const { header } = await signX402Payment(session, { ...req, resource: body.resource, x402Version: 2 })
const r2 = await fetch(url, { ...init, headers: { ...init.headers, 'PAYMENT-SIGNATURE': header, 'X-PAYMENT': header } })
console.log('retry', r2.status)
for (const [k,v] of r2.headers) if (/payment|x-/.test(k)) console.log(k, v.length>300 ? Buffer.from(v,'base64').toString().slice(0,600) : v)
const t = await r2.text(); console.log(t.slice(0, 300)); try { console.log('error:', JSON.parse(t).error) } catch {}
const dec = JSON.parse(Buffer.from(header, 'base64').toString())
console.log('ENVELOPE', JSON.stringify(dec, (k,v)=> typeof v==='string' && v.length>140 ? v.slice(0,30)+'…('+v.length+')' : v, 1))
// variant B: restore the 402's resource object verbatim (not covered by the EIP-3009 signature)
const B = { ...dec, resource: body.resource }
delete B.scheme; delete B.network
const hb = Buffer.from(JSON.stringify(B)).toString('base64')
const r3 = await fetch(url, { ...init, headers: { ...init.headers, 'PAYMENT-SIGNATURE': hb } })
console.log('variantB', r3.status)
const pr = r3.headers.get('payment-required'); if (pr) console.log(JSON.parse(Buffer.from(pr,'base64').toString()).error)
const resp = r3.headers.get('payment-response'); if (resp) console.log('PAYMENT-RESPONSE', Buffer.from(resp,'base64').toString())
console.log((await r3.text()).slice(0, 300))
