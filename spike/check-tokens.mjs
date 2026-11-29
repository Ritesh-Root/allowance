import { createPublicClient, http, toFunctionSelector, getAddress } from 'viem'
import { celo } from 'viem/chains'
const c = createPublicClient({ chain: celo, transport: http('https://forno.celo.org') })
const sels = {
  'twa(v,r,s)': toFunctionSelector('transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)'),
  'twa(bytes) [1271-aware]': toFunctionSelector('transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,bytes)'),
}
const IMPL_SLOTS = ['0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc','0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3']
const tokens = { USDC:'0xcebA9300f2b948710d2653dD7B07f33A8B32118C', USDT:'0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e', USAT:'0xD2ab3C9A02DBBAB236BfEC45D1d755DF4267F771' }
for (const [n,a] of Object.entries(tokens)) {
  let code = await c.getCode({ address: a }); let impl = a
  for (const s of IMPL_SLOTS) { const v = await c.getStorageAt({ address: a, slot: s }); if (v && BigInt(v) !== 0n) { impl = getAddress('0x'+v.slice(-40)); code = await c.getCode({ address: impl }); break } }
  const res = Object.fromEntries(Object.entries(sels).map(([k,s]) => [k, code.includes(s.slice(2))]))
  console.log(n, 'impl', impl, 'codeLen', code.length, res)
}
