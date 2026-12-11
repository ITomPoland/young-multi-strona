/* global HTMLRewriter */
// Cloudflare Worker:
//  - Serves "/" -> 302 to /pl or /eng (honoring saved ym_lang cookie, then IP/Accept-Language)
//  - Serves "/en" -> 302 to /eng
//  - Rewrites /eng HTML on the edge (lang, title, description, canonical, OG/Twitter, JSON-LD,
//    and <div class="seo-fallback">) so bots, social previews, and no-JS visitors get 100% English
//  - Returns real HTTP 404 (with noindex + localized title/fallback) for unknown document routes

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

  // Respect explicit browser language preferences sorted by q-value (matches navigator.languages)
  const accept = (request.headers.get('Accept-Language') || '').trim().toLowerCase();
  if (accept) {
    const parsed = accept
      .split(',')
      .map((part) => {
        const [tagPart, ...params] = part.trim().split(';');
        const qParam = params.find((p) => p.trim().startsWith('q='));
        const q = qParam ? parseFloat(qParam.trim().slice(2)) : 1;
        return { tag: tagPart.trim(), q: Number.isFinite(q) ? q : 0 };
      })
      .filter((item) => item.tag && item.q > 0)
      .sort((a, b) => b.q - a.q);
    for (const { tag } of parsed) {
      if (/^pl\b/.test(tag)) return 'pl';
      if (/^[a-z]{2,3}\b/.test(tag)) return 'eng';
    }
  }

  // Fallback: Cloudflare IP geolocation
  const country = request.cf?.country;
  if (country) {
    return country.toUpperCase() === 'PL' ? 'pl' : 'eng';
  }
  return 'eng';
}

const ENG_META = {
  title: 'Young Multi – Fan-made Concept Site | Lost Media, Music, Merch',
  notFoundTitle: '404 – Page Not Found | Young Multi',
  description:
    'Fan-made concept site for Polish rapper Young Multi (Michał Rychlik), unofficial project. New album LOST MEDIA out now, single "CHROME BABY", discography, YFL merch & booking.',
  ogTitle: 'Young Multi – Fan-made Concept Site',
  ogDesc:
    'New album LOST MEDIA out now, single "CHROME BABY", discography, YFL merch & booking. An interactive journey through Young Multi’s world.',
  ogAlt: 'Young Multi in a tiled room, YOUNG MULTI title – fan-made concept, Lost Media 2026',
  twDesc: 'New album LOST MEDIA out now, single "CHROME BABY", discography, YFL merch & booking.',
  fallbackHtml: `<header>
        <h1>Young Multi – Fan-made Concept Site</h1>
        <p>Michał Rychlik, Polish rapper from Głubczyce. Young Family Label (YFL).</p>
      </header>
      <main>
        <section>
          <h2>New Music</h2>
          <p>Single <a href="https://www.youtube.com/watch?v=PLMzHlRSbGw">"CHROME BABY" (Young Multi x F1LTHY)</a> is out now,
            produced by F1LTHY &amp; Ben Lidsky. Album <strong>LOST MEDIA</strong> is out now (11.12.2026, Young Family Label):
            <a href="https://open.spotify.com/album/75RssKh5YwmTkNsgpnqZb2">Spotify</a>,
            <a href="https://music.apple.com/pl/album/lost-media/6845812459">Apple Music</a>.
            <a href="https://open.spotify.com/album/7s0R5yuUCidy7Ak63lZviD">Listen to the single on Spotify</a> or
            <a href="https://yfl.lnk.to/CHROMEBABY">all platforms</a>.</p>
        </section>
        <section>
          <h2>About</h2>
          <p>A kid from Głubczyce who started with video games. His nickname came from MultiGameplayGuy — one of Poland’s biggest gaming channels on YouTube.</p>
          <p>In 2017 his debut "Nowa Fala" jumped straight to #1 on the OLiS chart. Crossing from YouTube to trap split opinions. He did it anyway.</p>
          <p>He started alone: zero connections, a mic and the internet. Today he runs Young Family Label and opened doors for the next wave of creators.</p>
        </section>
        <section>
          <h2>Merch &amp; Contact</h2>
          <p>Official store: <a href="https://sklep.yfl.pl/">sklep.yfl.pl</a> · Booking: <a href="mailto:booking@yfl.pl">booking@yfl.pl</a> · Business: <a href="mailto:biznes@yfl.pl">biznes@yfl.pl</a></p>
        </section>
      </main>`
};

function rewriteHtml(resp, { lang, is404, origin }) {
  const isEng = lang === 'eng';
  let jsonLdBuf = '';
  const rewriter = new HTMLRewriter()
    .on('html', {
      element(el) {
        if (isEng) el.setAttribute('lang', 'en');
      }
    })
    .on('title', {
      element(el) {
        if (is404) {
          el.setInnerContent(isEng ? ENG_META.notFoundTitle : '404 – nie ma takiej strony | Young Multi');
        } else if (isEng) {
          el.setInnerContent(ENG_META.title);
        }
      }
    })
    .on('meta[name="robots"]', {
      element(el) {
        if (is404) el.setAttribute('content', 'noindex');
      }
    })
    .on('link[rel="canonical"]', {
      element(el) {
        if (is404) el.remove();
        else if (isEng) el.setAttribute('href', `${origin}/eng`);
      }
    })
    .on('link[rel="manifest"]', {
      element(el) {
        if (isEng) el.setAttribute('href', '/manifest-eng.json');
      }
    })
    .on('meta[name="description"]', {
      element(el) {
        if (isEng) el.setAttribute('content', ENG_META.description);
      }
    })
    .on('meta[property="og:url"]', {
      element(el) {
        if (isEng && !is404) el.setAttribute('content', `${origin}/eng`);
      }
    })
    .on('meta[property="og:title"]', {
      element(el) {
        if (is404) el.setAttribute('content', isEng ? ENG_META.notFoundTitle : '404 – nie ma takiej strony | Young Multi');
        else if (isEng) el.setAttribute('content', ENG_META.ogTitle);
      }
    })
    .on('meta[property="og:description"]', {
      element(el) {
        if (isEng) el.setAttribute('content', ENG_META.ogDesc);
      }
    })
    .on('meta[property="og:image:alt"]', {
      element(el) {
        if (isEng) el.setAttribute('content', ENG_META.ogAlt);
      }
    })
    .on('meta[property="og:locale"]', {
      element(el) {
        if (isEng) el.setAttribute('content', 'en_US');
      }
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        if (is404) el.setAttribute('content', isEng ? ENG_META.notFoundTitle : '404 – nie ma takiej strony | Young Multi');
        else if (isEng) el.setAttribute('content', ENG_META.ogTitle);
      }
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        if (isEng) el.setAttribute('content', ENG_META.twDesc);
      }
    })
    .on('meta[name="twitter:image:alt"]', {
      element(el) {
        if (isEng) el.setAttribute('content', ENG_META.ogAlt);
      }
    })
    .on('script[type="application/ld+json"]', {
      text(chunk) {
        if (!isEng) return;
        jsonLdBuf += chunk.text;
        if (chunk.lastInTextNode) {
          const localized = jsonLdBuf
            .replaceAll('"inLanguage": "pl-PL"', '"inLanguage": "en"')
            .replaceAll('Young Multi – fanowski koncept strony | Lost Media, muzyka, merch', ENG_META.title)
            .replaceAll('Young Multi – fanowski koncept strony', ENG_META.ogTitle)
            .replaceAll(
              'Fanowski koncept strony Young Multi (Michał Rychlik), projekt nieoficjalny. Nowy album LOST MEDIA już jest, singiel „CHROME BABY”, dyskografia, merch YFL i kontakt do bookingu.',
              ENG_META.description
            )
            .replaceAll(
              'Polski raper z Głubczyc. Debiutancki album „Nowa Fala” (2017) wszedł na 1. miejsce OLiS. Związany z Young Family Label (YFL).',
              'Polish rapper from Głubczyce. Debut album "Nowa Fala" (2017) debuted at #1 on the OLiS chart. Founder of Young Family Label (YFL).'
            )
            .replaceAll('"jobTitle": "Raper"', '"jobTitle": "Rapper"')
            .replaceAll('"name": "Polska"', '"name": "Poland"')
            .replaceAll('"availableLanguage": "pl"', '"availableLanguage": ["en", "pl"]');
          chunk.replace(localized);
          jsonLdBuf = '';
        } else {
          chunk.remove();
        }
      }
    })
    .on('.seo-fallback', {
      element(el) {
        if (isEng) el.setInnerContent(ENG_META.fallbackHtml, { html: true });
      }
    });

  const rewritten = rewriter.transform(resp);
  const headers = new Headers(rewritten.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  if (is404) headers.set('X-Robots-Tag', 'noindex');
  return new Response(rewritten.body, {
    status: is404 ? 404 : 200,
    headers
  });
}

// 3D models and binary buffers: Cloudflare compresses neither model/gltf-binary nor
// application/octet-stream, so the build writes a brotli twin (vite.config.js: <file>.br) and
// this serves it as is (encodeBody: 'manual': no second compression, no CPU). Everything else
// under these folders, a Range request (the head dots) or a client without brotli: the plain file.
const MODEL_TYPES = { glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream' };
const MODEL_DIRS = ['/studio/', '/tv/'];

// Byte ranges: the static asset server answers a Range request with the whole file (200), so
// the head dots (headAsset.js asks for its GPU tier's share) and the hero video (Safari will not
// play an mp4 without 206 answers) get their ranges cut here
async function serveRange(request, env, url, type) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('Range') || '').trim());
  const full = await env.ASSETS.fetch(new Request(url.toString(), { method: 'GET' }));
  if (!m || full.status !== 200) return full;
  const buf = await full.arrayBuffer();
  const total = buf.byteLength;
  let start;
  let end;
  if (m[1] === '') {
    // a suffix: the last N bytes
    start = Math.max(0, total - Number(m[2] || 0));
    end = total - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
  }
  const headers = new Headers({
    'Content-Type': type || full.headers.get('Content-Type') || 'application/octet-stream',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Accept-Ranges': 'bytes'
  });
  const etag = full.headers.get('ETag');
  if (etag) headers.set('ETag', etag);
  if (start >= total || start > end) {
    headers.set('Content-Range', `bytes */${total}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  return new Response(request.method === 'HEAD' ? null : buf.slice(start, end + 1), { status: 206, headers });
}

async function serveModel(request, env, url) {
  if (request.headers.has('Range') && /\.(bin|mp4)$/i.test(url.pathname)) return serveRange(request, env, url);
  const ext = (url.pathname.match(/\.(glb|gltf|bin)$/i) || [])[1]?.toLowerCase();
  const wantsBr = /\bbr\b/.test(request.headers.get('Accept-Encoding') || '');
  if (ext && wantsBr && !request.headers.has('Range') && (request.method === 'GET' || request.method === 'HEAD')) {
    const br = await env.ASSETS.fetch(new Request(`${url.origin}${url.pathname}.br`, { method: request.method, headers: request.headers }));
    if (br.status === 200) {
      const headers = new Headers(br.headers);
      headers.set('Content-Type', MODEL_TYPES[ext]);
      headers.set('Content-Encoding', 'br');
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.append('Vary', 'Accept-Encoding');
      return new Response(br.body, { status: 200, headers, encodeBody: 'manual' });
    }
  }
  const res = await env.ASSETS.fetch(request);
  // (these folders hold only pictures, models and buffers: keep the year-long cache public/_headers
  // gives them, whatever path the asset server took; a 206 keeps its status and Content-Range)
  if (res.ok && !/max-age/.test(res.headers.get('Cache-Control') || '')) {
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
  return res;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const clean = url.pathname.replace(/\/+$/, '') || '/';

    if (MODEL_DIRS.some((d) => url.pathname.startsWith(d))) return serveModel(request, env, url);
    if (url.pathname === '/hero-stacked.mp4') {
      return request.headers.has('Range') ? serveRange(request, env, url, 'video/mp4') : env.ASSETS.fetch(request);
    }

    if (clean === '/' || clean === '/index.html') {
      const lang = detectLanguage(request);
      return new Response(null, {
        status: 302,
        headers: {
          Location: `${url.origin}/${lang}${url.search}`,
          'Cache-Control': 'private, no-store',
          Vary: 'Cookie, CF-IPCountry, Accept-Language'
        }
      });
    }

    if (clean === '/en') {
      return new Response(null, {
        status: 302,
        headers: {
          Location: `${url.origin}/eng${url.search}`,
          'Cache-Control': 'private, no-store'
        }
      });
    }

    // Fetch SPA shell from static assets
    const indexReq = new Request(`${url.origin}/index.html`, { method: 'GET' });
    const baseResp = await env.ASSETS.fetch(indexReq);

    if (clean === '/pl') {
      return rewriteHtml(baseResp, { lang: 'pl', is404: false, origin: url.origin });
    }
    if (clean === '/eng') {
      return rewriteHtml(baseResp, { lang: 'eng', is404: false, origin: url.origin });
    }

    // Unknown route -> real HTTP 404 with localized shell
    const lang = clean.startsWith('/pl/')
      ? 'pl'
      : clean.startsWith('/eng/') || clean.startsWith('/en/')
        ? 'eng'
        : detectLanguage(request);
    return rewriteHtml(baseResp, { lang, is404: true, origin: url.origin });
  }
};
