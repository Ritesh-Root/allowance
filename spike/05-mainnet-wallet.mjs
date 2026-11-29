// Mainnet agent wallet (counterfactual: registers with the Altana relay, sends no tx).
// NEVER send plain transactions from this key: it is an EIP-7702 account (see SPIKE.md gotcha 3).
import { createClient, CELO, signerFromPrivateKey } from '@altananetwork/sdk'
import { generatePrivateKey } from 'viem/accounts'
import fs from 'node:fs'
const F = new URL('../.secrets/mainnet.json', import.meta.url)
const s = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : {}
if (!s.adminKey) { s.adminKey = generatePrivateKey(); fs.writeFileSync(F, JSON.stringify(s, null, 2), { mode: 0o600 }) }
const client = createClient({ chains: [CELO], appCode: ['allowance', 'celo_87abb5b402ed'] })
const wallet = await client.createWallet({ signer: signerFromPrivateKey(s.adminKey) })
s.address = wallet.address; fs.writeFileSync(F, JSON.stringify(s, null, 2), { mode: 0o600 })
console.log(wallet.address)
