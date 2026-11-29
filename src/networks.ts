import { CELO, CELO_SEPOLIA, NATIVE_TOKEN, type NetworkConfig } from "@altananetwork/sdk";
import type { Address } from "viem";

/** ERC-8021 attribution codes on every transaction: our app code + the hackathon-assigned code. */
export const ATTRIBUTION = ["allowance", "celo_87abb5b402ed"];

export type NetworkName = "mainnet" | "testnet";

/** A USD stablecoin we are willing to pay in. Only these are priced, so policy math stays in dollars. */
export type Stablecoin = { symbol: string; address: Address; decimals: number };

export type AllowanceNetwork = {
  name: NetworkName;
  altana: NetworkConfig;
  chainId: number;
  stablecoins: Stablecoin[];
  /** Relay fee token. Testnet relay fees in USDC are huge, so pay them in CELO there. */
  feeToken?: Address;
  explorerTx: (hash: string) => string;
};

export const NETWORKS: Record<NetworkName, AllowanceNetwork> = {
  mainnet: {
    name: "mainnet",
    altana: CELO,
    chainId: 42220,
    stablecoins: [
      { symbol: "USDC", address: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C", decimals: 6 },
      { symbol: "USDT", address: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", decimals: 6 },
    ],
    explorerTx: (h) => `https://celoscan.io/tx/${h}`,
  },
  testnet: {
    name: "testnet",
    altana: CELO_SEPOLIA,
    chainId: 11142220,
    stablecoins: [{ symbol: "USDC", address: "0x01C5C0122039549AD1493B8220cABEdD739BC44E", decimals: 6 }],
    feeToken: NATIVE_TOKEN,
    explorerTx: (h) => `https://celo-sepolia.blockscout.com/tx/${h}`,
  },
};

export function findStablecoin(net: AllowanceNetwork, asset: string): Stablecoin | undefined {
  return net.stablecoins.find((s) => s.address.toLowerCase() === asset.toLowerCase());
}
