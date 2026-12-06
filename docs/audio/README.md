# Dźwięk na stronie

## Jak to działa

- **Bramka w preloaderze** („Z dźwiękiem / Bez dźwięku”): wybór zapisuje się w przeglądarce. Przy „Z dźwiękiem” gra `gate-insert` (kaseta wchodzi do magnetowidu). To jedyny plik audio ładowany przed startem (~8 KB).
- **Silnik** (`src/audio/engine.js`) ładuje się dopiero ~1,5 s po PLAY, w wolnej chwili przeglądarki, i tylko jeśli dźwięk jest włączony. Pliki dociąga po kolei: najpierw dźwięki UI, potem bieżący rozdział, następny i poprzedni.
- **Przełącznik DŹWIĘK** w nagłówku (między SHOP a menu) albo klawisz **M**. Miernik obok pokazuje, co faktycznie słychać.
- **Mapa wszystkich dźwięków** (gdzie grają, jak reagują na scroll): `src/audio/soundMap.js`, jedna tabela.

### Jak dźwięk idzie za scrollem

- **Prędkość**: wolne przewijanie = ciszej, bliżej, ciemniej. Szybkie = słychać przewijaną taśmę, jaśniej, ostre dźwięki się skracają i nie nakładają.
- **Przejścia** (pył, pęknięcia, laser, cząsteczki, okładka DVD, odjazd od telewizora, wlot w ekran) grają *pod scroll*: zatrzymasz się w połowie, to dźwięk zawiesza się jak pauza na taśmie (cichy, przytłumiony, lekko faluje). Kiedy strona sama dokończy ruch albo przewiniesz dalej, gra od tego samego miejsca. Do tyłu gra od tyłu.
- **Ambienty** (pokój, wieża, klinika, pokój z telewizorem) przenikają się płynnie, w obie strony tak samo.
- **Skoki** (logo, menu, przewijanie taśmy) nie odpalają po drodze każdego efektu: od razu przenikają do ambientu miejsca docelowego. Przy przewijaniu taśmy słychać szum przewijania i STOP.
- Karta w tle = dźwięk stoi. Wraca tylko, jeśli był włączony.

## Podmiana i dodawanie plików

1. Wrzuć pliki do `art/audio/` (folder jest poza gitem) z nazwą z listy w `docs/audio/ELEVENLABS.md` i literą wariantu, np. `wall-burst-a.wav`, `wall-burst-b.wav`. Może być WAV, MP3, FLAC, OGG, M4A.
2. Fragmenty utworów: `art/audio/tracks/<nazwa>.wav`, a jeśli fragment ma zaczynać się w środku utworu: `art/audio/tracks/nowa-fala@62.wav` (od 62. sekundy). Nazwy: `za-kazdym-razem`, `nowa-fala`, `trapstar`, `trap-after-death`, `toxic`, `lost-media-teaser`.
3. Uruchom w folderze projektu (potrzebny jest ffmpeg):

   ```powershell
   node scripts/audio/encode.mjs
   ```

   Skrypt przycina ciszę, wyrównuje głośność, robi z pętli pętle bez szwu i zapisuje lekkie pliki (WebM/Opus + M4A dla Safari) oraz `public/audio/manifest.json`. Przekodowuje tylko to, co się zmieniło (`--force` przekoduje wszystko, `--only=wall-burst,tower` tylko wybrane).
4. Zacommituj `public/audio/`.

Dźwięk bez pliku źródłowego dostaje zastępczy szum (oznaczony w manifeście jako `placeholder`). Obecnie dotyczy to tylko `crt-pull` (odjazd kamery od telewizora w S8).
