// Cloudflare Worker: runs ONLY on "/" and "/index.html" (see wrangler.jsonc run_worker_first).
// Routes visitors to /pl (Poland IP) or /eng (rest of the world), honoring any saved ym_lang cookie.

function parseCookie(header, name) {
  if (!header) return null;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function detectLanguage(request) {
  const cookieLang = parseCookie(request.headers.get('Cookie'), 'ym_lang');
  if (cookieLang === 'pl' || cookieLang === 'eng') return cookieLang;

  // Primary signal: Cloudflare IP geolocation
  const country = request.cf?.country;
  if (country) {
    return country.toUpperCase() === 'PL' ? 'pl' : 'eng';
  }

  // Fallback (local dev without cf.country): Accept-Language header
  const accept = (request.headers.get('Accept-Language') || '').toLowerCase();
  if (/^\s*pl\b|,\s*pl\b/.test(accept)) return 'pl';
  return 'eng';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/' || url.pathname === '/index.html') {
      const lang = detectLanguage(request);
      const target = `${url.origin}/${lang}${url.search}`;
      return new Response(null, {
        status: 302,
        headers: {
          Location: target,
          'Cache-Control': 'private, no-store',
          Vary: 'Cookie, CF-IPCountry, Accept-Language'
        }
      });
    }

    return env.ASSETS.fetch(request);
  }
};
