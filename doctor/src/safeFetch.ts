/** Fetch a user-supplied URL without letting it reach private networks (SSRF guard). */
import { lookup } from "node:dns/promises";
import net from "node:net";

const PRIVATE_V4 = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const;

const v4ToInt = (ip: string) => ip.split(".").reduce((a, o) => (a << 8) + Number(o), 0) >>> 0;

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const n = v4ToInt(ip);
    return PRIVATE_V4.some(([base, bits]) => (n >>> (32 - bits)) === (v4ToInt(base) >>> (32 - bits)));
  }
  const x = ip.toLowerCase();
  if (x.startsWith("::ffff:")) return isPrivateIp(x.slice(7));
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe8") || x.startsWith("fe9") || x.startsWith("fea") || x.startsWith("feb") || x.startsWith("ff");
}

export class UnsafeUrlError extends Error {}

export async function assertPublicUrl(raw: string, allowHttp = false): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new UnsafeUrlError("not a valid URL");
  }
  if (u.protocol !== "https:" && !(allowHttp && u.protocol === "http:")) throw new UnsafeUrlError("only https URLs are checked");
  if (u.username || u.password) throw new UnsafeUrlError("URLs with credentials are not accepted");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new UnsafeUrlError(`cannot resolve ${host}`);
  if (addrs.some((a) => isPrivateIp(a.address))) throw new UnsafeUrlError("private or local addresses are not checked");
  return u;
}

/** One request, no redirects followed, 8 s timeout, body capped at 256 KB. */
export async function safeFetch(raw: string, init: RequestInit = {}, allowHttp = false): Promise<{ res: Response; body: string }> {
  const u = await assertPublicUrl(raw, allowHttp);
  const res = await fetch(u, { ...init, redirect: "manual", signal: AbortSignal.timeout(8000) });
  const reader = res.body?.getReader();
  let body = "";
  if (reader) {
    const dec = new TextDecoder();
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 256 * 1024) {
        await reader.cancel();
        break;
      }
      body += dec.decode(value, { stream: true });
    }
  }
  return { res, body };
}
