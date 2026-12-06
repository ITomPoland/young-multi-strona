# MASTER RAPORT POPRAWEK — RUNDA 2 (ANTIGRAVITY + CODEX) — `youngmulti.itomdev.com`

**Data zestawienia:** 6 grudnia 2026  
**Audytowane źródła (Runda 2, po Sprintach 1–4):**
1. **Audyt 2A — Antigravity / Teamwork** (`7.49 / 10` · `DEV 7.50`) — pełne Fazy 0–5 live na `https://youngmulti.itomdev.com` (RTX 2070 SUPER, 4 viewporty, touch, WebAudio/`<audio>`, FPS/rAF) + analiza kodu źródłowego.
2. **Audyt 2B — Codex** (`7.37 / 10` · `DEV 6.72`) — niezależny audyt live Chromium (produkcja `/pl` i `/eng`) + lokalne repo `ba5549a`.
3. **Niedomknięte pozycje z Rundy 1** ([docs/NEXT_IMPROVEMENTS_SOTM.md](docs/NEXT_IMPROVEMENTS_SOTM.md)) — scalone i zweryfikowane w aktualnym kodzie.

**Cel tego pliku:** Jedna, kompletna, zweryfikowana w kodzie (`plik:linia`) lista **wszystkich** poprawek w projekcie — z wyraźnym rozdzieleniem na:
- **Część 1 (`R2-01` – `R2-26`):** poprawki **w 100% wykonalne autonomicznie w kodzie** (możesz zlecać całymi Epikami, Sprintami lub po ID).
- **Część 2 (`EXT-01` – `EXT-05`):** pozycje wymagające zewnętrznego pliku, decyzji kreatywnej lub testu na fizycznym sprzęcie.

---

## CZĘŚĆ 0: SYNTEZA OBU AUDYTÓW RUNDY 2 (REALNA OCENA STANU OBECNEGO)

| Kategoria (waga) | Antigravity (2A) | Codex (2B) | Średnia konsensusowa | Główny hamulec punktowy |
|---|---:|---:|---:|---|
| **Design (40%)** | `7.60` | `7.79` | **`7.70`** | Kolizja wstęgi 3D w Wieży, kontrast headera (`SHOP`/`SOUND`) na Hero/Wieży, ucięty tytuł albumu `#px-n`, drobny CRT w landscape |
| **Usability (30%)** | `7.00` | `6.38` | **`6.69`** | `Tab` w `AlbumScene` przewija stronę pod modalem i trafia w ukryte utwory; klik `Tracklist` w ruchu; `top-wrap` na `deltaY=-120`; stany audio po mute |
| **Creativity (20%)** | `8.00` | `8.13` | **`8.07`** | Bardzo mocny fundament (SOTD/SOTM level); drobne rysy na długim `TapeSeek` i powtarzalności mechaniki Wieży |
| **Content (10%)** | `7.50` | `7.11` | **`7.31`** | Brak utworu #19 `Hollywood`, niespójność `5/7` vs `01–20` w `Lost Media`, polski JSON-LD i tył okładki DVD na `/eng` |
| **WYNIK OGÓLNY** | **`7.49`** | **`7.37`** | **`7.43 / 10`** | **Styk SOTD (`7.20–7.49`)** — o ~0.07–0.15 pkt od strefy pewnego SOTD |
| **DEV Jury** | **`7.50`** | **`6.72`** | **`7.11 / 10`** | Eager load `9.1–9.2 MB` (`multi-head-dots.bin` 3.12 MB na starcie), bugi fokusu/scrollLocka, maszyna stanów audio |

**Kluczowy wniosek:** Oba niezależne audyty zgodnie potwierdzają, że **kreatywność i art direction już dowożą poziom SOTD (`~8.1` / `~7.7`)**, a o braku pewnego SOTD + DEV Award decyduje **5 konkretnych grup błędów inżynieryjno-UX** (dyskografia/fokus, `top-wrap` scrolla, maszyna stanów audio, cold load `9.1 MB`, czytelność UI/mobile/i18n). Po domknięciu poniższego backlogu realny cel to **`8.05 – 8.25` (pewny SOTD + DEV Award + walka o nominację SOTM)**.

---

## CZĘŚĆ 1: POPRAWKI WYKONALNE W KODZIE (`R2-01` – `R2-26`)

*Legenda źródeł: `[OBA]` = potwierdzone w obu audytach · `[AGY]` = Antigravity · `[CDX]` = Codex · `[R1]` = przeniesione z Rundy 1.*

---

### EPIK A: Dyskografia (`AlbumScene` + `AlbumsOverlay`) — NAJWYŻSZY PRIORYTET (P0)

- [x] **`R2-01` [P0] [OBA] `Tab` w otwartej trackliście (`AlbumScene`) przewija stronę pod modalem i fokusuje niewidoczne utwory (`opacity: 0`)**
  - **Gdzie:** `src/story/overlays/AlbumScene.jsx:228-231, 279-291`, `src/lib/scrollLock.js:26`
  - **Przyczyna (potwierdzona w kodzie):**
    1. `AlbumScene.jsx:289` wywołuje `focusables[next].focus()` **bez `{ preventScroll: true }`**, przez co na niskich ekranach (`844×390`) przeglądarka przewija dokument pod modalem o ~110 px mimo aktywnego `scrollLock`.
    2. `AlbumScene.jsx:280-282` filtruje jedynie `node.offsetParent !== null`, co przepuszcza przyciski utworów beczki z `opacity < 0.14` i `pointerEvents: 'none'` (ukryte wiersze przyjmują fokus bez obrócenia beczki).
    3. Reszta strony (`main` / header / pozostałe overlaye) nie ma ustawionego `inert` na czas otwartego dialogu albumu.
  - **Plan naprawy:**
    1. Zmienić `focusables[next].focus()` na `focusables[next].focus({ preventScroll: true })`.
    2. W pętli beczki ustawiać `tabIndex` (albo filtrować `focusables` tak, by `Tab` krążył między kontrolkami dialogu: `CLOSE`, aktywnym/widocznymi utworami lub główną listą z obsługą strzałek, oraz `Listen on Spotify ↗`), a przy fokusie na wiersz beczki obracać `target.current` na ten wiersz (zamiast fokusować `opacity: 0`).
    3. Ustawiać `inert` na sąsiednich sekcjach / tła pod otwartym `AlbumScene` (z zachowaniem dostępu do `WaveMenu`, jeśli jest nad nim).
  - **Odbiór:** Na `1440×900` i `844×390` wielokrotne `Tab` / `Shift+Tab` w `AlbumScene` utrzymuje `scrollY` w 100% nieruchome (`Δ = 0 px`) i nigdy nie fokusuje elementu o `opacity < 0.14`.
  - **Wpływ:** `+0.45 Usability · +0.35 DEV`.

- [x] **`R2-02` [P0] [CDX] Kliknięcie `Tracklist` / okładki w ruchu kamery potrafi otworzyć inny album albo natychmiast zamknąć dialog**
  - **Gdzie:** `src/story/overlays/AlbumsOverlay.jsx:256-267, 281-310, 322, 371-378`
  - **Przyczyna (potwierdzona w kodzie):**
    1. `openAlbum(e)` nie przyjmuje jawnego indeksu klikniętego albumu — czyta zmienny stan `const i = focus;` (`AlbumsOverlay.jsx:298`), który w trakcie dojazdu kamery potrafi przeskoczyć na sąsiedni album tuż przed kliknięciem.
    2. Podczas dojazdu (`glideTo(storyVhToScroll(at))` na linii `308`), jeśli Lenis ma jeszcze resztkowy pęd albo użytkownik kliknął w trakcie animacji `TapeSeek`, `useMotionValueEvent(storyVh, 'change')` (`AlbumsOverlay.jsx:259`) porównuje `Math.abs(v - openVh.current) > openSlack.current` i natychmiast zamyka świeżo otwarty modal!
    3. Przy zamknięciu w trakcie tego wyścigu `close({ restoreFocus: false })` zrzuca fokus na `<body>`.
  - **Plan naprawy:**
    1. Przekazywać jawny `targetIdx` bezpośrednio z klikniętego przycisku (`openAlbum(near, e)` / `openAlbum(i, e)`) i zapamiętywać go w `openRef`, zamiast polegać na aktualnym `focus`.
    2. Dodać flagę `settlingUntil` (np. na czas `glideTo` ok. `950 ms`) lub ignorować auto-close z `storyVh` podczas własnego `glideTo` wywołanego przez `openAlbum` — auto-close powinno reagować wyłącznie na celowy zewnętrzny skok (`TapeSeek` / `WaveMenu`, co już obsługuje `subscribeCloseAlbum`).
    3. Zapisać w `openerRef` konkretny przycisk (`.story-albums-open` albo wiersz albumu) i zawsze przywracać na niego fokus z `{ preventScroll: true }` przy zamknięciu przez `Esc` / `✕`.
  - **Odbiór:** Kliknięcie `Tracklist` dla `Nowa Fala` w trakcie dojazdu kamery zawsze otwiera `Nowa Fala`, utrzymuje dialog otwarty i po `Esc` zwraca fokus na właściwy przycisk.
  - **Wpływ:** `+0.35 Usability · +0.30 DEV`.

- [x] **`R2-03` [P1] [AGY] Przycinanie dolnych krawędzi dwuwierszowych tytułów albumów (`NOWA FALA`, `TRAP AFTER DEATH`) przez filtr SVG `#px-n`**
  - **Gdzie:** `src/story/overlays/TextMask.jsx:36-42`, `src/story/StorySection.css:865-867`
  - **Przyczyna (potwierdzona w kodzie):** `<filter id="px-n" x="0" y="0" width="100%" height="100%">` obcina piksele rozszerzone przez `feMorphology operator="dilate"` na krawędzi boxa, a ciasny `line-height: 0.94` w `.album-scene-title` dodatkowo ucina dół drugiej linii na `390×844` i `844×390`.
  - **Plan naprawy:** Rozszerzyć region filtra SVG w `TextMask.jsx:36` do `x="-10%" y="-15%" width="120%" height="130%"` oraz podnieść `line-height` `.album-scene-title` do `1.04` (z lekkim `padding-bottom: 0.08em`).
  - **Odbiór:** Pełne, nieprzycięte litery `NOWA FALA` i `TRAP AFTER DEATH` w animacji wejścia i stanie spoczynku na `1440×900`, `390×844` i `844×390`.
  - **Wpływ:** `+0.25 Design · +0.10 DEV`.

- [x] **`R2-04` [P1] [OBA] Czytelność beczki tracklisty na niskich ekranach (`844×390`) i kontrast wygaszonych wierszy**
  - **Gdzie:** `src/story/overlays/AlbumScene.jsx:176-190, 221-229`, `src/story/StorySection.css`
  - **Przyczyna:** W trybie `compact` (`h <= 520`, np. `844×390`) promień i krzywa `band`/`bottomFade` agresywnie wygaszają wiersze od pozycji #3 w dół, przez co na ekranie wyraźnie widać tylko pierwsze dwa utwory.
  - **Plan naprawy:** Dla `h <= 520` zmniejszyć odstęp/wysokość wiersza beczki (kompaktowy font-size), złagodzić spadek `band` (np. `0.44` zamiast `0.34`, podłoga kontrastu wygaszonych wierszy `0.32` zamiast `0.2`) tak, by w kadrze `844×390` było wyraźnie czytelne 4–5 pozycji naraz.
  - **Odbiór:** Na `844×390` otwarcie `Nowa Fala` pokazuje min. 4 czytelne pozycje z wyraźną hierarchią aktywnego wiersza i bez zasłaniania przez header/dół ekranu.
  - **Wpływ:** `+0.20 Design · +0.20 Usability`.

---

### EPIK B: Silnik Audio i Maszyna Stanów Dźwięku (P0 / P1 / P2)

- [x] **`R2-05` [P0] [AGY] Trwałe zablokowanie filtra `fx` (`850 Hz` z `WaveMenu` / `520 Hz + frozen` z `TapeSeek`) po wyciszeniu (`M`) i zamknięciu nakładki**
  - **Gdzie:** `src/audio/sound.js:78-91`, `src/audio/engine.js:703-753, 923-976`
  - **Przyczyna (potwierdzona w kodzie):** `sound.js:90` (`if (engine && isSoundOn()) engine.cue(type, data);`) odrzuca sygnały `menu` (`open: false`) oraz `seek-end`, gdy dźwięk jest wyciszony. Efekt: jeśli użytkownik otworzy `WaveMenu` → wciśnie `M` → zamknie menu → wciśnie `M`, filtr `fx` zostaje **na stałe na `850 Hz`**, a dla `TapeSeek` zostaje na `520 Hz` z `scrollDriver.frozen = true`!
  - **Plan naprawy:**
    1. W `sound.js` rozszerzyć `uiState` o `menuOpen: false` i `seeking: false` (tak jak zrobiono już dla `albumOpen`) i zawsze synchronizować stany `menu` / `seek-start` / `seek-end` z silnikiem także gdy `!isSoundOn()` (bez odtwarzania SFX `deep-whoosh`, wyłącznie aktualizacja stanu filtra `fxEvents` i `driver.freeze`).
    2. W `engine.js` podczas `setOn(true)` zawsze przeliczać docelowe `fxEvents` i stan `driver.freeze` na podstawie bieżącego `uiState`.
  - **Odbiór:** Sekwencja: otwórz `WaveMenu` → `M` → `Esc` → `M` przywraca filtr `fx` do pełnego pasma (`~14500–20000 Hz`, nigdy `850 Hz`); to samo dla `TapeSeek` (`frozen === false`).
  - **Wpływ:** `+0.25 Usability · +0.25 DEV`.

- [x] **`R2-06` [P0] [AGY] Przeciek skrótu klawiszowego `M` na ekranie preloadera `#boot` (uruchamia audio przed wyborem na bramce)**
  - **Gdzie:** `src/components/SoundToggle/SoundToggle.jsx:42-52`
  - **Przyczyna (potwierdzona w kodzie):** Globalny listener `keydown` w `SoundToggle.jsx:50` reaguje na klawisz `M`, nawet gdy zasłona `#boot` jest jeszcze aktywna (`document.getElementById('boot')` obecny / `#root` ma `inert=true`), co inicjuje `AudioContext` i pobiera 13 zasobów `/audio/*` przed decyzją użytkownika.
  - **Plan naprawy:** Na początku `onKey` w `SoundToggle.jsx:44` dodać strażnika: `if (document.getElementById('boot') || document.getElementById('root')?.inert) return;`.
  - **Odbiór:** Wciśnięcie `M` podczas ekranu `#boot` nie tworzy `AudioContext`, nie wysyła żądań `/audio/*` i nie zmienia stanu przycisku.
  - **Wpływ:** `+0.15 Usability · +0.15 DEV`.

- [x] **`R2-07` [P1] [OBA] Poprawki `visibilitychange` oraz niezawodności odblokowania `<audio>` na iOS Safari**
  - **Gdzie:** `src/audio/engine.js:646, 787-827, 882-930`
  - **Przyczyna (potwierdzona w kodzie):**
    1. W `engine.js:813` handler `visibilitychange` przy powrocie do karty wywołuje `.play()` dla **wszystkich** bedów z `b.silentFor < 10`, nawet tych o docelowym `targetGain === 0`, przez co może niepotrzebnie budzić wyciszone transporty `<audio>`.
    2. W `engine.js:791` `resumeOnGesture()` wznawia wyłącznie `E.ctx.resume()`, nie ponawiając `.play()` na aktywnych elementach `<audio>` (`E.music`, `E.track`, aktywnych `E.beds`), które na iOS Safari mogły zostać odrzucone po asynchronicznym `await manifest.json` lub `340 ms` `setTimeout`.
  - **Plan naprawy:**
    1. W `visibilitychange` (`engine.js:813`) wznawiać wyłącznie bedy z realnym niezerowym celem głośności (np. `b.target > 0.002`) i pauzować pozostałe.
    2. W `resumeOnGesture()` wznawiać zarówno `E.ctx.resume()`, jak i aktywne transporty (`E.track`, `E.music`, aktywne `E.beds`), a także rozważyć reużywanie odblokowanej puli `<audio>` dla odsłuchu w beczce (eliminuje ryzyko blokady autoplay po `setTimeout(340)` na iOS).
  - **Odbiór:** Powrót z ukrytej karty wznawia wyłącznie aktualnie słyszalny bed/utwór (zero zbędnych aktywnych transportów), a przerwane przez iOS `<audio>` startuje na kolejnym dotknięciu.
  - **Wpływ:** `+0.20 Usability · +0.20 DEV`.

- [x] **`R2-08` [P2] [AGY] Skok głośności `+1.7..3.9 dB` na szwie `ECHO.seam` (`1552vh`), `panel-lock-4` w pokoju `clinic`, `350 ms` opóźnienia przy zamknięciu `AlbumScene` i pierwszy klik `SoundToggle`**
  - **Gdzie:** `src/audio/scrollDriver.js:104-130`, `src/audio/soundMap.js:123`, `src/story/overlays/AlbumScene.jsx:130, 324`, `src/audio/engine.js:728, 903`
  - **Przyczyna:**
    1. Przy `1552vh` `bed-merch` skokowo zmienia `refDist` z `12.0` na `1.6` przy gwałtownej zmianie odległości kamery — powoduje słyszalny skok głośności.
    2. `panel-lock-4` (`atBack: 820vh`) odpala cofanie z koordynatów `tower` już w pokoju `clinic` (`814vh`) — wystarczy przesunąć `atBack` na `808–810vh`.
    3. `AlbumScene` zamyka dźwięk dopiero przy unmount po 350 ms animacji wyjścia (zamiast od razu na starcie zamykania `close()`).
    4. Po wejściu `Without sound` pierwszy ręczny klik `SoundToggle` nie ma jeszcze pobranego `ui-click`, więc pierwszy klik jest cichy.
  - **Plan naprawy:** Wygładzić przejście `refDist`/gain na `1552vh`, skorygować `atBack` `panel-lock-4` do `808vh`, wysyłać `soundCue('album', { open: false })` od razu przy wywołaniu `close()` oraz odgrywać klik `toggle` po załadowaniu bufora (lub z syntezatora `synth.js`).
  - **Odbiór:** Płynne przejście głośności `Merch → CRT`, natychmiastowe wyciszenie odsłuchu przy zamknięciu albumu, słyszalny pierwszy klik `SoundToggle`.
  - **Wpływ:** `+0.10 Usability · +0.15 DEV`.

- [x] **`R2-09` [P2] [OBA] Domknięcie pustych hooków audio + subtelne audio na stronie 404**
  - **Gdzie:** `src/audio/synth.js:170`, `src/audio/engine.js:748`, `src/audio/spatialBridge.js:118`, `src/components/NotFound/NotFound.jsx`
  - **Przyczyna:** `synth.hover`, `cue('seek-rate')` i `updateParticleAudio` są zadeklarowane/wywoływane w kodzie, ale puste; strona 404 z CRT nie generuje żadnego dźwięku przełączenia ani subtelnego tła po interakcji.
  - **Plan naprawy:** Albo podpiąć delikatne, nieinwazyjne syntezy (subtelny świst taśmy `seek-rate`, mikro-szum/klik CRT na 404 po kliknięciu, delikatna modulacja dla chmury cząsteczek), albo usunąć martwe wywołania, by kod był czysty.
  - **Odbiór:** Brak martwych no-opów w silniku audio; klik na CRT 404 daje spójny feedback dźwiękowy (gdy dźwięk włączony).
  - **Wpływ:** `+0.15 Creativity · +0.10 DEV`.

---

### EPIK C: Scroll, Nieskończona Pętla (`top-wrap`) i Szybkość Skoków (`TapeSeek`) (P0 / P1)

- [x] **`R2-10` [P0] [AGY] Zbyt niski próg `top-wrap` na `0 px` (`deltaY = -120` = 1 ząbek kółka teleportuje na `1900vh` Kontakt CRT)**
  - **Gdzie:** `src/story/overlays/EchoOverlay.jsx:119-165`
  - **Przyczyna (potwierdzona w kodzie):** Próg `wheelAccum >= 110` (`EchoOverlay.jsx:133`) i okno `settledAtTop < 350` (`EchoOverlay.jsx:128`) są za niskie: na desktopie **jeden pojedynczy ząbek kółka myszy (`deltaY = -120`)** natychmiast przekracza `110 px` i przerzuca użytkownika z Hero (`0 px`) na sam koniec strony (`17100 px`, `1900vh`). To samo zachodzi przy szybkim powrocie flickiem od dołu strony do `0 px`.
  - **Plan naprawy:**
    1. Podnieść próg `wheelAccum` ze `110 px` na **`>= 420 px`** (wymaga ok. 3–4 celowych ząbków kółka / wyraźnego zamachu w górę, z resetem po `450 ms` pauzy).
    2. Podnieść `settledAtTop` z `350 ms` na **`750 ms`** i dodatkowo resetować `settledAtTop` dopóki docierają kolejne zdarzenia `wheel` w tej samej serii (ciągły flick powrotny z innych sekcji zatrzymuje się czysto na `0 px` i wymaga **nowego, osobnego gestu** w górę, żeby zawinąć do CRT).
  - **Odbiór:** Pojedynczy ząbek `wheel(-120)` na `0 px` oraz agresywny flick `100% → 0%` zatrzymują się na Hero (`0 px`); dopiero celowe przewinięcie `>= 420 px` w górę po pauzie płynnie zawija na `1900vh`.
  - **Wpływ:** `+0.40 Usability · +0.15 DEV`.

- [x] **`R2-11` [P1] [CDX] Długi stan przejściowy przy skokach z `WaveMenu` / `TapeIndex` oraz kolejkowanie szybkich klików (`TapeSeek`)**
  - **Gdzie:** `src/lib/tapeSeek.js:30-59`, `src/components/TapeSeek/TapeSeek.jsx:15-20, 75-115`
  - **Przyczyna (potwierdzona w kodzie):**
    1. Gdy użytkownik szybko kliknie kilka rozdziałów (np. `Kontakt → Singiel → Merch`), `tapeSeek.js:31-35` zapisuje `pending`, ale czeka aż pełny cykl poprzedniego `TapeSeek` (`IN 0.34s + HOLD 0.5–1.4s + OUT 0.5s` = nawet `2.24 s`) dobiegnie końca, po czym odpala drugi pełny cykl (łącznie `3.5–5.2 s` zanim ustabilizuje się docelowa scena!).
    2. W trakcie przejścia wskaźnik rozdziału potrafi pokazywać chwilowo poprzedni stan.
  - **Plan naprawy:**
    1. Pozwolić `seekToVh` **w locie nadpisać cel bieżącego `TapeSeek`** (gdy `phase === 'in' || phase === 'hold'`, natychmiast zmienić `job.to`, `job.label` i wykonać `jumpTo(newTarget)` bez rozpoczynania drugiego cyklu; gdy `phase === 'out'`, krótko zawrócić osłonę do nowego celu).
    2. Skrócić `IN_S` (`0.26s`), `HOLD_MIN_S` (`0.32s`), `HOLD_MAX_S` (`0.85s`), `OUT_S` (`0.36s`) i natychmiast aktualizować widoczną etykietę docelowego rozdziału w OSD / indeksie.
  - **Odbiór:** Pojedynczy skok z indeksu zamyka się poniżej `~1.0–1.2 s`, a szybka seria `Kontakt → Singiel → Merch → Start` natychmiast przekierowuje na `Start` bez wielokrotnego czekania.
  - **Wpływ:** `+0.30 Usability · +0.10 Creativity`.

---

### EPIK D: Wydajność Cold Load (`9.1 MB`), Leniwe Ładowanie Scen 3D i Diagnostyka `?perf` (P1)

- [x] **`R2-12` [P1] [OBA] Eager load ciężkich zasobów późnych scen przed bramką (`9.08–9.23 MB`, `95` req, w tym `multi-head-dots.bin` `3.12 MB`)**
  - **Gdzie:** `src/story/StoryCanvas.jsx:125-133`, `src/story/studio/Studio.jsx`, `src/story/tv/TvRoom.jsx`, `src/story/Compositor.jsx`
  - **Przyczyna (potwierdzona w kodzie):** `<Studio state={state} />` i `<TvRoom state={state} />` są montowane natychmiast na starcie w `StoryCanvas.jsx:131-132`. Przez to `multi-head-dots.bin` (`3.12 MB`), `multi-head.glb` (`803 KB`), `clinic.glb` (`737 KB`), Draco WASM i tekstury CRT/DVD pobierają się zanim użytkownik w ogóle zobaczy Hero!
  - **Plan naprawy:**
    1. Podzielić montowanie/ładowanie na 2 etapy:
       - **Etap 0 (do bramki `#boot`):** wyłącznie `<World>` (Hero + Singiel) + lekkie metadane; opcjonalnie `<Tower>` w tle tuż po pierwszym kadrze Hero.
       - **Etap 1 (po wyborze na bramce / w `requestIdleCallback` lub gdy `storyVh > 420` albo `TapeSeek` celuje w rozdział `>= 4`):** progresywne dociągnięcie `<Studio>` (Klinika + `multi-head-dots.bin` + DVD) i `<TvRoom>` (CRT), z priorytetem podczas `TapeSeek` (tak by zasób zdążył się załadować pod szumem taśmy).
    2. W `Compositor.jsx` bezpiecznie pomijać passy niezaładowanych jeszcze pokoi (już ma guardy, wystarczy zweryfikować dla `studio`/`tv` przed zamontowaniem).
  - **Odbiór:** Transfer do pojawienia się bramki spada z `~9.1 MB` do **`< 3.5 MB`** (oszczędność `> 60%`), czas do bramki `< 2.0 s` na zimnym cache, zero zacięć przy naturalnym scrollu ani skokach z menu.
  - **Wpływ:** `+0.40 DEV · +0.35 Usability · +0.30 Design`.

- [x] **`R2-13` [P2] [CDX] Niekompletne pomiary `?perf` (`0 fps / 0.0 ms`) i nagłówek `Range` dla `hero-stacked.mp4`**
  - **Gdzie:** `src/story/quality/AdaptiveQuality.jsx:39-53`, `src/story/quality/qualityController.js:29-48`, `worker/index.js`
  - **Przyczyna (potwierdzona w kodzie):**
    1. W `qualityController.js:32` każda pojedyncza pauza `ms > 250` lub `c.age < SETTLE (2.5s)` zeruje okno pomiarowe i utrzymuje `p.fps = 0`, `p.ms = 0` w `PerfHud`, nawet gdy strona renderuje klatki (stąd w sesji Codexa HUD pokazywał `0 fps / 0.0 ms`).
    2. `GET Range: bytes=0-65535` dla `/hero-stacked.mp4` zwrócił HTTP `200` (całe 1.10 MB zamiast `206 Partial Content`) — warto zweryfikować obsługę Range w Workerze / Cloudflare Assets.
  - **Plan naprawy:** Rozdzielić telemetryczne odczyty dla `PerfHud` (aktualizowane co 0.5s niezależnie od `SETTLE` i z ignorowaniem wyłącznie pojedynczej klatki `> 250 ms` zamiast resetowania całego okna) od decyzji zmiany DPR w `stepQuality`. Sprawdzić dlaczego `/hero-stacked.mp4` nie zwraca `206` na `Range` (upewnić się, że `worker/index.js` nie przechwytuje statycznych `.mp4` — jeśli przechwytuje, przepuszczać `env.ASSETS.fetch(request)` wprost z nagłówkiem `Range`).
  - **Odbiór:** `?perf` pokazuje realny FPS/ms po 0.5 s na każdej karcie; `curl -r 0-65535` na `/hero-stacked.mp4` zwraca `206 Partial Content`.
  - **Wpływ:** `+0.15 DEV`.

---

### EPIK E: Design, Kontrast, Typografia, Kolizje 3D↔UI i Mobile/CRT (P1 / P2)

- [x] **`R2-14` [P1] [OBA] Kolizja 3D wstęgi marquee z listą albumów / CTA `Tracklist ↗` oraz niski kontrast nieaktywnych wierszy w Wieży**
  - **Gdzie:** `src/story/world/Tower.jsx`, `src/story/StorySection.css`
  - **Przyczyna:** Rotująca wstęga 3D (`NOWA FALA 2017 · TRAPSTAR 2018...`) przechodzi wizualnie przez prawą krawędź listy albumów (`2018–2021`), za przyciskami nagłówka i koliduje w `844×390` z `Tracklist ↗`; nieaktywne wiersze i lata w dolnej liście tracą czytelność.
  - **Plan naprawy:**
    1. Obniżyć / odsunąć pionowo lub głębokościowo wstęgę 3D w `Tower.jsx` (albo przytłumić jej jasność / dodać lekki gradientowy scrim za `.story-albums-index` w `StorySection.css`).
    2. Podnieść krycie nieaktywnych pozycji i lat w `.story-albums-list` (np. z ~0.32 na ~0.52) oraz zwiększyć minimalny odstęp od strefy wstęgi w mobile landscape (`844×390`).
  - **Odbiór:** Na `1440×900` i `844×390` lista 5 albumów, lata oraz CTA `Tracklist ↗` nie nakładają się na wstęgę 3D i są wyraźnie czytelne na wszystkich 5 przystankach.
  - **Wpływ:** `+0.40 Design · +0.10 Usability`.

- [x] **`R2-15` [P1] [OBA] Kontrast nagłówka (`SHOP ↗`, `SOUND`), rozpad `SCROLL TO EXPLORE`, kontrast opisu w `Single` i paska mobile na CRT**
  - **Gdzie:** `src/components/Header/Header.css`, `src/components/SoundToggle/SoundToggle.css`, `src/components/TapeTimeline/TapeTimeline.css`, `src/story/StorySection.css`
  - **Przyczyna:**
    1. Na Hero (`0 px`, zwłaszcza `2560×1440` i `844×390`) i w Wieży jasne litery `YOUNG` oraz wstęga wchodzą pod drobne `SHOP ↗` i `SOUND ......`, zabijając ich kontrast.
    2. Etykieta `SCROLL TO EXPLORE` (`tt-hero-cue-label`) ma zbyt drobny/cienki font (rozpada się pikselowo na `1440×900` i `390×844`).
    3. Opis w `Single` (`from the album Lost Media / prod.`) leży na jasnych odłamkach szkła bez podkładu.
    4. W `390×844` na CRT dolny pasek `06 / 06 CONTACT` ginie na jasnym odbiciu kineskopu.
  - **Plan naprawy:**
    1. Dodać delikatny, bezszwowy górny scrim (`linear-gradient(to bottom, rgba(0,0,0,0.52), transparent)`) pod `.header-container` albo `text-shadow` / subtelny chip za `SHOP` i `SOUND` (także zwiększyć kontrast wyciszonego `SOUND` — min. `opacity: 0.72`).
    2. Podnieść rozmiar/grubość lub zmienić font `.tt-hero-cue-label` (`font-size >= 11px`, wyższy kontrast i `letter-spacing`, bez rozpadu subpikselowego).
    3. Dodać delikatny lokalny `text-shadow` / miękki scrim za metadanymi `Single`, etykietą `Michał Rychlik` w `About` oraz dolnym paskiem `.tt-mob` (szczególnie na jasnych kadrach CRT).
  - **Odbiór:** Wszystkie stałe kontrolki (header, `SCROLL TO EXPLORE`, metadane `Single`, dolny pasek `390×844`) osiągają czytelny kontrast (≥ 4.5:1 dla tekstu / ≥ 3:1 dla UI) w najjaśniejszym kadrze każdej sekcji.
  - **Wpływ:** `+0.40 Design · +0.20 Usability`.

- [x] **`R2-16` [P1] [CDX] Przelot HUD-u `MerchOverlay` nad sceną Kliniki podczas przejścia `S6 → S7`**
  - **Gdzie:** `src/story/overlays/MerchOverlay.jsx:19-27`, `src/story/story.config.js` (`MERCH.uiIn`)
  - **Przyczyna (potwierdzona w kodzie):** `rootOpacity` startuje już w `MERCH.uiIn[0] + 4`, zanim kamera całkowicie opuści ujęcie Kliniki i odsłoni pudełko DVD — w klatkach przejściowych HUD zakupu pojawia się nad Kliniką.
  - **Plan naprawy:** Przesunąć początek `rootOpacity` / `MERCH.uiIn` o ~15–25 vh bliżej faktycznego wyłonienia pudełka DVD w kadrze (zsynchronizować z krzywą kamery w `StoryDirector.jsx`).
  - **Odbiór:** Podczas wolnego i szybkiego przejazdu `About → Merch` HUD zakupu nigdy nie pojawia się nad ujęciem Kliniki.
  - **Wpływ:** `+0.15 Design · +0.10 Usability`.

- [x] **`R2-17` [P1] [OBA] Precyzja hit-testu CRT na `390×844` (uwzględnienie wybrzuszenia `BULGE = 0.018 m`) + czytelność CRT w `844×390` + brak `aria-live` przy kopiowaniu**
  - **Gdzie:** `src/story/tv/TvRoom.jsx:658-663`, `src/story/tv/teletext.js`, `src/story/overlays/EchoOverlay.jsx:190-211, 250-285`
  - **Przyczyna (potwierdzona w kodzie):**
    1. (`NEXT-03` / `FIX-40`) Płaska projekcja 4 narożników szkła pomija wybrzuszenie `BULGE = 0.018 m`, co na wąskim `390×844` powoduje, że dotknięcie krawędzi wiersza `YOUTUBE` (`x=55` / `x=330`) trafia w `Spotify` poniżej.
    2. W `844×390` kolorowy pasek Fastext (`MAIL | IG | YT | SHOP`) ociera się o dolną ramkę CRT, a wiersze linków i `COPY` są ciasne.
    3. `EchoOverlay.jsx:199-205` po skopiowaniu maila zapisuje stan wyłącznie do `s.ttx.copied = id` na teksturze WebGL — brak równoważnego komunikatu w DOM (`role="status" aria-live="polite"`) dla klawiatury i czytników ekranu.
  - **Plan naprawy:**
    1. Zastąpić płaską projekcję 4 rogów w `TvRoom.jsx:658-663` bezpośrednim raycastingiem przeciwko wypukłej geometrii `geos.glass` (100% precyzji hit-testu w środku i na brzegach na każdym viewporcie).
    2. W `teletext.js` / `TvRoom.jsx` dać lekko większy dolny margines dla paska Fastext w krótkim landscape (`h <= 450`) i delikatnie poprawić czytelność linii `COPY`.
    3. W `EchoOverlay.jsx` dodać stan `copiedMsg` renderowany w `<div className="story-sr-only" role="status" aria-live="polite">` (np. `"Copied booking@yfl.pl"` / `"Skopiowano booking@yfl.pl"`).
  - **Odbiór:** Trafienia na krawędziach linii CRT w `390×844` otwierają właściwy wiersz; w `844×390` Fastext nie dotyka ramki; kopiowanie z klawiatury ogłasza komunikat w `aria-live`.
  - **Wpływ:** `+0.25 Usability · +0.20 Design · +0.20 DEV`.

- [x] **`R2-18` [P2] [AGY] Widoczność i afordancja przycisków `Flip` / `Open` w `MerchOverlay`**
  - **Gdzie:** `src/story/overlays/MerchOverlay.jsx`, `src/story/StorySection.css`
  - **Przyczyna:** Przyciski `Flip` i `Open` wyglądają jak zwykły tekst na dole ekranu — brakuje im subtelnej obwódki/pigułki, ikony stanu lub wyraźniejszego hover/active, przez co słabiej komunikują, że pudełko można otworzyć i przeczytać książeczkę.
  - **Plan naprawy:** Nadać przyciskom `Flip` / `Open` spójną, subtelną formę techniczną (np. cienki obrys `1px solid`, delikatny backdrop/hover, wyraźny stan `aria-pressed="true"` + lekka ikona obrotu/otwarcia).
  - **Odbiór:** Na `1440×900`, `390×844` i `844×390` oba przyciski są natychmiast rozpoznawalne jako interaktywne kontrolki 3D.
  - **Wpływ:** `+0.15 Design · +0.10 Usability`.

- [x] **`R2-19` [P2] [CDX] Dostępna/czytelna treść książeczki DVD (poza małym drukiem 3D i lupą)**
  - **Gdzie:** `src/story/overlays/MerchOverlay.jsx`, `src/story/studio/LostMediaBox.jsx:61-146`
  - **Przyczyna:** Informacje z wnętrza książeczki (`MEMORY THERAPY CENTRE // BOOKLET`, lista utworów, credits) są zaszyte wyłącznie w małym, ukośnym nadruku na teksturze 3D wymagającym lupy — nieczytelne dla czytników ekranu i trudne do przeczytania na telefonie.
  - **Plan naprawy:** Dodać semantyczną warstwę `.story-sr-only` w `MerchOverlay.jsx` z treścią książeczki i opisem wydania (oraz opcjonalnie na mobile zbliżenie kamery w trybie `Open`, żeby tekst książeczki był czytelny bez lupy).
  - **Odbiór:** Otwarcie DVD udostępnia treść książeczki także w drzewie A11y i jest czytelne w mobile.
  - **Wpływ:** `+0.15 Content · +0.10 Usability`.

---

### EPIK F: A11y, `prefers-reduced-motion`, i18n (`/eng`) i SEO/Dane Strukturalne (P1 / P2)

- [x] **`R2-20` [P1] [AGY] Odwrócona kolejność `Tab` w `WaveMenu` (`MERCH → CONTACT → ALBUMS → ABOUT → NEW SINGLE`)**
  - **Gdzie:** `src/components/WaveMenu/MenuPoster.jsx:108-119`
  - **Przyczyna (potwierdzona w kodzie):** Pętla `for (let r = rows.length - 1; r >= 0; r--)` układa pozycje od dołu do góry i w tej odwróconej kolejności wrzuca je do stanu `placed` → kolejność DOM (a więc `Tab`) idzie od ostatniego wiersza do pierwszego!
  - **Plan naprawy:** Po policzeniu współrzędnych `top`/`left` w `MenuPoster.jsx:118` odwrócić/posortować tablicę `out` wizualnie od góry do dołu, od lewej do prawej (`out.sort((a, b) => a.top - b.top || a.left - b.left)`).
  - **Odbiór:** `Tab` w otwartym `WaveMenu` przechodzi naturalnie: `NEW SINGLE → ALBUMS → ABOUT → MERCH → CONTACT`.
  - **Wpływ:** `+0.15 Usability · +0.10 DEV`.

- [x] **`R2-21` [P1] [OBA] Nieprzetłumaczone dane strukturalne JSON-LD `Person` w `/eng` oraz `public/manifest.json`**
  - **Gdzie:** `worker/index.js:152-171`, `index.html:103-118`, `public/manifest.json:3-6`
  - **Przyczyna (potwierdzona w kodzie):** `worker/index.js:157-164` podmienia tylko fragmenty `WebSite`/`WebPage` w JSON-LD, zostawiając w obiekcie `Person` polskie `"jobTitle": "Raper"`, `"Polski raper z Głubczyc..."`, `"Polska"` i `"availableLanguage": "pl"`. Ponadto `public/manifest.json` ma twarde `"lang": "pl"` i polski opis.
  - **Plan naprawy:**
    1. W `worker/index.js:152-171` sparsować lub podmienić pełny JSON-LD dla `isEng` (angielski `jobTitle: "Rapper"`, angielski opis biograficzny, `"Poland"`, `"availableLanguage": ["en", "pl"]`).
    2. W `worker/index.js` zlokalizować odpowiedź lub serwować angielski `manifest-eng.json` dla `/eng` (podmienić `<link rel="manifest">` w `rewriteHtml` dla `isEng`).
  - **Odbiór:** `curl https://youngmulti.itomdev.com/eng` nie zawiera ani jednego polskiego słowa w `<script type="application/ld+json">` ani w podpiętym manifeście PWA.
  - **Wpływ:** `+0.30 Content · +0.15 DEV`.

- [x] **`R2-22` [P2] [AGY] Niekompletne respektowanie `prefers-reduced-motion: reduce` w 3D (`Studio`, `TvRoom`, `NotFound`, `#boot`)**
  - **Gdzie:** `src/story/studio/Studio.jsx:1123, 1299`, `src/story/tv/TvRoom.jsx`, `src/components/NotFound/NotFound.jsx`, `index.html` (`#boot`)
  - **Przyczyna:** W trybie `prefers-reduced-motion: reduce` nadal działają: ciągły dryf/rotacja cząsteczek w `Studio.jsx`, migotanie lampy/szumu w `TvRoom.jsx` i `NotFound.jsx` oraz animacje ditheru na `#boot`.
  - **Plan naprawy:** Odczytywać `isReducedMotion()` w `Studio.jsx`, `TvRoom.jsx`, `NotFound.jsx` i `#boot`: zamrozić idle-rotacje/dryf cząsteczek, wyłączyć migotanie/flicker CRT (zostawić czysty, statyczny ekran) i wygasić miganie preloadera.
  - **Odbiór:** Przy `emulateMedia({ reducedMotion: 'reduce' })` wszystkie sceny (Hero, Klinika, Merch, CRT, 404, `#boot`) pozostają stabilne i wolne od ciągłego migotania/dryfu.
  - **Wpływ:** `+0.15 Usability · +0.15 DEV`.

- [x] **`R2-23` [P2] [AGY] Rozbieżność parsowania `Accept-Language` w `worker/index.js` vs `LanguageContext.jsx`**
  - **Gdzie:** `worker/index.js:21-39` vs `src/i18n/LanguageContext.jsx:30`
  - **Przyczyna:** Worker sprawdza tylko pierwszy tag z `Accept-Language`, podczas gdy klient iteruje po wszystkich językach z `navigator.languages` (z uwzględnieniem wag `q`).
  - **Plan naprawy:** W `worker/index.js` parsować całą listę `Accept-Language` posortowaną wg jakości `q` (tak jak standard HTTP), spójnie z klientem.
  - **Odbiór:** Nagłówki typu `Accept-Language: fr-FR,pl;q=0.9,en;q=0.8` i `en-GB,en;q=0.9` działają identycznie po stronie Workera i klienta.
  - **Wpływ:** `+0.05 DEV`.

- [x] **`R2-24` [P2] [CDX] Wczesne kliknięcie `[ENG]`/`[PL]` na stronie 404 podczas animacji startowej CRT nie zmienia języka**
  - **Gdzie:** `src/components/NotFound/NotFound.jsx`
  - **Przyczyna:** W pierwszych klatkach budowania obrazu CRT na `/pl/test-404` kliknięcie badge'a języka na szkle CRT jest ignorowane przed zakończeniem rozgrzewania kanału.
  - **Plan naprawy:** Dopuścić hit-test / obsługę przycisku `[ENG]`/`[PL]` natychmiast po zamontowaniu sceny 404 (bez blokowania na animację wejścia obrazu).
  - **Odbiór:** Natychmiastowe kliknięcie badge'a `[ENG]` na `/pl/test-404` zawsze przełącza na `/eng/test-404`.
  - **Wpływ:** `+0.05 Usability`.

- [x] **`R2-25` [P2] [CDX] Etykieta `Tidal / All` w `Single` oraz jasny status koncepcyjny i spójność etykiet `SKLEP.YFL.PL`**
  - **Gdzie:** `src/data/release.js:27`, `src/i18n/translations.js`, `src/story/tv/teletext.js`
  - **Przyczyna:**
    1. `Tidal / All` w `release.js:27` prowadzi do smartlinku `yfl.lnk.to/ZAKAZDYMRA2EM` (miesza nazwę serwisu Tidal z agregatorem wszystkich platform).
    2. W angielskim CRT/404 `SKLEP.YFL.PL` jest nazwą domeny — warto w nawiasie lub etykiecie linii zachować wyraźne `SHOP` / `STORE` dla zagranicznego widza (przy zachowaniu prawdziwego adresu `sklep.yfl.pl`).
  - **Plan naprawy:** Zmienić etykietę z `Tidal / All` na `All platforms` / `Wszystkie serwisy` (lub dodać osobny bezpośredni link do Tidala + `More ↗`), a w angielskim CRT zadbać o jasną etykietę `SHOP · SKLEP.YFL.PL`.
  - **Odbiór:** Jasne, jednoznaczne etykiety wszystkich linków w PL i ENG.
  - **Wpływ:** `+0.15 Content`.

- [x] **`R2-26` [P2] [OBA] Rozbieżność w książeczce DVD (`LostMediaBox.jsx`) vs tył pudełka oraz wyjaśnienie `5 / 7 TRACKS REVEALED` vs `01–20`**
  - **Gdzie:** `src/data/albums.js:184-202`, `src/i18n/translations.js`, `src/story/studio/LostMediaBox.jsx:62-79`
  - **Przyczyna:** Tracklista w `AlbumScene` dla `Lost Media` pokazuje `5 / 7 TRACKS REVEALED` (5 singli + 2 ukryte), natomiast fizyczne pudełko DVD w `Merch` pokazuje 20 numerowanych slotów (`01–20`, z `06 Power Up`, `14 AK47`, a pozycja `2.` na tyle okładki jest pusta mimo `02 ZA KAŻDYM RA2EM` w książeczce). Zagraniczny juror odbiera to jako niespójność danych zamiast celowego teasera.
  - **Plan naprawy:** W `AlbumScene` (dla `upcoming`) doprecyzować etykietę na np. `5 SINGLES REVEALED · FULL TRACKLIST TBA (20 TRACKS ON CD)` / `5 UJAWNIONYCH SINGLI · PEŁNA TRACKLISTA WKRÓTCE` (albo uzupełnić `albums.js` o spójną numerację z fizycznym wydaniem), oraz wyrównać pozycje między książeczką a opisem.
  - **Odbiór:** Brak pozornego konfliktu między licznikiem w dyskografii a fizycznym wydaniem CD/DVD.
  - **Wpływ:** `+0.25 Content`.

---

## CZĘŚĆ 2: POZYCJE WYMAGAJĄCE ZASOBU ZEWNĘTRZNEGO, DECYZJI LUB SPRZĘTU (`EXT-01` – `EXT-05`)

Te pozycje zostały wyłapane w audytach, ale **nie da się ich domknąć samą edycją kodu bez dodatkowego pliku, zewnętrznej biblioteki lub Twojej decyzji**:

- [x] **`EXT-01` [P0/P1] [AGY] [R1] Brakujący plik audio dla utworu #19 `Hollywood (feat. Young Jacob, Raff J.R)` w `NOWA FALA`** *(Zrealizowane: pobrano oficjalny 30s preview Deezera → `art/audio/raw/nowa-fala/18.mp3`, wygenerowano `18.webm` + `18.m4a` przez `prepare-tracks.mjs` i wpisano do `public/audio/tracks/manifest.json` — 68/68 utworów kompletnych!)*
  - **Gdzie:** `src/data/albums.js:35`, `public/audio/tracks/manifest.json:178-197`, `public/audio/tracks/nowa-fala/`
  - **Czego potrzeba:** Wydanie Apple Music/iTunes nie zawiera tego utworu — potrzebny jest Twój lokalny plik audio (`art/audio/raw/nowa-fala/18.wav` lub `.mp3`), po czym uruchomimy `node scripts/audio/prepare-tracks.mjs` i automatycznie wygenerujemy `18.webm`/`18.m4a` + wpis w `manifest.json`.
  - *(Alternatywa tymczasowa w kodzie, jeśli nie masz pliku: oznaczyć w UI delikatną adnotację „Brak podglądu audio” / pominąć ciszę lub usunąć jeśli nie należy do wydania streamingowego — do Twojej decyzji).*
  - **Wpływ po domknięciu:** `+0.30 Usability · +0.30 Content · +0.20 DEV`.

- [x] **`EXT-02` [P1] [OBA] Polska tekstura tylnej okładki pudełka DVD (`public/studio/lost-media-dvd-back.webp`) na wersji `/eng`** *(Świadomie zostawione jako autentyczne oryginalne polskie wydanie fizyczne płyty — artysta nie ma angielskiej wersji pudełka)*
  - **Gdzie:** `public/studio/lost-media-dvd-back.webp`, `src/story/studio/LostMediaBox.jsx:340`
  - **Problem:** Tył pudełka DVD to statyczna bitmapa z polską stopką prawną (*„Wszelkie prawa zastrzeżone. Kopiowanie, wynajmowanie...”*), placeholderowym kodem kreskowym `0 12345 67890 5` i pustą pozycją `2.`.
  - **Dwie opcje rozwiązania:**
    - **Opcja A (najlepsza — Twój plik graficzny):** Podmiana / dodanie `public/studio/lost-media-dvd-back-eng.webp` z angielską stopką i uzupełnionym tyłem, a ja podepnę przełączanie po `lang` w `LostMediaBox.jsx`.
    - **Opcja B (mogę zrobić w kodzie/Canvas lub generatorem obrazów):** Wygenerować zlokalizowaną wersję tekstury dla `/eng` (albo nadrysować na Canvasie angielską stopkę prawną dokładnie w strefie dolnego paska okładki). Daj znać, czy chcesz Opcję B!
  - **Wpływ:** `+0.25 Design · +0.30 Content`.

- [ ] **`EXT-03` [P2] [OBA] [R1] Ostrzeżenie w konsoli `THREE.Clock: This module has been deprecated`**
  - **Gdzie:** Zależność `@react-three/fiber` v9 na Three.js `0.187` (wewnętrzny `Clock` R3F — nie występuje w kodzie `src/`).
  - **Czego potrzeba:** Aktualizacja `@react-three/fiber` w `package.json`, gdy pojawi się wersja migrująca z `THREE.Clock` na `THREE.Timer` (albo przypięcie Three.js / czekanie na patch R3F). Mogę sprawdzić `npm outdated @react-three/fiber` przy wdrożeniu.
  - **Wpływ:** `+0.10 DEV` (czyste `0 warnings` w konsoli).

- [x] **`EXT-04` [P2] [CDX] Komunikacja statusu „fanowski koncept / unofficial tribute” na pierwszym widocznym kadrze** *(Świadomie pominięte decyzją autora — status widoczny w meta/menu/About bez zaśmiecania Hero)*
  - **Gdzie:** Hero / Footer / Menu (obecnie jasne głównie w `<title>`, meta i sekcji `About`).
  - **Czego potrzeba:** Twoja decyzja kreatywna — czy chcesz subtelny mikro-znacznik (np. `UNOFFICIAL CONCEPT` / `FAN CONCEPT` w stopce menu lub przy meta), czy wolisz zostawić obecny minimalistyczny wygląd Hero bez napisu prawnego.
  - **Wpływ:** `+0.15 Content` (u jurorów wrażliwych na kontekst projektu).

- [ ] **`EXT-05` [QA] Ręczna weryfikacja na fizycznym sprzęcie (po wdrożeniu Sprintów 5–7)**
  - Rzeczy oznaczone w obu audytach jako `[NIEPRZETESTOWANE]`:
    1. **Fizyczny odsłuch na słuchawkach/głośnikach** (balans miksu, panorama HRTF, crossfade bedów, brak trzasków/przesterów na limiterze).
    2. **Prawdziwy iPhone (iOS Safari)** — odblokowanie `<audio>` w `AlbumScene` po `340 ms`, gest pionowy vs obrót DVD Box, `visibilitychange` (blokada ekranu i powrót).
    3. **MacBook z trackpadem** — elastyczne odbicie (rubber-banding) przy nowym progu `top-wrap` (`420 px` + `750 ms`).

---

## CZĘŚĆ 3: REKOMENDOWANY PLAN WDROŻENIA (SPRINTY 5–7 WG ROI)

| Sprint | Zakres ID | Czas / Ryzyko | Szacowany skok wyniku |
|---|---|---|---|
| **Sprint 5 — Blokery SOTD (P0)** | `R2-01`, `R2-02`, `R2-05`, `R2-06`, `R2-10` | Średni / Niskie ryzyko | **`7.43 → ~7.80`** *(przekroczenie pewnego SOTD + DEV Award `> 7.3`)* |
| **Sprint 6 — Wydajność, UX & Mobile (P1)** | `R2-03`, `R2-04`, `R2-07`, `R2-11`, `R2-12`, `R2-14`, `R2-15`, `R2-16`, `R2-17`, `R2-20`, `R2-21` | Wyższy (`R2-12` lazy 3D) / Średnie ryzyko | **`~7.80 → ~8.10`** *(mocny SOTD + silny DEV Award `~7.8–8.0`)* |
| **Sprint 7 — Polish na SOTM (P2)** | `R2-08`, `R2-09`, `R2-13`, `R2-18`, `R2-19`, `R2-22`, `R2-23`, `R2-24`, `R2-25`, `R2-26` + opcjonalnie `EXT-01..04` | Niski / Niskie ryzyko | **`~8.10 → ~8.20–8.25`** *(realna strefa nominacji SOTM)* |

---

## CZĘŚĆ 4: SZYBKA MAPA: CO WYŁAPAŁ KTÓRY AUDYT (Runda 2)

- **Wspólne trafienia obu audytów (`[OBA]`):** `AlbumScene` bugi fokusu (`R2-01`), ciężki cold load `9.1–9.2 MB` z `multi-head-dots.bin` `3.12 MB` (`R2-12`), kontrast headera na Hero/Wieży (`R2-15`), kolizja wstęgi w Wieży (`R2-14`), polski JSON-LD na `/eng` (`R2-21`), polska bitmapa tyłu DVD (`EXT-02`), ciasny CRT i beczka w `844×390` (`R2-04`, `R2-17`), ostrzeżenie `THREE.Clock` (`EXT-03`).
- **Unikalne trafienia Antigravity (`[AGY]`):** `top-wrap` wyzwalany 1 ząbkiem kółka `-120 px` (`R2-10`), trwała blokada filtra `fx` na `850 Hz` / `520 Hz + frozen` po mute w menu/seek (`R2-05`), przeciek klawisza `M` na ekranie `#boot` (`R2-06`), brakujący plik `nowa-fala/18` „Hollywood” (`EXT-01`), ucięty filtr SVG `#px-n` na `NOWA FALA`/`TRAP AFTER DEATH` (`R2-03`), odwrócona kolejność `Tab` w `MenuPoster` (`R2-20`), niedokładny hit-test krawędzi CRT na `390×844` (`R2-17`), detale audio na szwie `1552vh` i `panel-lock-4` (`R2-08`).
- **Unikalne trafienia Codex (`[CDX]`):** klik `Tracklist` w trakcie ruchu otwierający inny album / zamykający dialog (`R2-02`), brak `{ preventScroll: true }` w `Tab` `AlbumScene` powodujący scroll pod modalem (`R2-01`), brak `aria-live` przy kopiowaniu maila na CRT (`R2-17`), długie kolejkowanie `TapeSeek` (`R2-11`), przelot HUD-u Merch nad Kliniką (`R2-16`), `visibilitychange` wznawiające wyciszone bedy `silentFor < 10` (`R2-07`), niespójność `5/7` vs `01–20` w `Lost Media` (`R2-26`), `0 fps` w `?perf` i brak `206 Range` na `hero-stacked.mp4` (`R2-13`), wczesny klik `[ENG]` na 404 (`R2-24`).

---

*Gotowe do realizacji: wskaż, od czego zaczynamy — np. **„Zrób Sprint 5”**, **„Zrób Sprint 5 i 6”**, **„Zrób wszystkie R2-01..R2-26”** albo podaj wybrane ID.*
