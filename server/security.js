import dns from 'node:dns/promises';
import net from 'node:net';

// Block non-public ranges. This is a defense-in-depth guard, not a network firewall.
function publicIPv4(ip) {
  const x = ip.split('.').map(Number);
  if (x.length !== 4 || x.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a,b,c] = x;
  if (a === 0 || a === 10 || a === 127 || a >= 224 ||
      a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 ||
      a === 192 && b === 168 || a === 100 && b >= 64 && b <= 127 ||
      a === 198 && (b === 18 || b === 19) || a === 192 && b === 0 && c === 0 ||
      a === 192 && b === 0 && c === 2 || a === 198 && b === 51 && c === 100 ||
      a === 203 && b === 0 && c === 113) return false;
  return true;
}

function publicIPv6(ip) {
  const s = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (s.includes('.')) return false; // mapped IPv4 and non-canonical forms
  if (!s.includes(':') || s.includes('%')) return false;
  // Only global unicast (2000::/3), excluding documentation prefix.
  return /^[23][0-9a-f]{0,3}:/.test(s) && !s.startsWith('2001:db8:');
}

export function isPublicIP(ip) {
  const kind = net.isIP(ip);
  return kind === 4 ? publicIPv4(ip) : kind === 6 ? publicIPv6(ip) : false;
}

export async function validatePublicUrl(raw) {
  let parsed;
  try { parsed = new URL(raw); } catch { throw new Error('Please enter a valid absolute URL.'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Only HTTP(S) links are accepted.');
  if (parsed.username || parsed.password) throw new Error('URLs with embedded credentials are not allowed.');
  if (parsed.port && !['80','443'].includes(parsed.port)) throw new Error('Only standard web ports are allowed.');
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') ||
      hostname.endsWith('.internal') || hostname.endsWith('.test') || hostname.endsWith('.invalid')) {
    throw new Error('Private/local hostnames are not allowed.');
  }
  if (net.isIP(hostname)) {
    if (!isPublicIP(hostname)) throw new Error('Non-public IP addresses are not allowed.');
  } else {
    let addresses;
    try { addresses = await dns.lookup(hostname, { all: true }); }
    catch { throw new Error('Unable to resolve the domain.'); }
    if (!addresses.length || addresses.some(item => !isPublicIP(item.address))) {
      throw new Error('This domain resolves to a non-public IP address.');
    }
  }
  parsed.hash = '';
  return parsed.toString();
}
