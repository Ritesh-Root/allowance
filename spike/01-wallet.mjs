// Spike step 1: owner key + Altana smart wallet address on Celo Sepolia (no tx yet)
import { createClient, CELO_SEPOLIA, signerFromPrivateKey } from '@altananetwork/sdk'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import fs from 'node:fs'
const F = new URL('../.secrets/spike-testnet.json', import.meta.url)
let s = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : {}
if (!s.adminKey) { s.adminKey = generatePrivateKey(); fs.writeFileSync(F, JSON.stringify(s, null, 2), { mode: 0o600 }) }
const client = createClient({ chains: [CELO_SEPOLIA], appCode: ['allowance', 'celo_87abb5b402ed'],
  agentIdentity: { name: 'Allowance (spike)', description: 'Pocket money for AI agents: capped, revocable x402 payments.', endpoint: 'https://github.com/Ritesh-Root/allowance' } })
const admin = signerFromPrivateKey(s.adminKey)
const wallet = await client.createWallet({ signer: admin })
s.wallet = wallet; fs.writeFileSync(F, JSON.stringify(s, (k,v)=>typeof v==='bigint'?v.toString():v, 2), { mode: 0o600 })
console.log('admin EOA :', privateKeyToAccount(s.adminKey).address)
console.log('wallet    :', JSON.stringify(wallet, (k,v)=>typeof v==='bigint'?v.toString():v))
