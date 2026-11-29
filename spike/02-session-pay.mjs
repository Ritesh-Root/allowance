// Spike step 2: grant capped session, agent pays buy gateway via x402 from the Altana wallet
import { createClient, CELO_SEPOLIA, signerFromPrivateKey, serializeSession, deserializeSession, NATIVE_TOKEN } from '@altananetwork/sdk'
import fs from 'node:fs'
import { generatePrivateKey } from 'viem/accounts'
const F = new URL('../.secrets/spike-testnet.json', import.meta.url)
const s = JSON.parse(fs.readFileSync(F))
const USDC = '0x01C5C0122039549AD1493B8220cABEdD739BC44E' // Celo Sepolia USDC
const client = createClient({ chains: [CELO_SEPOLIA], appCode: ['allowance', 'celo_68e51bb8e49b'],
  agentIdentity: { name: 'Allowance (spike)', description: 'Pocket money for AI agents: capped, revocable x402 payments.', endpoint: 'https://github.com/Ritesh-Root/allowance' } })
const admin = signerFromPrivateKey(s.adminKey)
const wallet = await client.createWallet({ signer: admin })
if (!s.sessionKey) { s.sessionKey = generatePrivateKey(); delete s.session; fs.writeFileSync(F, JSON.stringify(s, null, 2), { mode: 0o600 }) }
const sessionSigner = signerFromPrivateKey(s.sessionKey)
let session
if (s.session) session = deserializeSession(s.session, sessionSigner)
else {
  session = await client.grantSession({
    wallet, signer: admin, sessionSigner,
    permissions: { spend: [{ token: USDC, limit: 50_000n, period: 'day' }] }, // 0.05 USDC/day
    expiry: Math.floor(Date.now() / 1000) + 24 * 3600,
    x402Tokens: [USDC],
    feeToken: NATIVE_TOKEN,
    onStatus: (st, d) => console.log('  grant:', st, d ? JSON.stringify(d) : ''),
  })
  console.log('granted tx', session.transactionHash, 'identity', JSON.stringify(session.agentIdentities ?? null))
  s.session = serializeSession(session)
  fs.writeFileSync(F, JSON.stringify(s, (k,v)=>typeof v==='bigint'?v.toString():v, 2), { mode: 0o600 })
}
console.log('paying buy gateway ...')
const res = await client.fetchWithX402({ session, chainId: 11142220, preferRail: 'eip3009',
  url: 'https://gateway.usebuy.ai/v1/social/x/posts/search',
  init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: 'celo agents' }) } })
console.log('status', res.status)
for (const h of ['payment-response','x-payment-response']) if (res.headers.get(h)) console.log(h, Buffer.from(res.headers.get(h),'base64').toString().slice(0,400))
console.log((await res.text()).slice(0, 500))
