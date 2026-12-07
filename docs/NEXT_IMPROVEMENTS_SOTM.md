# NEXT POPRAWKI & ROADMAPA WIZUALNA SOTM — `youngmulti.itomdev.com`

**Stan po Sprintach 1–4:** `46 / 49` punktów z audytów naprawione + poprawione w tej turze:
- Spójny, kumulacyjny odstęp wierszy beczki tracklisty (`AlbumScene.jsx` — wieloliniowe tytuły w `TOXIC` jak *„Ballada o samotności (vlone)”* nie rozpychają już odstępów reszty utworów).
- Jednolita, spójna warstwa kropek w S6 „O mnie” (`particleSim.js` — usunięty podział na 2 populacje sztywności i przeciwbieżny wir `±`, który rozrywał chmurę na podwójną warstwę przy ruchu kursorem).

---

## CZĘŚĆ 1: 3 POZOSTAŁE POZYCJE Z AUDYTU (NASTĘPNA RUNDA POPRAWKOWA)

- [x] **`NEXT-01` (`FIX-21`) — Brakujący plik audio dla utworu #19 `Hollywood (feat. Young Jacob, Raff J.R)` w `NOWA FALA`** *(Zrealizowane: pobrano oficjalny 30s preview Deezera → `art/audio/raw/nowa-fala/18.mp3` + wygenerowano `18.webm`/`18.m4a` i zaktualizowano `manifest.json`)*
  - **Powód:** Wydanie Apple Music/iTunes (`1316959644`) ma tylko 19 utworów (bez `Hollywood`), więc `prepare-tracks.mjs` nie miał źródła.
  - **Jak domknąć:** Wrzucić lokalny plik audio do `art/audio/raw/nowa-fala/18.wav` (lub `.mp3`) i uruchomić `node scripts/audio/prepare-tracks.mjs` → automatycznie wygeneruje `public/audio/tracks/nowa-fala/18.webm` + `18.m4a` i dopisze wpis `"18"` do `public/audio/tracks/manifest.json`.

- [ ] **`NEXT-02` (`FIX-08`) — Ostrzeżenie w konsoli o deprecjacji `THREE.Clock`**
  - **Powód:** Wewnętrzny `Clock` używany przez `@react-three/fiber` v9 na Three.js `0.187`.
  - **Jak domknąć:** Po wyjściu wersji `@react-three/fiber` migrującej do `THREE.Timer` podbić zależność i zweryfikować 0 ostrzeżeń w konsoli.

- [x] **`NEXT-03` (`FIX-40`) — Precyzja rzutowania szkła CRT z uwzględnieniem wybrzuszenia `BULGE = 0.018 m`** *(Zrealizowane w Rundzie 2 jako `R2-17`: analityczne przecięcie promienia z wypukłym szkłem `z(u,v) = GLASS_Z + uBulge*(1-nx^2)*(1-ny^2)` w `TvRoom.jsx` i `NotFound.jsx`)*
  - **Plik:** `src/story/tv/TvRoom.jsx:658-663`
  - **Jak domknąć:** Zastąpić płaską projekcję 4 narożników szkła raycastingiem bezpośrednio przeciwko wypukłej geometrii `geos.glass` (eliminuje teoretyczne ~1.3–2.4% przesunięcie w samym środku kineskopu).

---

## CZĘŚĆ 2: ULEPSZENIA WIZUALNE I INTERAKTYWNE (WDROŻONE ✅)

### 1. [x] Żywy pędzel z prawdziwą fizyką i pędem (styl Lando Norris / fluid ribbon) w Hero i przez CAŁĄ stronę
- **Hero (S1):**
  - Przerobiono ślad `trailA/trailB` (`Compositor.jsx` + `TRAIL_FRAG` w `heroShaders.js`) na **pędzel z adaptacyjną bezwładnością, pół-Lagrange’owską adwekcją, wirowością (vorticity curl) i zmienną grubością wstęgi zależną od prędkości** (tapered fluid ribbon).
  - Wspólny stan `state.current.brush` + `state.current.trailTex` udostępniony dla wszystkich scen.
- **Globalny pędzel ze spersonalizowaną rolą w KAŻDEJ sekcji:**
  - **S1 Hero:** Zmywa dither / wywołuje czysty obraz + płynna wstęga z adwekcją i wirowością.
  - **S3 Nowa Piosenka (Singiel):** Pędzel wywołuje okładkę na kafelku głównym ORAZ **fizycznie trąca i wprawia w rotację pobliskie latające odłamki kafelków (`TileWall.jsx`)** w promieniu wiązki kursora.
  - **S5 Dyskografia (Wieża Albumów):** Pędzel dodaje magnetyczny tilt + przesuwający się błysk krawędzi na aktywnej okładce 3D oraz subtelne ugięcie wstęg 3D (`Tower.jsx`).
  - **S6 O mnie (Klinika):** Wspólny wektor pędzla zasila bezpośrednio 3D wiązkę kursora w chmurze cząsteczek (`Studio.jsx`).
  - **S7 Merch (3D DVD Box):** Krystaliczna lupa optyczna z własną bezwładnością masy i subtelnym przesunięciem pryzmatycznym RGB od prędkości ruchu (`Compositor.jsx` + `heroShaders.js`).
  - **S8 CRT TV (Kontakt):** Lokalny magnes na szkle kineskopu (subtelne przyciąganie linii skanowania, minimalne rozjechanie RGB i poświata degauss pod kursorem w `TvRoom.jsx`).

### 2. [x] Interaktywna deformacja tła wewnątrz otwartego Albumu (`AlbumScene`)
- Otwarte tło 3D w `Tower.jsx` (`PANEL_FRAG`) próbkuję na żywo globalny bufor `tTrail` (płynna deformacja UV + dyspersja chromatyczna od ruchu kursora), reaguje falą na prędkość kręcenia beczką tracklisty (`uBarrelVel` z `AlbumScene.jsx`) oraz pulsuje subtelnie głębią i kolorem okładki z `uAudio` (`getSoundLevel()`), wraz z poświatą aktywnego wiersza w CSS (`--audio-lvl`).

---

## CZĘŚĆ 3: „SOTM CRAFT & SIGNATURE MOMENTS” (WDROŻONE ✅)

1. [x] **Audio-Reaktywna Fizyka i Dither (`getSoundLevel()` → `state.current.audioLvl` w shaderach):**
   - Wygładzony globalny poziom `uAudio` podpięty do szczelin pęknięć ściany S2 (`Room.jsx`, `TileWall.jsx`), tła i aktywnego wiersza w `AlbumScene` (`Tower.jsx`, `StorySection.css`), subtelnego oddechu gęstości/prądu kropek w S6 Klinice (`Studio.jsx`, `particleSim.js`) oraz poświaty lampy CRT w S8 (`TvRoom.jsx`).
2. [x] **CRT Teletekst Easter-Egg (`P100` / `P200 ARCHIWUM` / `P300 CREDITS & TECH`):**
   - Klikalne skróty `[200]` / `[300]` na stronie `P100`, pasek Fastext oraz klawisze `1` / `2` / `3` w S8 z animacją szukania strony i zapowiedzią `aria-live` (`teletext.js`, `TvRoom.jsx`, `EchoOverlay.jsx`).
3. [x] **Fizyczny „Degauss” kineskopu przy wejściu w S8, zmianie języka `PL ↔ ENG` oraz zmianie podstrony Teletekstu:**
   - 440 ms fala rozmagnesowania RGB + tłumione drgnięcie cewki w `TvRoom.jsx` z syntetyzowanym dźwiękiem przekaźnika i cewki 50/100 Hz (`synth.js` → `degauss()`).
4. [x] **Odcisk prędkości scrolla na typografii (Kinetic Type Slant):**
   - Sprężyste pochylenie `skewX` listy albumów w S5 (`AlbumsOverlay.jsx`) oraz wierszy beczki tracklisty (`AlbumScene.jsx`) proporcjonalne do prędkości przewijania (wyłączane przy `prefers-reduced-motion`).
5. [x] **Mikro-interakcja „Kliknij i przytrzymaj” na Hero (`Hold to Charge`):**
   - Przytrzymanie przycisku myszy/dotyku na Hero buduje świetlisty pierścień napięcia w pędzlu (`Compositor.jsx` + `TRAIL_FRAG` + `COMPOSITE_FRAG`) i przedwcześnie podświetla szczeliny pęknięć ściany (`Room.jsx` + `TileWall.jsx`).

---

*Po wdrożeniu wybranych pozycji z tej listy: ponowny deploy i świeża potrójna runda audytu (Antigravity + Codex + Claude) + obowiązkowy ręczny test na iPhonie (Safari) i MacBooku (trackpad + słuchawki).*
