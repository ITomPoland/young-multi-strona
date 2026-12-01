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

1. Netlify → projekt young-multi-strona → **Project configuration** → **Build & deploy** →
   **Stop builds** (albo Unlink repository), żeby kolejne pushe nie budowały już tam strony.
2. **Deploys** → przeciągnij folder `deploy/netlify-redirect/` na pole ręcznego deployu
   („drag and drop your project folder”).
3. Sprawdź: `https://young-multi-strona.netlify.app/` ma przekierować na nowy adres.
   Np. w PowerShell: `curl.exe -I https://young-multi-strona.netlify.app/`
   (powinno być `301` i `location: https://youngmulti.itomdev.com/`).

Taki deploy to dwa małe pliki i same odpowiedzi 301, więc prawie nie zużywa limitu Netlify.
Zostaw go na stałe, a co najmniej na rok: dzięki 301 Google przenosi pozycje starego adresu na
nowy.

Uwaga: jeśli Netlify wstrzymał już projekt za przekroczenie limitu, przekierowanie też nie
zadziała, dopóki limit się nie odnowi. Warto zrobić przeprowadzkę wcześniej niż później.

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
