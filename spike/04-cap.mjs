import { signerFromPrivateKey, deserializeSession, checkX402SpendCap, createClient, CELO_SEPOLIA } from '@altananetwork/sdk'
import fs from 'node:fs'
const s = JSON.parse(fs.readFileSync(new URL('../.secrets/spike-testnet.json', import.meta.url)))
const session = deserializeSession(s.session, signerFromPrivateKey(s.sessionKey))
const base = { scheme:'exact', network:'eip155:11142220', asset:'0x01C5C0122039549AD1493B8220cABEdD739BC44E', payTo:'0x20faAca5F980E29639A0FCC6dcA6988E18ed333B', maxTimeoutSeconds:300, extra:{name:'USDC',version:'2'} }
for (const amount of ['5000','60000']) {
  try { const r = await checkX402SpendCap(session, { ...base, amount }); console.log(amount, JSON.stringify(r,(k,v)=>typeof v==='bigint'?v.toString():v)) }
  catch (e) { console.log(amount, 'REFUSED:', e.code, e.message.split('\n')[0]) }
}
