const dns = require('dns').promises;
const net = require('net');

// Message ma pehli link nu preview (title, description, photo) server pote lave.
// SURAKSHA: koi "http://localhost" ke "192.168.x.x" jevi andar ni link mukine server pase
// office/ghar na network ni vastu mangave nahi, e mate private IP bandh (SSRF thi bachva).

const TIMEOUT_MS = 4000;
const MAX_BYTES = 512 * 1024; // HTML no fakt pehlo 512 KB j vanchiye
const MAX_REDIRECTS = 3;

// Text mathi pehli http/https link
function firstUrl(text) {
  const match = typeof text === 'string' && text.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0].replace(/[).,!?]+$/, '') : null;
}

// Andar na (private) IP: localhost, 10.x, 172.16-31.x, 192.168.x, 169.254.x, IPv6 local...
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateIp(v6.slice(7));
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80');
}

// URL safe che? fakt http/https, sacho port, ane DNS badha IP public hova joie
async function isSafeUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  if (url.port && !['80', '443'].includes(url.port)) return false;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return !isPrivateIp(host);
  try {
    const addrs = await dns.lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

// HTML mathi <meta property="og:title" content="..."> jevu kadho
function meta(html, names) {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`,
      'i'
    );
    const m = html.match(re);
    if (m) return decode(m[1] ?? m[2]);
  }
  return '';
}

function decode(s = '') {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

// Redirect manually (dar redirect pachhi fari safe check)
async function fetchHtml(url) {
  let current = url;
  for (let i = 0; i <= MAX_REDIRECTS; i += 1) {
    if (!(await isSafeUrl(current))) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ChatAppLinkPreview/1.0)', Accept: 'text/html' },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        current = new URL(res.headers.get('location'), current).toString();
        continue;
      }
      if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return null;

      // Fakt pehla MAX_BYTES vanchiye
      const reader = res.body.getReader();
      const chunks = [];
      let size = 0;
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
      }
      reader.cancel().catch(() => {});
      return { html: Buffer.concat(chunks).toString('utf8'), finalUrl: current };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

// Preview banavo: { url, title, description, image, site } athva null
async function getLinkPreview(text) {
  const url = firstUrl(text);
  if (!url) return null;
  const page = await fetchHtml(url);
  if (!page) return null;
  const { html, finalUrl } = page;

  const titleTag = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = meta(html, ['og:title', 'twitter:title']) || decode(titleTag?.[1] || '');
  if (!title) return null;
  let image = meta(html, ['og:image', 'twitter:image']);
  if (image) {
    try {
      image = new URL(image, finalUrl).toString();
      if (!/^https?:/i.test(image)) image = '';
    } catch {
      image = '';
    }
  }
  return {
    url,
    title: title.slice(0, 200),
    description: meta(html, ['og:description', 'description', 'twitter:description']).slice(0, 300),
    image: image.slice(0, 500),
    site: meta(html, ['og:site_name']) || new URL(finalUrl).hostname,
  };
}

module.exports = { getLinkPreview, firstUrl };
