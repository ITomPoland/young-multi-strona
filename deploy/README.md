# Przeprowadzka: Netlify → Cloudflare Workers, nowy adres youngmulti.itomdev.com

Kolejność ma znaczenie. Nowy adres musi działać, zanim stary zacznie na niego przekierowywać,
a znaczniki SEO (canonical, og:url, sitemap) mogą wskazywać na nową domenę dopiero wtedy, gdy
ona żyje.

## 1. Cloudflare Workers (nowy hosting): zrobione 1.12.2026

Projekt `young-multi-strona` w Workers & Pages, podpięty do repo `ITomPoland/young-multi-strona`
(gałąź `main`). Każdy push na `main` buduje i wdraża stronę sam.

- Build command: `npm run build`, deploy command: `npx wrangler deploy`
- Konfiguracja w `wrangler.jsonc`: pliki statyczne z `dist/`, nieznane ścieżki dostają
  `index.html` (aplikacja pokazuje własne 404 z `noindex`)
- Node: `.node-version` (22)
- Domena: Settings / Domains → `youngmulti.itomdev.com` (Production). Rekord DNS dodał się sam,
  bo itomdev.com jest w Cloudflare.
- `public/_headers` (reguły cache) działa w Workers tak samo jak w Netlify.

## 2. Wypchnij commit z nowymi adresami

Commit, który zmienia canonical, og:url, twitter:url, sitemap.xml i robots.txt na
`https://youngmulti.itomdev.com`, wypchnięty po uruchomieniu domeny (1.12.2026).

## 3. Stary adres na Netlify → stałe przekierowanie 301

Przekierowanie jest w repo: `netlify.toml` (czyta go tylko Netlify) wysyła każdą ścieżkę
z `young-multi-strona.netlify.app` na tę samą ścieżkę pod `https://youngmulti.itomdev.com` (301).

Netlify ma „Auto Publishing Locked”: nowa wersja się buduje, ale trzeba ją opublikować ręcznie.
W Netlify → Deploys kliknij najnowszy deploy (ten z `netlify.toml`) i opublikuj go.
Potem można zatrzymać buildy, żeby kolejne pushe nie zużywały limitu.

Sprawdzenie (PowerShell): `curl.exe -I https://young-multi-strona.netlify.app/`
powinno dać `301` i `location: https://youngmulti.itomdev.com/`.

Jeśli Netlify wstrzymał projekt za przekroczony limit, przekierowanie zacznie działać,
gdy limit się odnowi (odpowiedzi 301 są malutkie, więc dalej już go nie przekroczą).
Folder `deploy/netlify-redirect/` to zapasowa wersja do ręcznego wgrania (drag and drop).

## 4. Google Search Console

1. search.google.com/search-console → **Dodaj usługę** → `youngmulti.itomdev.com`.
   Najprościej jako „Domena” z weryfikacją rekordem TXT w DNS itomdev.com; obejmie też
   samą itomdev.com.
2. **Mapy witryn** → wyślij `https://youngmulti.itomdev.com/sitemap.xml`.
3. Jeśli stary adres (`https://young-multi-strona.netlify.app/`) też masz zweryfikowany:
   w jego ustawieniach użyj **Zmiana adresu**. Jeśli Google na to nie pozwoli (bywa tak przy
   subdomenach cudzych serwisów), same przekierowania 301 wystarczą, potrwa to tylko trochę
   dłużej.
4. Przez 2–4 tygodnie pozycje mogą się wahać, to normalne przy zmianie domeny.
