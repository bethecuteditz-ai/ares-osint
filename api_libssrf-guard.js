// Real SSRF hardening: reject IP-literal targets outright, and DNS-resolve every
// whitelisted hostname to make sure it doesn't currently point at a private,
// loopback, link-local, or cloud-metadata address (defends against DNS rebinding
// even for domains you trust today).
import dns from 'node:dns/promises';
import net from 'node:net';

const IPV4_PRIVATE_PREFIXES = ['10.', '127.', '169.254.', '0.', '100.64.'];
function isPrivateIPv4(ip) {
  if (IPV4_PRIVATE_PREFIXES.some(p => ip.startsWith(p))) return true;
  if (ip.startsWith('192.168.')) return true;
  const parts = ip.split('.').map(Number);
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}
function isPrivateIPv6(ip) {
  const low = ip.toLowerCase();
  if (low === '::1') return true;
  if (low.startsWith('fc') || low.startsWith('fd')) return true; // fc00::/7 unique local
  if (low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) return true; // fe80::/10
  if (low.startsWith('::ffff:')) return isPrivateIPv4(low.split(':').pop());
  return false;
}
export function isPrivateIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIPv4(ip);
  if (version === 6) return isPrivateIPv6(ip);
  return true; // not a valid IP at all — treat as unsafe rather than silently pass it
}

export function isIpLiteral(hostname) {
  return net.isIP(hostname) !== 0;
}

// Throws with a short, non-revealing message on any violation.
export async function assertSafeTarget(hostname) {
  if (isIpLiteral(hostname)) throw new Error('IP-literal targets are not permitted');
  let addresses;
  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('DNS resolution failed for target host');
  }
  if (!addresses.length) throw new Error('Target host did not resolve');
  for (const { address } of addresses) {
    if (isPrivateIp(address)) throw new Error('Target host resolves to a non-public address');
  }
}