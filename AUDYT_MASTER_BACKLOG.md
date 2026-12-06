# MASTER BACKLOG POPRAWEK & ARCHIWUM AUDYTÓW AWWWARDS — `youngmulti.itomdev.com`

**Data zestawienia:** 6 grudnia 2026  
**Audytowane źródła:**
1. **Audyt #1 (Antigravity / Teamwork)** — wieloagentowy audyt live Playwright + WebAudio/Network + statyczna analiza repozytorium (Fazy 0–6)
2. **Audyt #2 (ChatGPT / Codex)** — niezależny audyt live Chromium (CDP/WebGL/WebAudio) + lokalne repozytorium (`commit 37f94fd`)

**Cel tego pliku:** Jedno centralne źródło prawdy do zlecania WSZYSTKICH poprawek (nie tylko Top 5, ale każdego pojedynczego `FAIL`, `WARN`, `P0`, `P1`, `P2`, anomalii audio, błędu WebGL, detalu wizualnego, A11y, mobile i i18n/SEO) oraz pełne archiwum obu audytów w całości.

---

## CZĘŚĆ 0: SZCZERA KALIBRACJA OCEN (DLACZEGO `7.35` BYŁO ZA WYSOKIE?)

Twoja uwaga (*„dużą ocenę mi dałeś jak na stan aktualny tej strony”*) jest **w 100% trafna**. Po zestawieniu naszego audytu (`7.35` / `DEV 7.80`) z niezależnym audytem ChatGPT/Codex (`7.16` / `DEV 6.65`) widać dokładnie, skąd wzięła się różnica i dlaczego **realna, bezlitosna ocena stanu obecnego przed poprawkami to ok. `6.95 – 7.10` (Honorable Mention) oraz `DEV 6.65 – 6.90`**, a nie `7.35`:

### Co przeoczył Audyt #1 (Antigravity), a brutalnie wyłapał Audyt #2 (ChatGPT/Codex):
1. **Krytyczny bug `M -> M` (Mute → Unmute) w otwartej trackliście albumu (`src/audio/engine.js:937`):** `setOn(false)` zeruje `E.albumOpen = false`, przez co ponowne włączenie dźwięku w otwartym `AlbumScene` puszcza fragment z Wieży (`nowa-fala-a.webm`) zamiast wybranego utworu z beczki. *(Potwierdzone w kodzie!)*
2. **5× ostrzeżenia `GL_INVALID_OPERATION` (pętla sprzężenia framebuffer ↔ tekstura) w WebGL przy szybkim flicku:** `Compositor.jsx:641-645` renderuje `s.studio.scene` do `targets.worldRT`, podczas gdy soczewka okularów (`Studio.jsx:1216`) ma podpięty uniform `lu.tWorld.value = s.worldTex` wskazujący na ten sam `worldRT`. *(Potwierdzone w kodzie!)*
3. **Przerwanie snapu Hero → Singiel jednym mocnym przeciwnym impulsem kółka (`−640 px`) nie przejmuje sterowania (`881 → 886 → 1818 px`):** `SmoothScroll.jsx:81-86, 104` podpina `onInput` po Lenisie (bez capture) i zeruje impuls na `lenis.animatedScroll` przy zachowanym `dir = +1`. *(Potwierdzone w kodzie!)*
4. **Koszt cold loadu (`5.27–7.18 s` do bramki) + długie klatki wejścia (`278–368 ms` na Singlu, `113–146 ms` na Merch/Kontakt):** w naszym teście lokalna szybka sieć i mocny desktop przykryły realny ból ładowania ~5 MB BIN/GLB przed pierwszą klatką Hero.
5. **Duplikat smartlinku na Singlu (`src/data/release.js:20,27`):** `Spotify` i `Tidal` prowadzą na ten sam link `https://yfl.lnk.to/ZAKAZDYMRA2EM` zamiast bezpośrednio do serwisów.
6. **Klatka przelotu HUD-u Merch nad Kliniką** przy szybkim przebiegu oraz brak cue audio dla skanowania lasera (`890–940 vh`).

### Co przeoczył Audyt #2 (ChatGPT/Codex), a wyłapał Audyt #1 (Antigravity):
1. **Suwak osi czasu `.tt-track` w sekcji Merch kręci pudełkiem 3D DVD (`InvertedShowroom.jsx:115`):** nieaktualny selektor `.story-merch-dock, .tape-timeline` zamiast `.merch-bar, .tt-desk, .tt-track`.
2. **Brakujący plik audio utworu 19 `Hollywood` (`index 18`) w `NOWA FALA`** (`albums.js:35` vs `public/audio/tracks/manifest.json:178-197`) — cisza przy odsłuchu.
3. **Spadek głośności `bed-hero` do zera na szwie pętli `1895..1899.9 vh`** (`spatialBridge.js:83` vs `scrollDriver.js:29`).
4. **Trwała polska bramka dźwiękowa pod adresem `/en`** (`index.html:306` sprawdza tylko `/^\/eng/`).
5. **Błąd kierunku snapu po szybkim przeciągnięciu w górę o `>= 60 vh`** (`SmoothScroll.jsx:74-75`).
6. **Zepsute odzyskiwanie WebGL po `webglcontextlost`** (`StoryCanvas.jsx:109-135` odmontowuje `<Canvas>`, więc `webglcontextrestored` nigdy nie nadejdzie) + brak sprawdzania `HalfFloatType` FBO + nieanulowany 90s `startTextureTrickle`.
7. **Detale tylnej okładki DVD (`lost-media-dvd-back.webp`):** polskie noty prawne na `/eng`, placeholderowy kod kreskowy `0 12345 67890 5`, boilerplate `"50 GB / lostmedia.co"` i rozbieżność utworu `14. AK47`.
8. **Ucięta beczka `AlbumScene` (utwór `04+` pod `.tt-mob` i poza ekranem) na `844×390` Mobile Landscape**, kolizja wstęgi 3D w `Tower` z kolumną lat, podwójne zamykanie `WaveMenu + AlbumScene` jednym `Escape`, rekompilacja 6 shaderów `LostMediaBox` przy zmianie języka, odczyty layoutu w rAF beczki, brak `mouseleave` w Klinice i nieużywany font `Anton`.

### Wspólny wniosek (po połączeniu obu audytów):
- **Realny wynik PRZED poprawkami:** **`~7.00` (Honorable Mention)** | **DEV: `~6.75`** (poniżej progu DEV Award `> 7.0`).
- **Dlaczego to świetna wiadomość:** Fundamenty kreatywne i wizualne (**Creativity `8.0+`**, **Design `7.6–7.7`**) są już na poziomie SOTD — to niemal wyłącznie **konkretne, naprawialne błędy inżynieryjne, A11y, audio, mobile landscape i i18n** ciągną stronę w dół. Po zamknięciu poniższego backlogu strona realnie celuje w **`7.80 – 8.15` (pewny SOTD + DEV Award, okolice nominacji SOTM)**.

---

## CZĘŚĆ 1: MASTER BACKLOG WSZYSTKICH POPRAWEK (`FIX-01` – `FIX-48`)

*Legenda źródeł: `[OBA]` = potwierdzone w obu audytach · `[AGY]` = tylko Antigravity · `[GPT]` = tylko ChatGPT/Codex.*  
*Jak używać: Możesz zlecać poprawki całymi Epikami (np. „Zrób EPIK 2”) albo zakresami ID (np. „Zrób FIX-01, FIX-02, FIX-10, FIX-11”).*

---

### EPIK 1: Bramka dźwiękowa (`#boot`), Cold Load, Wydajność ładowania i Routing wejściowy

- [x] **`FIX-01` [P0] [OBA] Klawisz `Space` nie zatwierdza wyboru na bramce dźwiękowej (`#boot`)**
  - **Pliki:** `src/lib/scrollLock.js:8,14`, `index.html:548`
  - **Problem:** Podczas aktywnego `Preloader`/`lockScroll()` globalny listener `keydown` wywołuje `e.preventDefault()` dla spacji (`' '`), przez co fokus na `▶ Z dźwiękiem` lub `▶ Bez dźwięku` + `Space` nie uruchamia kliknięcia przycisku.
  - **Propozycja naprawy:** W `scrollLock.js` nie blokować `' '` (ani `Enter`), gdy `e.target` lub `document.activeElement` jest elementem interaktywnym (`button, a, input, textarea, select, [role="button"]`) lub znajduje się wewnątrz `#boot`.
  - **Odbiór:** Na `/pl` i `/eng` po dojściu do `■ STOP`: `Tab` → `Space` na obu przyciskach uruchamia stronę z odpowiednim trybem audio.

- [x] **`FIX-02` [P0] [OBA] Ucieczka fokusu `Tab` z bramki `#boot` na ukryte przyciski `.tt-tick-btn` w tle**
  - **Pliki:** `index.html:532`, `src/components/Preloader/` (lub obsługa montowania `#boot`)
  - **Problem:** Trzecie naciśnięcie `Tab` po `▶ Bez dźwięku` przenosi fokus poza zasłonę `#boot` na niewidoczne przyciski rozdziałów (`01 Start`, `02 Singiel`...), bo te mają `opacity: 0..0.1` przy `visibility: visible`, a `#root` nie ma `inert`.
  - **Propozycja naprawy:** Ustawiać atrybut `inert` (i `aria-hidden="true"`) na `#root` dopóki `#boot` jest otwarty, dodać pułapkę fokusu (`Tab` / `Shift+Tab`) między oboma przyciskami `.boot-opt` oraz automatycznie przenosić fokus na pierwszy przycisk w momencie gotowości (`■ STOP`). Zdjąć `inert` przy starcie przejścia `boot:cut`.
  - **Odbiór:** Wielokrotne `Tab` i `Shift+Tab` na bramce krąży wyłącznie pomiędzy `Z dźwiękiem` i `Bez dźwięku`; zero fokusu na elementach `#root`.

- [x] **`FIX-03` [P1] [AGY] Adres `/en` trwale wyświetla polską bramkę dźwiękową**
  - **Pliki:** `index.html:306`, `src/i18n/LanguageContext.jsx:58`
  - **Problem:** Skrypt inline w `index.html:306` wykrywa angielski przez `/^\/eng/`, więc wejście na `/en` renderuje polskie `▶ Z dźwiękiem` / `▶ Bez dźwięku` (`aria-label="Dźwięk"`), które zostają po polsku nawet po `history.replaceState` na `/eng`.
  - **Propozycja naprawy:** Zmienić warunek w `index.html:306` na `/^\/en(g)?(\/|$)/` (oraz ewentualnie dodać 302 `/en` → `/eng` w `worker/index.js`).
  - **Odbiór:** Bezpośrednie wejście na `/en` od pierwszej milisekundy pokazuje angielską bramkę (`With sound` / `Without sound`).

- [x] **`FIX-04` [P1] [OBA] Ciężki cold load przed bramką (`4.3–7.2 s`, `~9.1–9.5 MB`) + długie klatki pierwszego wejścia (`278–368 ms` Singiel, `113–146 ms` Merch/CRT)**
  - **Pliki:** `src/story/Compositor.jsx`, `src/story/StoryCanvas.jsx`, `src/components/Preloader/`, `index.html`
  - **Problem:** Przed odblokowaniem bramki przeglądarka pobiera niemal cały projekt (~5 MB BIN/GLB/glTF, w tym `multi-head-dots.bin` `3.12 MB`, modele TV i Draco WASM). Mimo to pierwsze wejście w Singiel potrafi zatrzymać rAF na `278–368 ms` (kompilacja/upload tekstur).
  - **Propozycja naprawy:**
    1. Uzależnić gotowość bramki (`■ STOP`) wyłącznie od pierwszej klatki Hero + lekkiego pakietu S1/S2 (`hero-poster`, `hero-stacked.mp4`, główny shader).
    2. Dociągać i rozgrzewać (upload tekstur / `gl.compileAsync` lub rozbite na kilka klatek rAF w `requestIdleCallback`) ciężkie zasoby S5–S8 (`multi-head-dots.bin`, Draco, modele Studio/DVD/TV) progresywnie w tle **po** wyświetleniu bramki/Hero (z priorytetem przy skoku z menu/timeline).
    3. Zbadać źródło `278–368 ms` na Singlu (rozbić upload tekstur / inicjalizację shaderów na etapy).
  - **Odbiór:** Bramka gotowa poniżej `2.0–2.5 s` na zimno; transfer do `■ STOP` zmniejszony o min. 50%; najdłuższa klatka wejścia w Singiel/Merch/Kontakt `< 50 ms`.

- [x] **`FIX-05` [P2] [OBA] Pre-fetch `gate-insert-a.webm` (~7 KB) przed wyborem „Bez dźwięku”**
  - **Pliki:** `index.html:542`
  - **Problem:** Plik audio bramki pobiera się jeszcze zanim użytkownik kliknie „Bez dźwięku”.
  - **Propozycja naprawy:** Jeśli celem jest 0 KB audio przy wyborze „Bez dźwięku”, ładować `gate-insert-a.webm` dopiero na kliknięcie `[data-sound="1"]` (lub `pointerenter`/`focus` na tym przycisku), albo świadomie udokumentować wyjątek, jeśli opóźnienie startu byłoby odczuwalne.
  - **Odbiór:** Wybór „Bez dźwięku” bez najeżdżania na „Z dźwiękiem” = `0` requestów `/audio/*`.

- [x] **`FIX-06` [P2] [AGY] Nieużywana czcionka `Anton` ładowana w `src/main.jsx:10`**
  - **Pliki:** `src/main.jsx:10`, `index.html:32-34`
  - **Problem:** `main.jsx` importuje/ładuje font `Anton`, który nie jest używany w stylach po zmianie typografii.
  - **Propozycja naprawy:** Usunąć nieużywany import/ładowanie `Anton` z `main.jsx` (i sprawdzić brak odniesień w CSS).
  - **Odbiór:** Brak requestu fontu `Anton` w Network, brak zmian wizualnych w typografii.

- [x] **`FIX-07` [P2] [AGY] Zduplikowany nagłówek `Cache-Control` na `/studio/*` i `/tv/*` + brak reguły dla `/audio/tracks/manifest.json`**
  - **Pliki:** `public/_headers`
  - **Problem:** Reguły w `public/_headers` nakładają dwa nagłówki `Cache-Control` na `/studio/*` i `/tv/*`, a `/audio/tracks/manifest.json` nie ma jawnej polityki cache (ważne przy aktualizacji listy tracków).
  - **Propozycja naprawy:** Uporządkować dopasowania ścieżek w `public/_headers` tak, aby każda ścieżka dostawała jeden spójny `Cache-Control`, oraz dodać krótki cache / `must-revalidate` dla `/audio/tracks/manifest.json`.
  - **Odbiór:** `curl -I` na `/studio/...`, `/tv/...` i `/audio/tracks/manifest.json` zwraca dokładnie jeden poprawny nagłówek `Cache-Control`.

- [ ] **`FIX-08` [P2] [OBA] Ostrzeżenie w konsoli o deprecjacji `THREE.Clock`**
  - **Pliki:** Wyszukać wszystkie użycia `new THREE.Clock` / `Clock` w `src/` (oraz zależność R3F jeśli to z `@react-three/fiber`)
  - **Problem:** Konsola przy każdym starcie wypisuje 1 warning o deprecjacji `THREE.Clock`.
  - **Propozycja naprawy:** Jeśli pochodzi z własnego kodu — zastąpić `THREE.Timer` lub prostym delta-timerem opartym na `performance.now()`. Jeśli z wersji `@react-three/fiber` — zaktualizować R3F lub sprawdzić changelog pod kątem czystej konsoli (cel: 0 errors, 0 warnings).
  - **Odbiór:** 0 błędów i 0 ostrzeżeń w konsoli Chromium podczas pełnego przejazdu.

- [x] **`FIX-09` [P2] [OBA] Kolejność wykrywania języka na `/` (`CF-IPCountry` ponad `Accept-Language`)**
  - **Pliki:** `worker/index.js:18-24`
  - **Problem:** Użytkownik z polskim IP i przeglądarką ustawioną na `Accept-Language: en-US,en` (np. juror lub testujący na VPN/w Polsce) trafia na `/pl` zamiast `/eng`, bo `request.cf?.country === 'PL'` ma wyższy priorytet niż `Accept-Language`.
  - **Propozycja naprawy:** Rozważyć priorytet: `1. Cookie ym_lang` → `2. Accept-Language` (jeśli jawnie zawiera `pl` → `/pl`, jeśli jawnie inne języki bez `pl` → `/eng`) → `3. Fallback CF-IPCountry === 'PL'`.
  - **Odbiór:** `GET /` z `Accept-Language: en-US` bez cookie zwraca `302 -> /eng` niezależnie od geolokalizacji IP; brak `Accept-Language` z PL IP zwraca `302 -> /pl`.

---

### EPIK 2: Dostępność klawiatury (A11y), Fokus, Modale i `prefers-reduced-motion`

- [x] **`FIX-10` [P0] [OBA] Ucieczka fokusu `Tab` z otwartego `WaveMenu` na elementy pod menu**
  - **Pliki:** `src/components/WaveMenu/WaveMenu.jsx:274-286`
  - **Problem:** Po ostatnim elemencie w menu (`SITE BY ITOM ↗`) kolejne `Tab` omija pułapkę fokusu i wchodzi na `.header-logo-btn`, `.header-shop-link` lub ukryte wiersze dyskografii (np. Nowa Fala) pod menu, umożliwiając aktywację zasłoniętych kontrolek.
  - **Propozycja naprawy:** Zbudować rzetelny focus trap na bazie aktualnej listy focusowalnych elementów wewnątrz kontenera dialogu + przycisku zamykania menu (obsługujący zarówno `Tab` jak i `Shift+Tab`), a na reszcie strony ustawić `inert` (lub `aria-hidden`) gdy `WaveMenu` jest otwarte.
  - **Odbiór:** 30× `Tab` i 30× `Shift+Tab` w otwartym `WaveMenu` nigdy nie wychodzi poza menu i przycisk zamknięcia; po zamknięciu fokus wraca na przycisk hamburgera.

- [x] **`FIX-11` [P0] [OBA] Dwa jednoczesne modale `aria-modal="true"` (`AlbumScene` + `WaveMenu`) i podwójne zamykanie jednym `Escape`**
  - **Pliki:** `src/components/WaveMenu/WaveMenu.jsx:269`, `src/story/overlays/AlbumScene.jsx:191-195`, `src/story/overlays/AlbumsOverlay.jsx:269`
  - **Problem:** (1) Gdy `AlbumScene` jest otwarty, kliknięcie menu z nagłówka otwiera `WaveMenu` bez zamykania ani wyciszenia A11y `AlbumScene` → w DOM są jednocześnie dwa `aria-modal="true"`. (2) Jedno naciśnięcie `Escape` odpala oba globalne nasłuchy `window` i zamyka oba modale naraz. (3) Skok z menu do tego samego zakresu `476 vh` potrafi nie zamknąć albumu przez `openSlack` (`±18 vh`).
  - **Propozycja naprawy:** Utrzymywać ścisłą hierarchię warstw (albo otwarcie `WaveMenu` automatycznie zamyka/zawiesza `AlbumScene`, albo stos modali, w którym `WaveMenu` jako górna warstwa wywołuje `e.stopImmediatePropagation()` na `Escape`, a `AlbumScene` ignoruje klawisze i zdejmuje `aria-modal` gdy `menuOpen === true`). Skok z `WaveMenu` powinien zawsze jawnie wysyłać sygnał zamknięcia otwartego albumu niezależnie od `openSlack`.
  - **Odbiór:** W DOM nigdy nie ma >1 elementu `aria-modal="true"`; `Escape` zamyka tylko najwyższą warstwę; skok z menu zawsze zamyka album i zwalnia scroll lock.

- [x] **`FIX-12` [P1] [OBA] Utrata fokusu na `<body>` po zamknięciu `AlbumScene` (`Esc` lub `✕`)**
  - **Pliki:** `src/story/overlays/AlbumScene.jsx:220-226`, `src/story/overlays/AlbumsOverlay.jsx`
  - **Problem:** Zamknięcie tracklisty przez `Escape` lub przycisk `✕` niszczy zfokusowany element wewnątrz dialogu i zrzuca `document.activeElement` na `<body>`. Użytkownik klawiatury traci miejsce na stronie.
  - **Propozycja naprawy:** Zapamiętać `triggerEl = document.activeElement` (lub przekazać ref do przycisku `.story-albums-open` aktualnego albumu) przy otwarciu `AlbumScene` i po zamknięciu wywołać `requestAnimationFrame(() => triggerEl?.focus({ preventScroll: true }))`.
  - **Odbiór:** Otwarcie dowolnego z 5 albumów i zamknięcie przez `Escape` lub `✕` zawsze zwraca fokus na przycisk otwierający dany album.

- [x] **`FIX-13` [P1] [OBA] Niekompletny tryb `prefers-reduced-motion: reduce`**
  - **Pliki:** `src/story/Compositor.jsx`, `src/story/StoryDirector.jsx`, `src/story/overlays/AlbumScene.jsx:21-45, 124-167`, `src/story/studio/LostMediaBox.jsx`, `index.html`
  - **Problem:** Przy `prefers-reduced-motion: reduce` wyłączają się Lenis, snap i część CSS, ale nadal działają: autoodtwarzanie `/hero-stacked.mp4`, ciągłe drgania/przechyły/ruch pełnoekranowej kamery 3D, symulacja cząsteczek, animacje krokowe `#boot`, ruch/idle pudełka DVD i ciągły scramble ukrytych utworów w `AlbumScene`.
  - **Propozycja naprawy:** W trybie `reducedMotion()`:
    - zapauzować `/hero-stacked.mp4` na statycznym posterze (`hero-poster-stacked.jpg`),
    - wyzerować bezwładność/kołysanie/parallax kamery i automatyczne obroty 3D,
    - zastąpić ciągły scramble ukrytych ścieżek statycznym zapisem `[REDACTED]` / `???`,
    - ograniczyć animacje `#boot` i przejść do prostego crossfade'u (lub natychmiastowego przeskoku między przystankami).
  - **Odbiór:** W Chromium z `emulateMedia({ reducedMotion: 'reduce' })`: `video.paused === true`, brak drgań kamery w spoczynku, brak scramble w pętli, czytelne statyczne stany sekcji.

- [x] **`FIX-14` [P2] [OBA] Niepełny fallback klawiaturowy/SR na stronie 404 (`.nf-sr`)**
  - **Pliki:** `src/components/NotFound/NotFound.jsx:618-627`
  - **Problem:** Na ekranie CRT 404 dostępne są linki do Instagrama, YouTube, Spotify i sklepu, ale w warstwie dostępności `.nf-sr` (drzewo A11y) brakuje linków IG, YT i Spotify — obecne są tylko przycisk języka i dwa linki.
  - **Propozycja naprawy:** Uzupełnić `.nf-sr` o pełny zestaw linków odpowiadających w 100% ekranowi CRT 404 (powrót na stronę główną, sklep, Instagram, YouTube, Spotify, zmiana języka).
  - **Odbiór:** Drzewo A11y / nawigacja samym `Tab`em na `/pl/test-404` i `/eng/test-404` daje dostęp do każdego linku widocznego na CRT.

---

### EPIK 3: Scroll, Snap, Nieskończona Pętla (`top-wrap`), Oś Czasu i Nawigacja

- [x] **`FIX-15` [P1] [OBA] Pojedynczy przeciwny impuls kółka nie przerywa aktywnego snapu (np. Hero → Singiel)**
  - **Pliki:** `src/components/SmoothScroll/SmoothScroll.jsx:70-108`
  - **Problem:** W teście Hero → Singiel impuls `−640 px` podczas trwania snapu dał `881 → 886 → 1818 px` (snap wrócił na Singiel). Dzieje się tak, bo `onInput` na `wheel` odpala w fazie bubble **po** Lenisie, kasuje nowy ruch przez `lenis.scrollTo(lenis.animatedScroll, { immediate: true, force: true })` i zostawia stary `dir = +1`, więc po `260 ms` `trySnap` znowu ciągnie w dół.
  - **Propozycja naprawy:**
    1. Zarejestrować `wheel` listener w fazie **capture** (`{ passive: true, capture: true }`), żeby anulować stary snap ZANIM Lenis zaaplikuje nową deltę (albo użyć natywnego przerwania Lenisa przed wpisaniem nowej prędkości).
    2. W `onWheel` / `onKey` od razu zaktualizować `dir = e.deltaY > 0 ? 1 : -1` (dla klawiszy `ArrowUp`/`PageUp` → `-1`, `ArrowDown`/`PageDown`/`Space` → `+1`).
    3. Po przerwaniu snapu zwiększyć krótko okno bezczynności przed kolejnym `trySnap`, żeby użytkownik nie walczył z automatem.
  - **Odbiór:** Zatrzymanie w połowie Hero → Singiel, odczekanie na start snapu, pojedynczy impuls `wheel(-640)` natychmiast cofa stronę w stronę Hero (`0 px`) zamiast ciągnąć do `1818 px`. To samo w drugą stronę (`PageDown` / `wheel(+640)` podczas snapu w górę).

- [x] **`FIX-16` [P1] [AGY] Błąd kierunku snapu po szybkim przeciągnięciu/skoku `>= 60 vh` w górę**
  - **Pliki:** `src/components/SmoothScroll/SmoothScroll.jsx:74-75`
  - **Problem:** Warunek `if (!snapping && dy > 0.5 && dy < storyVhToScroll(60)) dir = y > lastY ? 1 : -1;` miał filtrować wyłącznie zawinięcie pętli (`1900 vh`), ale ucina także normalne szybkie przeciągnięcia suwaka `.tt-track` lub mocne flicki o `>= 60 vh`, przez co `dir` pozostaje stary i snap ciągnie w przeciwną stronę.
  - **Propozycja naprawy:** Zmienić górny próg ignorowania skoku pętli z `60 vh` na np. `1500 vh` (albo używać jawnej flagi `scrollSignals.wrapping = true` ustawianej wyłącznie przez `EchoOverlay` podczas teleportu o `±1900 vh`).
  - **Odbiór:** Po scrollu w dół na `210 vh` szybkie przeciągnięcie `.tt-track` w górę do `129 vh` i puszczenie przyciąga stronę do Hero (`0 vh`), a nie z powrotem do Singla (`202 vh`).

- [x] **`FIX-17` [P1] [OBA] Nadwrażliwy `top-wrap` na `scrollY === 0` (muśnięcie `-8px` lub `ArrowUp` teleportuje na `+1900 vh`)**
  - **Pliki:** `src/story/overlays/EchoOverlay.jsx:91-121`
  - **Problem:** Na samej górze strony minimalne muśnięcie trackpada w górę (`deltaY = -8` / `-10`) albo pojedyncze `ArrowUp` natychmiast przerzuca scroll na `17 100 px` (`1900 vh`), dezorientując użytkownika (zwłaszcza na macOS z elastycznym odbiciem trackpada).
  - **Propozycja naprawy:** Wprowadzić próg świadomej intencji przed `top-wrap`: akumulator ujemnej delty przy `scrollY <= 1` (np. wymagane `accumDeltaY <= -120 px` w oknie `450 ms` + cooldown `500 ms` po świeżym wejściu na `0 px`, dla klawiatury np. podwójne `ArrowUp` lub przytrzymanie, zamiast pierwszego muśnięcia).
  - **Odbiór:** Pojedynczy impuls `wheel(-10)` lub lekkie odbicie na `scrollY = 0` pozostawia stronę stabilnie na `0 px`; wyraźne, celowe przewijanie w górę płynnie zawija do CRT.

- [x] **`FIX-18` [P1] [AGY] Przeciąganie suwaka `.tt-track` w sekcji Merch kręci pudełkiem 3D DVD**
  - **Pliki:** `src/story/studio/InvertedShowroom.jsx:115`
  - **Problem:** Guard ignorujący interakcje UI podczas łapania pudełka sprawdza nieistniejące już klasy `.story-merch-dock, .tape-timeline` zamiast aktualnych `.merch-bar, .tt-desk, .tt-track, .tt-mob`. Chwycenie suwaka po prawej stronie w S7 uruchamia `merchDrag.active`, obraca pudełko o ~55° i wyłącza lupę.
  - **Propozycja naprawy:** Zaktualizować selektor wykluczeń w `InvertedShowroom.jsx:115` do wszystkich nakładek UI (`.merch-bar, .tt-desk, .tt-track, .tt-mob, .header-container, .wave-menu, button, a, [role="slider"]`) lub sprawdzać, czy kliknięcie trafiło bezpośrednio w `<canvas>` / główną strefę sceny.
  - **Odbiór:** Przeciąganie `.tt-track` na `1470.8 vh` przewija wyłącznie stronę, kąt obrotu pudełka DVD pozostaje niezmieniony (`Δrot = 0°`).

- [x] **`FIX-19` [P2] [AGY] Połykanie szybkich kliknięć podczas `TapeSeek` i obejście z `WaveMenu`**
  - **Pliki:** `src/lib/tapeSeek.js:30,42`, `src/components/TapeTimeline/TapeTimeline.jsx:436`, `src/components/WaveMenu/WaveMenu.jsx:219`
  - **Problem:** Podczas aktywnego `TapeSeek` (`busy = true`) kolejne szybkie kliknięcia na inne rozdziały w `.tt-desk` są po cichu ignorowane (użytkownik ląduje na pierwszym klikniętym rozdziale). Z kolei otwarcie `WaveMenu` i kliknięcie rozdziału omija `isSeeking()`, wykonując skok pod animacją zakłóceń.
  - **Propozycja naprawy:** Zamiast ignorować nowe kliknięcie przy `busy = true`, nadpisywać docelowy punkt (`pendingTarget`) lub przerywać bieżący seek i kierować go na ostatni wybrany rozdział; zsynchronizować skoki z `WaveMenu` z `tapeSeek`.
  - **Odbiór:** Szybka seria klików `Singiel → Merch → Start` (co `150 ms`) zawsze kończy się na ostatnio klikniętym rozdziale (`Start / 0 vh`).

---

### EPIK 4: Silnik Audio i Spatial Audio

- [x] **`FIX-20` [P0/P1] [GPT] `Mute → Unmute` (`M → M`) przy otwartym albumie puszcza snippet z Wieży zamiast wybranego utworu**
  - **Pliki:** `src/audio/engine.js:930-950`, `src/story/overlays/AlbumScene.jsx:85-110`
  - **Problem:** W `engine.js:937` funkcja `setOn(false)` bezwarunkowo ustawia `E.albumOpen = false` i czyści aktywny utwór. Reactowy stan `AlbumScene` nadal jest otwarty, a jego `useEffect` odsłuchu nie odpala ponownie, bo indeks utworu się nie zmienił. Po `M → M` `scrollDriver` traktuje Wieżę jako aktywną i puszcza `nowa-fala-a.webm`, mimo że beczka wskazuje inny utwór (albo ukryty utwór).
  - **Propozycja naprawy:**
    1. Oddzielić stan UI (`E.albumOpen` oraz `E.selectedTrack = { albumId, trackIdx }`) od stanu globalnego wyciszenia (`E.on`) — `setOn(false)` NIE może zerować `E.albumOpen` ani kasować zapamiętanego celu utworu!
    2. W `setOn(true)` sprawdzać `E.albumOpen`: jeśli album jest otwarty, przywrócić filtr `album` (`1600 Hz`), utrzymać wyciszenie snippetu Wieży i wznowić odsłuch `E.selectedTrack` (lub pozostać w ciszy dla utworu ukrytego).
  - **Odbiór:** W `NOWA FALA` zatrzymać beczkę na utworze #4 → `M` → odczekać `1 s` → `M`: wznawia się wyłącznie utwór #4 (zero żądań `nowa-fala-a.webm`). Na ukrytym utworze `Lost Media` `M → M` pozostaje ciche.

- [ ] **`FIX-21` [P1] [AGY] Brakujący plik audio utworu nr 19 (`Hollywood`) w albumie `NOWA FALA`**
  - **Pliki:** `src/data/albums.js:35`, `public/audio/tracks/manifest.json:178-197`, `public/audio/tracks/nowa-fala/`, `scripts/audio/prepare-tracks.mjs`
  - **Problem:** Utwór 19 (`index 18`, `Hollywood (feat. Young Jacob, Raff J.R)`) istnieje na liście w `albums.js`, ale brakuje go w `manifest.json` (przeskok z `17` na `19`) i na dysku → odsłuch kończy się całkowitą ciszą. *(Zweryfikowano przez iTunes API: wydanie streamingowe Apple Music `1316959644` ma tylko 19 utworów i nie zawiera `Hollywood`.)*
  - **Propozycja naprawy:** Wrzucić lokalny master/plik audio do `art/audio/raw/nowa-fala/18.wav` i odpalić `node scripts/audio/prepare-tracks.mjs` (wygeneruje `18.webm`/`18.m4a` i dopisze do `manifest.json`).
  - **Odbiór:** Odsłuch wszystkich 20/20 pozycji `NOWA FALA` (w tym `19. Hollywood`) ładuje i odtwarza właściwy plik audio bez ciszy.

- [x] **`FIX-22` [P1] [AGY] Spadek głośności `bed-hero` do zera na szwie pętli (`1895..1899.9 vh`)**
  - **Pliki:** `src/story/spatialBridge.js:83-89`, `src/audio/scrollDriver.js:29,82`
  - **Problem:** `spatialBridge.js` zmienia `room` z `'crt'` na `'tiled'` przy `ECHO.land = 1895 vh`, natomiast `scrollDriver.js` zawija `audioVh` dopiero przy `ECHO.loop = 1900 vh`. W przedziale `1895..1899.9 vh` warunek `afterBurstOff` zeruje `bed-hero` (`gT = 0`, głośność spada do `0.02`), a przy `1900 vh` gwałtownie wraca na `0.48`.
  - **Propozycja naprawy:** Zsynchronizować próg przełączenia pokoju i zawijania `audioVh` (np. przełączać `'tiled'` przy `1900 vh` albo w `scrollDriver.js` traktować `vh >= ECHO.land` jako początek pętli dla `bed-hero`, wyłączając dla niego `afterBurstOff`).
  - **Odbiór:** Powolny przejazd i postój na `1893 → 1897 → 1901 vh` utrzymuje płynny `gainTarget ≈ 0.48` bez spadku do `0`.

- [x] **`FIX-23` [P2] [OBA] Pusty stub `cue('dvd-action')` i brak `data-sfx="off"` na przyciskach Merch**
  - **Pliki:** `src/audio/engine.js:758-759`, `src/story/overlays/MerchOverlay.jsx:89,104`
  - **Problem:** Kliknięcie `Obróć` / `Otwórz` wywołuje `cue('dvd-action')`, które ma pusty `case 'dvd-action': break;`, więc gra wyłącznie generyczny `ui-click` z DOM.
  - **Propozycja naprawy:** Dodać dedykowany, taktylny dźwięk plastikowego pudełka / zawiasu (próbka albo subtelna synteza w `synth.js`) pod `dvd-action` (osobna wariacja dla `flip` i `open`/`close`) oraz dodać `data-sfx="off"` na `.merch-btn`, żeby nie dublować z generycznym klikiem.
  - **Odbiór:** Kliknięcie `Obróć` i `Otwórz` w S7 daje distinct, satysfakcjonujący dźwięk fizycznego pudełka bez dublowania z `ui-click`.

- [x] **`FIX-24` [P2] [GPT] Brak cue audio dla lasera w Klinice (`890–940 vh`) oraz martwe stuby `seek-rate` i `synth.hover()`**
  - **Pliki:** `src/audio/soundMap.js`, `src/audio/synth.js:87`, `src/audio/engine.js:701`
  - **Problem:** Wizualny skan lasera (`890–940 vh`) nie ma własnego zdarzenia dźwiękowego w `SOUNDS`; ponadto `seek-rate` i `synth.hover()` to puste wywołania.
  - **Propozycja naprawy:** Dodać delikatny przestrzenny sweep/hum skanowania lasera na przejściu `890–940 vh` (z odpowiednią histerezą w oba kierunki) oraz posprzątać lub zaimplementować subtelny `seek-rate` podczas szybkiego przewijania taśmy.
  - **Odbiór:** Przejście przez laser skanujący w Klinice ma spójny akcent audio z kotwicą 3D; brak zbędnych pustych stubów w silniku audio.

- [x] **`FIX-25` [P2] [OBA] Zależne od FPS wygaszanie cichych bedów (`180` ticków) i nakładanie ogona `lost-media-teaser` z `bed-clinic`**
  - **Pliki:** `src/audio/engine.js` (licznik cichych klatek `<audio>`), `src/audio/scrollDriver.js`
  - **Problem:** Pauzowanie nieużywanych elementów `<audio>` po `180` tickach trwa `1.25 s` na monitorze 144 Hz, ale aż `3.0 s` na 60 Hz (i jeszcze dłużej przy spadkach FPS). Dodatkowo przy wolnym przejściu `810 → 816 vh` ogon `lost-media-teaser` nakłada się przez ~1.5 s z `bed-clinic`.
  - **Propozycja naprawy:** Zamienić licznik klatek `180` na czas rzeczywisty `dt` (np. `silentTime >= 1.5` s) i skrócić delikatnie `tau` wygaszania snippetu `lost-media-teaser` przy przekraczaniu progu wejścia do Kliniki.
  - **Odbiór:** Czas auto-pauzy jest identyczny na 60 Hz i 144 Hz; czystsze przejście akustyczne Wieża → Klinika.

---

### EPIK 5: WebGL, Render Pipeline, Context Recovery i Higiena Wydajności

- [x] **`FIX-26` [P1] [GPT] 5× błędy WebGL `GL_INVALID_OPERATION` (feedback loop framebuffer ↔ tekstura) podczas szybkich skoków**
  - **Pliki:** `src/story/Compositor.jsx:638-646`, `src/story/studio/Studio.jsx:1216`
  - **Problem:** W trybie `tvMode && chan < 0.5` `Compositor` binduje `targets.worldRT` jako aktywny render target i renderuje `s.studio.scene`. Wewnątrz tej sceny materiał soczewki okularów ma podpięty `lu.tWorld.value = s.worldTex` (= `targets.worldRT.texture`). Gdy podczas szybkiego flicku/skoku soczewka znajdzie się w draw callu, WebGL zgłasza `GL_INVALID_OPERATION: Feedback loop formed between Framebuffer and active Texture`.
  - **Propozycja naprawy:** Przed `gl.render(s.studio.scene, s.studio.camera)` do `targets.worldRT` (lub zawsze, gdy `s.tvOn` / `tvMode` jest aktywne) odpiąć `targets.worldRT.texture` od materiału soczewki (np. `lu.tWorld.value = media.fallback` i/lub `lensMesh.visible = false` kiedy soczewka nie jest w kadrze TV).
  - **Odbiór:** Agresywny flick `0% → 100% → 0%` + losowe skoki z menu dają dokładnie **0** ostrzeżeń `GL_INVALID_OPERATION` w konsoli.

- [x] **`FIX-27` [P1] [AGY] Zepsute odzyskiwanie WebGL po `webglcontextlost`**
  - **Pliki:** `src/story/StoryCanvas.jsx:89-136`
  - **Problem:** Po evencie `webglcontextlost` stan `contextLost = true` odmontowuje komponent `<Canvas>`, co niszczy element `<canvas>` wraz z listenerem `webglcontextrestored`. Kontekst nie ma szans się odzyskać — użytkownik zostaje na stałe na ekranie błędu aż do odświeżenia strony.
  - **Propozycja naprawy:** Nie odmontowywać `<Canvas>` przy `contextLost` — zamiast tego ukrywać go wizualnie przez CSS (`visibility: hidden` / nakładka fallbacku nad `<Canvas>`), zachować `<canvas>` w DOM i wywołać `e.preventDefault()` w `webglcontextlost`, aby `webglcontextrestored` mogło ponownie podnieść scenę (plus przycisk „Odśwież” jako ostateczność).
  - **Odbiór:** Symulacja `WEBGL_lose_context` (`loseContext()` → po `500 ms` `restoreContext()`) pokazuje fallback, a następnie płynnie przywraca renderowanie 3D bez F5.

- [x] **`FIX-28` [P1] [AGY] Brak sprawdzenia wsparcia `HalfFloatType` FBO + nieanulowany przez 90 s `startTextureTrickle`**
  - **Pliki:** `src/story/Compositor.jsx:97-110, 167`, `src/story/studio/particleSim.js:424-429`
  - **Problem:** (1) `HalfFloatType` dla render targetów nie sprawdza rozszerzeń (`EXT_color_buffer_half_float` / WebGL2 `EXT_color_buffer_float`) ani nie ma fallbacku na `UnsignedByteType` (ryzyko czarnego ekranu na starszych mobilnych GPU). (2) `startTextureTrickle` uruchamia timery przez 90 s bez zwrócenia funkcji cleanup przy odmontowaniu `Compositor`.
  - **Propozycja naprawy:** Dodać helper sprawdzający renderowalność `HalfFloatType` (z bezpiecznym fallbackiem) oraz zwrócić funkcję `cancel()` ze `startTextureTrickle` i wywołać ją w cleanupie `useEffect`.
  - **Odbiór:** Czyste odmontowanie bez wyciekających timerów; bezpieczny fallback FBO przy braku wsparcia float render targets.

- [x] **`FIX-29` [P2] [AGY] Rzadkie obcięcie prawej krawędzi renderu WebGL (~122–144 px czarny pas) po wieloalbumowej sesji S5 → S6**
  - **Pliki:** `src/story/Compositor.jsx`, `src/story/StoryCanvas.jsx`, `src/story/overlays/AlbumScene.jsx`
  - **Problem:** W długiej sesji otwierania/zamykania wszystkich 5 albumów i przejściu do `860 vh` zaobserwowano czarny pas po prawej stronie canvasu (~122–144 px przy `1440 px` DOM), prawdopodobnie związany ze zmianą DPR/rozmiaru bufora `AdaptiveQuality` (`0.85×` z `1440` ≈ `1224 px`, różnica `216 px`) lub niezsynchronizowanym `uRes`/viewportem po zmianie rozdzielczości RT!
  - **Propozycja naprawy:** Zweryfikować wszystkie `gl.setViewport`, `gl.setScissor`, `targets.*RT.setSize()` i `uRes` w `Compositor.jsx` podczas zmiany `dpr` w `AdaptiveQuality` (szczególnie gdy `gl.getDrawingBufferSize()` zmienia się między klatkami). Zobacz: `1440 * 0.9 = 1296` (różnica **144 px**!) — to niemal na 100% niedopasowanie viewportu/RT po jednym kroku `AdaptiveQuality`!
  - **Odbiór:** Wymuszenie obniżenia i podniesienia jakości w `AdaptiveQuality` (np. throttling CPU 6×) w każdej sekcji S1–S8 nigdy nie powoduje czarnego paska ani przesunięcia obrazu na krawędzi.

- [x] **`FIX-30` [P2] [AGY] Rekompilacja 6 `ShaderMaterial`ów przy zmianie języka w `LostMediaBox`**
  - **Pliki:** `src/story/studio/LostMediaBox.jsx:367-413`
  - **Problem:** Zmiana `PL ↔ ENG` przebudowuje tablicę `mats` i kompiluje ponownie 6 materiałów shaderowych zamiast podmienić samą teksturę.
  - **Propozycja naprawy:** Zmemoizować `ShaderMaterial` niezależnie od języka, a w `useEffect([lang])` aktualizować wyłącznie `mat.uniforms.tMap.value = newTex` (z poprawnym `dispose()` starej tekstury canvas).
  - **Odbiór:** Zmiana języka w sekcji Merch nie wywołuje żadnych nowych kompilacji shaderów i nie powoduje spadku klatek.

- [x] **`FIX-31` [P2] [AGY] Layout thrashing w rAF beczki (`offsetHeight`/`offsetTop`) + wyciek GPU `clinic.label`**
  - **Pliki:** `src/story/overlays/AlbumScene.jsx:128,139-142`, `src/story/studio/Clinic.jsx:238`
  - **Problem:** Pętla `requestAnimationFrame` w `AlbumScene` odczytuje `offsetHeight` i `offsetTop` w każdej klatce (wymuszając reflow), a `clinic.label` (`NowafalaCover`) nie jest zwalniany w `dispose()`.
  - **Propozycja naprawy:** Zcache'ować wymiary kontenera i pozycji wierszy w `AlbumScene` i odświeżać je tylko przez `ResizeObserver` / przy zmianie albumu; dodać `clinic.label?.dispose()` (geometria/materiał/tekstura) w cleanupie `Clinic.jsx`.
  - **Odbiór:** 0 wymuszonych reflow w profilu Performance podczas kręcenia beczką; brak wycieku obiektów GPU przy unmountcie.

- [x] **`FIX-49` [P1] [AGY — regresja z optki Claude `f70852f` / `97aa366`] Pętla bezczynnej rekompilacji `gl.compileAsync` na Bramce Dźwiękowej + uwaga iOS Safari `setTimeout`**
  - **Pliki:** `src/story/Compositor.jsx:557-578`, `src/audio/sound.js:100`
  - **Problem:** W `Compositor.jsx:560` warunek `if (!BC.busy)` nie sprawdza `(!BC.clean || n !== BC.n)`, więc gdy użytkownik czeka na Bramce Dźwiękowej (`!s.heroStart`), każda klatka rAF (60–144×/s) wywołuje od nowa 3× `gl.compileAsync`, 3× przełącza render target i alokuje `Promise.all` (brak też guarda `gl.compileAsync?.`). Dodatkowo w `sound.js:100` `setTimeout(..., 0)` przed `setOn(true)` może na iOS Safari stracić gest użytkownika dla `<audio>.play()` (`bed-hero`).
  - **Propozycja naprawy:** Dodać warunek `if (!BC.busy && (!BC.clean || n !== BC.n))` + sprawdzenie `if (gl.compileAsync)` w `Compositor.jsx:560`; w `sound.js:100` uruchamiać `m.setOn(true, { instant: true })` bezpośrednio po `loadEngine()` (albo synchronicznie jeśli `engine` jest już załadowany przez `prefetchEngine()`).
  - **Odbiór:** Po zakończeniu wstępnej kompilacji na Bramce Dźwiękowej `gl.compileAsync` nie odpala się ponownie aż do zmiany liczby meshy.

---

### EPIK 6: Wizualia, Typografia, Art Direction i Mikro-interakcje Sekcji

- [x] **`FIX-32` [P1] [OBA] S5 Wieża (`490..810 vh`): taśma 3D przecina kolumnę lat + wizualny tłok w ruchu**
  - **Pliki:** `src/story/tower/Tower.jsx`, `src/story/overlays/AlbumsOverlay.jsx`, `src/story/StorySection.css`
  - **Problem:** Na punktach postoju (`490 vh` itp.) 3D wstęga z nazwami albumów przechodzi wizualnie bezpośrednio przez kolumnę lat (`2018`, `2019`, `2021`, `wkrótce`) na lewym indeksie (`x ≈ 550..594 px`), a podczas obrotu duży split-flap, lista i okładka konkurują o uwagę.
  - **Propozycja naprawy:** Odsunąć lewą listę/zmniejszyć jej szerokość albo przyciemnić/przygasić wstęgę 3D po lewej stronie ekranu (np. delikatny gradientowy scrim za `.story-albums-list` lub korekta kąta/promienia wstęgi w `Tower.jsx`), a w trakcie ruchu lekko wyciszać kontrast drugorzędnych elementów.
  - **Odbiór:** Lata wydania na lewej liście są w 100% czytelne na wszystkich 5 przystankach Wieży bez przecinania jasnymi literami z tła 3D.

- [x] **`FIX-33` [P1] [OBA] S6 O mnie / Klinika (`974, 1060, 1140 vh`): zbyt ciemny tekst `scrubText` na punktach snapu**
  - **Pliki:** `src/story/overlays/AboutOverlay.jsx`, `src/lib/scrubText.js` (lub funkcja podświetlania słów), `src/story/StorySection.css`
  - **Problem:** W dokładnych punktach zatrzymania snapu `scrubText` zostawia 40–60% akapitu w ciemnym `#444..#666` nad jasną cyjanową podłogą kliniki, przez co biografia wygląda na niedoświetloną i nieczytelną.
  - **Propozycja naprawy:** Dobrać zakres progresu `scrubText` tak, aby w każdym docelowym punkcie snapu (`974`, `1060`, `1140 vh`) aktualny akapit osiągał **100% pełnej jasności/czytelności**, a nieaktywne słowa miały wyższy minimalny kontrast (lub subtelny podkład).
  - **Odbiór:** Na wszystkich trzech przystankach snapu S6 100% aktywnego akapitu ma pełny kontrast i jest natychmiast czytelne bez konieczności mikrodopasowywania scrolla.

- [x] **`FIX-34` [P1] [OBA] S7 Merch: przeciąganie pudełka DVD zaznacza natywnie tekst w `.merch-bar`**
  - **Pliki:** `src/story/StorySection.css`, `src/story/studio/InvertedShowroom.jsx:113-121`
  - **Problem:** Obrót pudełka myszą o 360° podświetla na niebiesko napisy i przyciski w HUD (`w grudniu.`, `Obróć`, `Otwórz`, `59 zł`).
  - **Propozycja naprawy:** Dodać `user-select: none; -webkit-user-select: none;` na `.story-merch` / `.merch-bar` (a podczas aktywnego `merchDrag.active` także klasę pomocniczą na `body` + `e.preventDefault()` na `pointerdown` na canvasie).
  - **Odbiór:** Przeciąganie pudełka w dowolnym kierunku (w tym przez obszar dolnego paska) nigdy nie zaznacza żadnego tekstu DOM.

- [x] **`FIX-35` [P1] [AGY] S6 Klinika: brak resetu kursora przy `mouseleave` (cząsteczki i kamera zamrożone na krawędzi)**
  - **Pliki:** `src/story/StoryDirector.jsx:70-75`, `src/story/studio/Studio.jsx:663-680`
  - **Problem:** Wyjechanie kursorem poza okno przeglądarki zostawia ostatnie współrzędne na krawędzi viewportu — odpychanie cząsteczek (`pushAmp = 0.28`) i pochylenie kamery pozostają aktywne w nieskończoność.
  - **Propozycja naprawy:** Dodać listener `mouseleave` na `document.documentElement` (i `blur` na `window`), który płynnie zeruje siłę odpychania cząsteczek (`pointerSeen = false` / wygasza `pushAmp` do `0`) i centruje parallax kamery do `(0, 0)`.
  - **Odbiór:** Po wyjechaniu kursorem poza okno chmura cząsteczek wraca do pełnego, niezaburzonego kształtu, a kamera wraca do centrum.

- [x] **`FIX-36` [P2] [OBA] S1 Hero (`0 vh`): kolizja `SHOP ↗` / `DŹWIĘK` z białą nogą litery `N` w `YOUNG`**
  - **Pliki:** `src/components/Header/Header.css`, `src/story/hero/` (układ napisu lub marginesy headera)
  - **Problem:** Na `1440×900` (i `844×390`) małe przyciski `SHOP ↗` i `DŹWIĘK`/`SOUND` wchodzą na jasny trzon litery `N`, tworząc tłok i spadek czytelności.
  - **Propozycja naprawy:** Delikatnie obniżyć/zmniejszyć górny margines wielkiego tytułu Hero o 12–24 px albo dodać subtelny, spójny z estetyką ciemny pill/scrim pod `.header-actions` w strefie Hero.
  - **Odbiór:** Przyciski w prawym górnym rogu mają czysty oddech i wysoki kontrast na wszystkich rozdzielczościach.

- [x] **`FIX-37` [P2] [OBA] S3 Singiel (`202–225 vh`): kontur `RA2EM` i linki streamingowe na jasnych odłamkach**
  - **Pliki:** `src/story/StorySection.css`, `src/story/overlays/SingleOverlay.jsx`
  - **Problem:** Kontur `RA2EM` miejscami ginie na krawędzi okładki i na jasnym gruzie, a białe linki streamingowe i kredyty pływają bez podkładu nad jasnymi fragmentami sceny.
  - **Propozycja naprawy:** Dodać subtelny radialny/liniowy scrim (ciemną poświatę `rgba(8,10,12,0.55)`) za prawą kolumną linków/kredytów oraz wzmocnić lekko czytelność konturu/cienia napisu `RA2EM`.
  - **Odbiór:** Linki platform, metadane i tytuł `RA2EM` są wyraźne niezależnie od obrotu odłamków w tle.

- [x] **`FIX-38` [P2] [OBA] S7 Lupa optyczna: nieskorygowana aspektowo aberracja chromatyczna pogarszająca czytelność druku**
  - **Pliki:** `src/story/hero/heroShaders.js:526-531`
  - **Problem:** Wektor dyspersji RGB (`rDir`) nie koryguje proporcji viewportu (`aspect`), więc na 16:9 rozszczepienie poziome jest `1.78×` szersze niż pionowe — przy drobnym nadruku na tyle DVD aberracja bardziej utrudnia czytanie niż powiększenie je poprawia.
  - **Propozycja naprawy:** Podzielić składową X wektora dyspersji przez `aspect` (tak, aby rozszczepienie było izotropowe) i zmniejszyć delikatnie amplitudę aberracji w samym środku soczewki (zostawiając ją mocniejszą przy samej krawędzi szkła, jak w prawdziwej optyce).
  - **Odbiór:** Środek lupy daje krystalicznie ostry, powiększony druk; aberracja barwna zdobi krawędzie soczewki i jest symetryczna w obu osiach.

- [x] **`FIX-39` [P2] [GPT] Przelot HUD-u Merch widoczny przez klatkę nad obrazem Kliniki przy szybkim scrollu**
  - **Pliki:** `src/story/overlays/MerchOverlay.jsx`, `src/story/StoryDirector.jsx`
  - **Problem:** W szybkim przebiegu zaobserwowano pojedynczą klatkę, w której DOM HUD Merch pojawił się jeszcze nad obrazem 3D Kliniki.
  - **Propozycja naprawy:** Zawęzić próg pojawiania się `.story-merch` tak, aby `opacity > 0` zaczynało się dopiero po faktycznym wejściu kamery w przestrzeń `InvertedShowroom` (zamiast przed szwem przejścia).
  - **Odbiór:** W szybkim i wolnym przejeździe HUD Merch nigdy nie pojawia się nad tłem Kliniki.

- [ ] **`FIX-40` [P2] [AGY] Projekcja szkła CRT w `TvRoom.jsx` ignoruje wybrzuszenie `BULGE = 0.018m`**
  - **Pliki:** `src/story/tv/TvRoom.jsx:642-648`
  - **Problem:** Hit-test rzutuje 4 płaskie narożniki szkła zamiast uwzględnić wypukłość `BULGE = 0.018m`, co wprowadza teoretyczne odchylenie ~1.3–2.4% bliżej środka ekranu.
  - **Propozycja naprawy:** Uwzględnić krzywą wybrzuszenia w mapowaniu UV ekranu CRT (lub użyć raycastingu przeciwko realnej wypukłej geometrii `tvGlass`).
  - **Odbiór:** 100% precyzji hit-testu na całej powierzchni szkła CRT (środek i narożniki) przy każdej proporcji ekranu.

---

### EPIK 7: Mobile Portrait (`390×844`) i Mobile Landscape (`844×390`)

- [x] **`FIX-41` [P1] [AGY] Mobile Landscape (`844×390`): ucięta beczka tracklisty `AlbumScene`**
  - **Pliki:** `src/story/overlays/AlbumScene.jsx`, `src/story/StorySection.css`
  - **Problem:** Przy wysokości viewportu `390 px` otwarta beczka `AlbumScene` ucina utwór `04` i wypycha `05..20` pod dolny pasek `.tt-mob` i poza ekran (`y: 411..912 px > 390 px`).
  - **Propozycja naprawy:** Dodać reguły `@media (max-height: 500px)` dla `AlbumScene`: zmniejszyć padding górny/dolny, zastosować kompaktowy układ dwukolumnowy (okładka/nagłówek po lewej, pełna wysokość beczki z mniejszym rozstawem wierszy po prawej) oraz ukryć lub odsunąć `.tt-mob` gdy `AlbumScene` jest otwarty.
  - **Odbiór:** Na `844×390` aktywny utwór i sąsiednie pozycje beczki są w pełni widoczne, przewijalne dotykiem i nie wchodzą pod pasek nawigacji.

- [x] **`FIX-42` [P1] [OBA] Mobile Landscape (`844×390`): mikroskopijny ~6px Teletekst CRT (`40×22`)**
  - **Pliki:** `src/story/tv/teletext.js:36-98`, `src/story/tv/TvRoom.jsx`
  - **Problem:** Ponieważ `844 / 390 = 2.16 >= 0.9`, `teletext.js` wybiera gęsty layout desktopowy `40×22` w okienku ekranu o wysokości ~170 px — tekst ma ok. 6 px i nie da się go odczytać ani trafić palcem (`COPY`, linki).
  - **Propozycja naprawy:** Zmienić warunek wyboru kompaktowej siatki `24×18` z samego `aspect < 0.9` na `aspect < 0.9 || viewportHeight < 520` (oraz zbliżyć delikatnie kamerę TV w `TvRoom.jsx` przy niskim ekranie landscape, aby ekran CRT wypełniał większą część wysokości).
  - **Odbiór:** Na `844×390` oba adresy mailowe, `COPY` i linki są wyraźnie czytelne i mają komfortową strefę dotykową.

- [x] **`FIX-43` [P2] [AGY] Mobile Portrait (`390×844`): ciasny `[KOPIUJ]` przy ramce CRT i słaby kontrast `06 / 06`**
  - **Pliki:** `src/story/tv/teletext.js:82-84`, `src/components/TapeTimeline/TapeTimeline.css`
  - **Problem:** W trybie `24×18` etykieta `[KOPIUJ]` dotyka prawej krawędzi ekranu CRT, a licznik `06 / 06` traci kontrast na tle jasnoniebieskiej poświaty obudowy telewizora.
  - **Propozycja naprawy:** Dodać 1 kolumnę marginesu po prawej w siatce `24×18` (np. skrócić padding lub szerokość przed `[KOPIUJ]`) i dodać delikatny cień / ciemniejszy kontener pod wskaźnikiem `06 / 06` na mobile.
  - **Odbiór:** Wyraźny odstęp między `[KOPIUJ]` a ramką CRT oraz czytelny wskaźnik rozdziału na `390×844`.

---

### EPIK 8: i18n (`/pl` vs `/eng`), SEO/Open Graph, Strona 404 i Spójność Treści

- [x] **`FIX-44` [P1] [OBA] Pełne międzynarodowe SEO, Open Graph, JSON-LD i `<noscript>` dla `/eng`**
  - **Pliki:** `index.html:19-65, 621-674`, `src/i18n/LanguageContext.jsx:73-80`, `worker/index.js`
  - **Problem:** Surowy HTML oraz zhydrowany DOM dla `/eng` nadal mają `<link rel="canonical" href=".../pl">`, polskie `og:title`, `og:description`, `og:locale="pl_PL"`, `og:url="/"`, polskie `twitter:*`, JSON-LD `pl-PL` oraz wyłącznie polski fallback `<noscript>` / `.seo-fallback`.
  - **Propozycja naprawy:**
    1. W `worker/index.js` użyć Cloudflare `HTMLRewriter` (lub serwować osobny `index.eng.html` zbudowany przez Vite) tak, aby dla `/eng` już **pierwsza odpowiedź HTTP (bez JS!)** miała angielskie `<html lang="en">`, `canonical` → `https://youngmulti.itomdev.com/eng`, `hreflang` (`pl`, `en`, `x-default`), angielskie `og:*` (`og:locale="en_US"`), `twitter:*`, JSON-LD `en` oraz angielski `<noscript>`/`.seo-fallback`.
    2. W `LanguageContext.jsx` przy zmianie języka w locie aktualizować również `canonical`, `og:title`, `og:description`, `og:locale`, `og:url`.
  - **Odbiór:** `curl https://youngmulti.itomdev.com/eng` oraz widok `/eng` z wyłączonym JS pokazują w 100% angielskie metadane, `canonical /eng` i angielską treść fallbacku.

- [x] **`FIX-45` [P1] [OBA] Tekstura tylnej okładki DVD (`lost-media-dvd-back.webp`), książeczka i rozbieżność tracklisty** *(książeczka w 100% zlokalizowana PL/ENG + dodany `14 AK47` zgodnie z oryginalnym tyłem płyty; oryginalny artwork tylnej okładki pozostawiony autentyczny)*
  - **Pliki:** `public/studio/lost-media-dvd-back.webp`, `src/story/studio/LostMediaBox.jsx:151-163`, `src/data/albums.js`
  - **Problem:**
    1. W trybie `/eng` tył pudełka DVD pokazuje polski blok prawny (`"Wszystkie prawa zastrzeżone..."`, `"Dystrybucja MYMUSIC SPÓŁKA KOMANDYTOWA..."`).
    2. Pod lupą widać oczywiste placeholdery: kod kreskowy **`0 12345 67890 5`** i dziwny boilerplate **`"WARNING! Your package can hold up to 50 GB... lostmedia.co"`**.
    3. W trybie `/pl` książeczka wewnątrz pudełka ma zakodowane po angielsku `MEMORIES AND EMOTIONS`, `! WARNING`, `CONSULT A DOCTOR, MR. [REDACTED]`.
    4. Tył pudełka ma pozycję `14. AK47`, której brak w książeczce i cyfrowej trackliście bez żadnego komentarza.
  - **Propozycja naprawy:**
    1. Przygotować czysty wariant tylnej okładki bez placeholderowego barcode'u `0 12345 67890 5` i bez `"50 GB / lostmedia.co"` (zastąpić realistycznym numerem katalogowym np. `YFL-LM-2026` i spójnym opisem koncepcyjnym) oraz wersję EN (albo renderować blok prawny/tracklistę dynamicznie w `CanvasTexture` zależnie od `lang`).
    2. Zlokalizować nagłówki i ostrzeżenie w książeczce dla `/pl` w `LostMediaBox.jsx:151-163`.
    3. Wyrównać tracklistę między tyłem pudełka, książeczką i `albums.js` (albo świadomie oznaczyć bonus/redacted spójnie w obu miejscach).
  - **Odbiór:** Inspekcja lupy na obu stronach i wnętrzu pudełka w `/pl` i `/eng` — zero placeholderów, zero pomieszanych języków, 100% spójna tracklista.

- [x] **`FIX-46` [P1] [OBA] Strona 404: prawdziwy status HTTP `404`, synchronizacja URL przy zmianie języka, spójność ditheru i `<ErrorBoundary>`**
  - **Pliki:** `worker/index.js`, `wrangler.jsonc:12-13`, `src/components/NotFound/NotFound.jsx:105-108, 504, 595`
  - **Problem:** (1) Nieznane ścieżki `/pl/test-404` i `/eng/test-404` zwracają HTTP `200` (soft-404). (2) Przełączenie języka na ekranie 404 zmienia napisy i `<title>`, ale zostawia stary prefiks URL (`/eng/test-404` z polską treścią) oraz stare `description`/OG. (3) `NotFound` ma inny 6-stopniowy RGB dither (bez bloom/vignette) i nie jest owinięty w `<ErrorBoundary>`.
  - **Propozycja naprawy:**
    1. W `worker/index.js` rozpoznawać nieznane ścieżki (poza `/`, `/pl`, `/eng`, `/en` i zasobami statycznymi) i zwracać dokument SPA z rzeczywistym statusem **`HTTP 404`** oraz `<meta name="robots" content="noindex">`.
    2. W `NotFound.jsx:504` przy zmianie języka aktualizować prefiks ścieżki (`history.replaceState` między `/pl/...` a `/eng/...`) oraz `meta[name="description"]`.
    3. Dodać `<ErrorBoundary>` nad `NotFound` i zbliżyć jego post-processing ditheru do głównej sceny S8.
  - **Odbiór:** `curl -I /eng/test-404` zwraca `HTTP 404`; przełączenie języka na 404 aktualizuje URL, `<html lang>`, `<title>` i treść CRT.

- [x] **`FIX-47` [P1/P2] [GPT] S3 Singiel: `Spotify` i `Tidal` prowadzą na ten sam ogólny smartlink**
  - **Pliki:** `src/data/release.js:18-28`
  - **Problem:** Oba przyciski (`Spotify` i `Tidal`) mają URL `https://yfl.lnk.to/ZAKAZDYMRA2EM`, przez co kliknięcie np. „Spotify” nie otwiera Spotify tylko pośrednią stronę wyboru platformy.
  - **Propozycja naprawy:** Wpisać bezpośrednie adresy Spotify (`open.spotify.com/...`) i Tidal (`tidal.com/...`) dla singla `Za Każdym Ra2em` — lub jeśli brak bezpośredniego linku, zostawić jeden uczciwy przycisk `Posłuchaj / Smartlink ↗` obok bezpośrednich linków (YouTube, Apple Music, YT Music).
  - **Odbiór:** Każdy przycisk nazwany nazwą platformy kieruje bezpośrednio do tej konkretnej platformy.

- [x] **`FIX-48` [P2] [OBA] Polish treściowy i drobiazgi UX (nagłówek PL `SHOP`, disclaimer fanowski, treść S6, CRT easter-egg)**
  - **Pliki:** `src/i18n/translations.js`, `src/components/Header/`, `src/story/overlays/MerchOverlay.jsx`, `src/story/overlays/AboutOverlay.jsx`, `src/story/tv/teletext.js`
  - **Problem:**
    1. W polskim interfejsie przycisk w nagłówku nosi etykietę `SHOP ↗` zamiast `SKLEP ↗` (podczas gdy na CRT jest już `SKLEP`).
    2. Informacja o nieoficjalnym/fanowskim charakterze projektu (i koncepcyjnej cenie `59 PLN`) jest praktycznie niewidoczna poza metadanymi/fallbackiem.
    3. Sekcja S6 O mnie ma tylko 3 bardzo krótkie akapity na długą sekwencję Kliniki.
    4. Ekran CRT (oprócz kontaktu) nie nagradza ciekawości dodatkowymi stronami Teletekstu.
  - **Propozycja naprawy:**
    1. Ujednolicić `SKLEP ↗` w `/pl` i `SHOP ↗` w `/eng` (albo świadomie zostawić stylizację, jeśli jest zamierzona).
    2. Dodać dyskretną, stylową notę `UNOFFICIAL FAN TRIBUTE / CONCEPT` w stopce menu / przy karcie Merch (żeby juror nie szukał realnego checkoutu pod `59 PLN`).
    3. *(Opcjonalnie pod SOTM)* Rozbudować lekko warstwę narracyjną/daty w S6 i dodać np. 1–2 interaktywne podstrony Teletekstu na CRT (np. `P200` dyskografia / `P300` credits & tech stack).
  - **Odbiór:** Spójny język wszystkich etykiet UI, jasny kontekst projektu dla zagranicznego jurora Awwwards.

---

## CZĘŚĆ 2: REKOMENDOWANA KOLEJNOŚĆ REALIZACJI (SPRINTY)

1. **SPRINT 1 — Blokery klawiatury, modali i audio (najszybszy skok oceny: `+1.1 Usability`, `+0.4 DEV`):**
   `FIX-01`, `FIX-02`, `FIX-03`, `FIX-10`, `FIX-11`, `FIX-12`, `FIX-20`, `FIX-21`, `FIX-22`
2. **SPRINT 2 — Kontrola scrolla, stabilność WebGL i budżet cold loadu (`+0.6 Usability`, `+0.6 DEV`):**
   `FIX-15`, `FIX-16`, `FIX-17`, `FIX-18`, `FIX-26`, `FIX-27`, `FIX-28`, `FIX-29`, `FIX-04`
3. **SPRINT 3 — Pełne i18n `/eng`, SEO, 404, DVD i mobile landscape (`+0.9 Content`, `+0.4 Design`, `+0.3 Usability`):**
   `FIX-44`, `FIX-45`, `FIX-46`, `FIX-47`, `FIX-41`, `FIX-42`, `FIX-43`, `FIX-13`, `FIX-14`
4. **SPRINT 4 — Polish wizualny, optyka, audio polish i higiena kodu pod SOTM (`+0.5 Design`, `+0.3 Creativity`, `+0.2 DEV`):**
   `FIX-32`, `FIX-33`, `FIX-34`, `FIX-35`, `FIX-36`, `FIX-37`, `FIX-38`, `FIX-39`, `FIX-40`, `FIX-23`, `FIX-24`, `FIX-25`, `FIX-19`, `FIX-30`, `FIX-31`, `FIX-05`, `FIX-06`, `FIX-07`, `FIX-08`, `FIX-09`, `FIX-48`

**Test akceptacyjny „Zero-Friction” przed zgłoszeniem na Awwwards:**
1. Otwórz `/eng` na czysto bez cache → bramka gotowa szybko, w 100% po angielsku.
2. Przejdź **wyłącznie klawiaturą**: `Tab` + `Space` („With sound”) → otwórz `WaveMenu` → `Tab` w pętli (nie ucieka) → skocz do Albumów → otwórz `NOWA FALA` → posłuchaj utworu #19 `Hollywood` → `M` → `M` (nadal gra #19, nie Wieża!) → `Esc` (fokus wraca na przycisk albumu) → skocz do Kontaktu → skopiuj oba maile.
3. Sprawdź `0` błędów i `0` ostrzeżeń w konsoli (w tym `0` `GL_INVALID_OPERATION` podczas agresywnego flicku) oraz `844×390` Mobile Landscape (czytelny Teletekst i beczka).

---

## CZĘŚĆ 3: PEŁNE ARCHIWUM AUDYTU #1 (ANTIGRAVITY / TEAMWORK — 6 GRUDNIA 2026)

# Audyt Awwwards i Inżynieryjny Audyt QA: `https://youngmulti.itomdev.com`

**Zakres audytu:** Aplikacja produkcyjna `https://youngmulti.itomdev.com` (`/pl`, `/eng`, `/en`, `/`, `/pl/test-404`, `/eng/test-404`) + weryfikacja kodu źródłowego w repozytorium `c:\Users\tomsz\Desktop\young-multi-strona` (tryb strictly read-only — **0 zmodyfikowanych plików w repozytorium**, `npm run lint` = exit `0`, `git status --short` = pusty).
**Środowisko testów przeglądarkowych:** Playwright Chromium (`chrome.exe`, `--headless=new --enable-webgl --ignore-gpu-blocklist`) z pełnym WebGL 2.0 (`ANGLE (NVIDIA, NVIDIA GeForce RTX 2070 SUPER, Direct3D11)`), inspekcją DOM/CSS/rAF/Network/Console/Clipboard oraz instrumentacją `AudioContext` + `HTMLAudioElement` (zarówno z flagą autoplay, jak i w surowym reżimie wymagającym gestu użytkownika).
**Zasada dowodowa:** Wszelkie oceny wizualne, DOM, sieciowe, wydajnościowe i WebAudio pochodzą z realnych sesji przeglądarkowych i/lub odczytu konkretnych linii kodu. Elementy niesprawdzalne fizycznie w środowisku headless (np. odsłuch na fizycznych głośnikach/słuchawkach) oznaczono jawnie jako `[NIEPRZETESTOWANE NA FIZYCZNYCH GŁOŚNIKACH]` lub `[SPRAWDZONE PRZEZ WEBAUDIO/NETWORK]`, a obserwacje wynikające wyłącznie ze statycznej analizy jako `[SPRAWDZONE TYLKO W KODZIE]`.

### 1. MACIERZ TESTÓW (Fazy 0–5)

| Faza / Test | Status | Konkretne dane i dowody (Przeglądarka + `plik:linia`) |
|---|---|---|
| **Faza 0.1: Cold load bez cache (1440×900, `/pl`)** | `PASS` | `https://youngmulti.itomdev.com/pl`, `1440×900`, CDP cache disabled: **TTFB `46 ms`**, **DOM Interactive `205 ms`**, **DCL `270 ms`**, **Load `842 ms`**, **Boot `■ STOP` ready `4,312 ms`**. Łącznie **`92` requesty** (w tym `16` inline `data:image/png` Bayer mask): **`9,531,930 B` (`9.53 MB` / `9.09 MiB`) encoded**, **`11,019,417 B` (`11.02 MB`) decoded**. Rozkład: `BIN` (4 pliki, `3,435,360 B` — `multi-head-dots.bin` `3.12 MB`), `Images/Textures` (32 pliki, `2,083,263 B`), `GLB/glTF` (4 pliki, `1,552,716 B`), `MP4` (1 plik `hero-stacked.mp4`, `1,098,311 B`), `JS` (10 plików, `600,920 B` zstd / `1,896,813 B` raw; `three` `262 KB`), `Audio` (14 plików w trybie z dźwiękiem, `466,661 B`), `Fonts` (7 plików, `206,671 B`), `WASM` (`draco_decoder`, `61,516 B`), `CSS` (`14,147 B`), `HTML` (`12,365 B`). Kolejność: HTML (`0 ms`) → CSS/vendor/bernoru (`74 ms`) → `woff2` + `hero-poster-stacked.jpg` (`160–267 ms`) → lazy 3D (`296 ms`) → `hero-stacked.mp4` (`461 ms`) → GLB/BIN/tekstury (`1150 ms+`). **Błędy sieci (4xx/5xx/CORS): `0`**, **Console errors: `0`**, **Console warnings: `1`** (`THREE.Clock` deprecated). Drobna uwaga: `/studio/*` i `/tv/*` zwracają zduplikowany nagłówek `Cache-Control` (`public/_headers`). |
| **Faza 0.2: Przekierowania `/` vs `/pl` vs `/eng` vs `/en`** | `WARN` | Test `APIRequestContext` (`maxRedirects: 0`, węzeł Cloudflare `WAW`): `GET /` z `Accept-Language: en-US,en` (bez cookie) zwraca **`302 -> /pl`** (`Cache-Control: private, no-store`, `Vary: Cookie, CF-IPCountry, Accept-Language`), bo `worker/index.js:21-24` stawia `request.cf?.country === 'PL'` ponad `Accept-Language`. Zagraniczny juror spoza Polski dostaje `302 -> /eng`. `Cookie: ym_lang=eng` z `Accept-Language: pl-PL` poprawnie zwraca `302 -> /eng`. **Bug na `/en`:** `index.html:306` sprawdza wyłącznie `/^\/eng/`, więc wejście na `/en` renderuje polskie przyciski bramki (`▶Z dźwiękiem`, `▶Bez dźwięku`, `aria-label="Dźwięk"`), które pozostają po polsku także po `history.replaceState` na `/eng` (`LanguageContext.jsx:58`, `t=679.8 ms` → stan nadal PL przy `t=2468 ms`). |
| **Faza 0.3a: Preloader — blokada scrolla/kliku/spamu podczas ładowania** | `PASS` | Podczas `◀◀ REW` (`bootAriaHidden: "true"`): `mouse.wheel(0, 800)`, `ArrowDown`, `PageDown` utrzymały `window.scrollY === 0` (`src/lib/scrollLock.js:22-30`). Kliknięcia w pozycje przycisków nagłówka (`1390,45`, `1330,45`, `1260,45`) trafiały w `<nav class="header-actions">` (przyciski mają `.dither-pre { visibility: hidden }`), a kliknięcia w obszar `.boot-opt` przed `ready()` trafiały w `<canvas>`. Spam po kliknięciu `.boot-opt[data-sound="1"]` (`Enter` + 3× `click({force:true})`) wyemitował tylko `1× ym:sound-gate` (`picked` guard w `index.html:548`). |
| **Faza 0.3b: Bramka dźwiękowa (`Z dźwiękiem` vs `Bez dźwięku`) + klawiatura** | `FAIL` | Myszą/Enterem obie sesje działają czysto: **Sesja 1 (`Z dźwiękiem`)**: `window.__sound.on === true`, `AudioContext.state === 'running'`, pobrany `bed-hero-a.webm`; **Sesja 2 (`Bez dźwiękiem`, `/eng`)**: `window.__sound.on === false`, `AudioContext` nie utworzony (`false`), `engine.js` i `/audio/bed-*` niepobrane (tylko pre-fetch `gate-insert-a.webm` z `index.html:542`). **2 błędy A11y klawiatury:** (1) **`Space` nie działa na `.boot-opt` (`Bez dźwięku` i `Z dźwiękiem`)** — `bootExists: true`, `sessionStorageSound: null`, bo `src/lib/scrollLock.js:8,14` wywołuje globalnie `e.preventDefault()` dla `' '` w czasie, gdy `Preloader` trzyma `lockScroll()`; (2) **`Tab` ucieka z `#boot`** po `▶Bez dźwięku` (`Tab_3..Tab_8`) na ukryte za zasłoną przyciski timeline `.tt-tick-btn` (`01Start..06Kontakt`), bo te mają tylko `opacity: 0..0.1` przy `visibility: visible`, a `#root` nie ma `inert` (`index.html:532`). |
| **Faza 0.3c: Przejście preloader -> żywa strona** | `PASS` | Rejestracja rAF (356 klatek) i screenshoty (`150ms, 320ms, 500ms, 800ms, 1300ms`): **0 czarnych klatek**, **0 migotania**, **0 skoku szerokości/scrollbara** (`document.documentElement.clientWidth === 1440` w każdej klatce), **0 przesunięcia typografii** (`YOUNG MULTI` ditheruje identyczną siatką z `cellK=2` do `cellK=1` po `0.34s` w `Compositor.jsx:577`). |
| **Faza 1: Powolny przejazd narracyjny (`0% -> 100%`, `1440×900`)** | `WARN` | `0..1900vh`, `horizOverflow: false`, `0` błędów konsoli, brak pop-inu tekstur (warm-up shaderów działa), spójny 4×4 Bayer dither `#080a0c / #284650 / #c2d6e0`, działające mikro-interakcje (smear trail w Hero, PixelCursor pointer/hand, 230k cząsteczek w Klinice, lupa optyczna w Merch, pętla `1900vh`). **3 wady wizualne ze screenshotów:** (1) **S5 Wieża (`490vh`)**: taśma 3D `TRAPSTAR 2018 / TRAP AFTER DEATH / TOXIC 2021` przecina bezpośrednio kolumnę lat (`2018`, `2019`, `2021`, `wkrótce`) na lewej liście (`x ≈ 550..594px`); (2) **S6 O mnie (`974, 1060, 1140vh`)**: `scrubText` na punktach snapu pozostawia 40–60% każdego akapitu w ciemnoszarym `#444..#666` na tle jasnej cyjanowej podłogi kliniki (niski kontrast); (3) **S1 Hero (`0vh`)**: `SHOP ↗` i `DŹWIĘK` nakładają się na białą pionową nogę litery `N` w `YOUNG` (ratuje je `mix-blend-mode: exclusion`, ale tworzy tłok wizualny); dodatkowo w S3 (`202vh`) linki streamingowe i kredyty pływają bez podkładu nad jasnymi odłamkami. |
| **Faza 2.1: Szybki scroll (flick / spam `0% -> 100% -> 0%` w ~2.5s)** | `PASS` | `36× wheel(+520)` co `30ms` (`1877vh` w `2.4s`) → `40× wheel(-520)` co `30ms` → przejście przez top-wrap do `1681.56vh` → powrót do `455.67vh`. Wszystkie nieaktywne overlaye (`.story-single`, `.story-albums`, `.story-merch`, `.echo-sr`) miały `visibility: hidden; pointer-events: none; opacity: 0`. Scroll pozostał odblokowany (`455.67 -> 434.11vh`), `0` błędów konsoli. |
| **Faza 2.2: Przerywanie snapu (w dół i w górę, wheel + klawiatura + `dy >= 60vh`)** | `FAIL` | Przerywanie kółkiem myszy w strefach przejść (`130vh`, `860vh`) w obie strony natychmiast anuluje snap (`SmoothScroll.jsx:81-85`). **Reprodukowany P1 bug kierunku (`SmoothScroll.jsx:74-75`):** po lekkim scrollu w dół (`dir = +1`) szybkie przeciągnięcie `.tt-track` W GÓRĘ o `>60vh` do `129.22vh` nie aktualizuje `dir` (warunek `dy < storyVhToScroll(60)`), przez co `trySnap` po puszczeniu przyciągnął stronę **DO PRZODU do `202vh` (Singiel)** zamiast z powrotem do `0vh`. Pojedyncze `ArrowUp`/`ArrowDown` przerywają aktywny snap (`SmoothScroll.jsx:97`), ale jeśli impuls jest zbyt mały by zaktualizować `dir`, snap wraca w poprzednim kierunku (`420.11 -> 488vh`). |
| **Faza 2.3: Nieskończona pętla (`1928vh -> 28vh`) & top-wrap (`0px`)** | `WARN` | Przejście w dół przez `1928vh` (`1915vh + wheel(+220)`) zawinęło płynnie do **`28.56vh`** (momentum zachowane -> `39.44vh`), wizualnie bez szwu i bez błysku (`EchoOverlay.jsx:79-83`). **Problem UX przy `0px` (`EchoOverlay.jsx:91-121`):** lekkie muśnięcie kółkiem w górę (`deltaY = -10` przy `scrollY = 0`) natychmiast teleportuje użytkownika o `+1900vh` na sam dół (`1900vh`, `17100px`), a pojedyncze `ArrowUp` skacze na `1895.56vh` (`17060px`). |
| **Faza 2.4: Menu (`WaveMenu`), `.tt-track`, skoki, scrub w Merch i `PL <-> ENG` w środku strony** | `FAIL` | 5× szybkie otwarcie/zamknięcie `WaveMenu` co `180ms` działa bez zawieszeń (`waveMenuMounted: false`, `noSnap: false`, scroll działa). Skoki z menu (`Kontakt -> Singiel -> Merch -> Hero`) i `.tt-desk` działają (`0px` błędu). Zmiana `PL <-> ENG` przy `974vh`, `1470.78vh` i `1684vh` zachowuje dokładnie `scrollY` (`8766`, `13237`, `15156px`) i odświeża DOM + CRT. **2 błędy:** (1) **P1 Bug w S7 Merch (`InvertedShowroom.jsx:115`):** przeciąganie suwaka `.tt-track` przy `1470.8vh` uruchamia `merchDrag.active` i obraca pudełko DVD o ~55°, bo kod filtruje nieistniejące klasy `.story-merch-dock, .tape-timeline` zamiast `.merch-bar, .tt-desk`; (2) **P2:** szybkie kolejne kliknięcia na przyciski rozdziałów co `150ms` są ignorowane, gdy `tapeSeek.js:42` ma `busy = true` (ostatnie 2 z 3 kliknięć pominięte). |
| **Faza 3.1: Singiel (`202vh`)** | `PASS` | Hover w centrum i narożnikach `.story-single-slot` (`662.4×331.2px`) odsłania gładko okładkę z chromatycznym smużeniem bez żadnych szpar i artefaktów krawędzi. Wszystkie 5 linków (`YouTube`, `Spotify`, `Apple Music`, `YouTube Music`, `Tidal`) przechodzą `elementFromPoint` i mają `target="_blank" rel="noopener noreferrer"`. |
| **Faza 3.2: Albumy i beczka tracklisty (`490..810vh`)** | `FAIL` | Otwarto wszystkie 5 albumów (`Nowa Fala`, `Trapstar`, `Trap After Death`, `Toxic`, `Lost Media` z animowanym scramblem ukrytych ścieżek `06`/`07`), przetestowano otwarcie w locie (`474vh -> 490vh` dociągnęło kamerę i pozostało otwarte), szybkie/wolne kręcenie beczką (`wheel`, `ArrowUp/Down`, `touch` `0 -> 9`), 100% scroll lock tła pod spodem oraz zamknięcie przez `ESC`, `✕` i skok z `WaveMenu`. **2 błędy P1:** (1) zamknięcie przez `ESC`/`✕` na każdym z 5 albumów gubi fokus (`document.activeElement === BODY` zamiast powrotu na `.story-albums-open`, `AlbumScene.jsx:220-226`); (2) otwarcie `WaveMenu` przy otwartym `AlbumScene` i pojedyncze naciśnięcie `Escape` zamyka **oba** modale naraz (`WaveMenu.jsx:269` + `AlbumScene.jsx:192`). |
| **Faza 3.3: O mnie / Klinika (`940..1220vh`)** | `WARN` | Agresywne mieszanie cząsteczek kursorem silnie zaburza chmurę, morphy przód/tył (`1000..1220 -> 860 -> 974vh`) działają bez eksplozji/zamrożeń. **2 wady:** (1) brak obsługi `mouseleave` w `StoryDirector.jsx:70-75` i `Studio.jsx:663-680` zatrzymuje ostatnie współrzędne kursora na krawędzi viewportu (odpychanie `pushAmp = 0.28` i lekki przechył kamery pozostają aktywne); (2) **P2 anomalia:** w ciągłej sesji wieloalbumowej po S5→S6 na prawej krawędzi canvasu wystąpił czarny pas ~122–144px przy pełnym `1440px` DOM, nieobecny przy czystym skoku na `860vh` i przejeździe Fazy 1. |
| **Faza 3.4: Merch / 3D DVD Box (`1446..1530vh`)** | `FAIL` | Obrót 360°, przyciski `Obróć`/`Flip` i `Otwórz`/`Open` (płyta CD + książeczka), lupa optyczna (narożniki, `.merch-bar`, `.header-container`, wygaszanie przy przeciąganiu) oraz czysty reset po wyjściu poza `1396..1660vh` działają. **2 wady:** (1) **P1:** przeciąganie pudełka myszą zaznacza na niebiesko tekst w `.merch-bar` (`w grudniu.`, `Obróć`, `Otwórz`, `59 zł` — brak `user-select: none`); (2) **P1 i18n/content:** w trybie `/eng` tekstura tylnej okładki `/studio/lost-media-dvd-back.webp` pokazuje nieprzetłumaczone polskie noty prawne (`"Wszystkie prawa zastrzeżone..."`, `"Dystrybucja MYMUSIC SPÓŁKA KOMANDYTOWA..."`), placeholderowy kod kreskowy **`0 12345 67890 5`** i tekst **`"WARNING! Your package can hold up to 50 GB... lostmedia.co"`** widoczne w powiększeniu lupy, a lista utworów na tyle (`14. AK47`) różni się od książeczki (`14` pominięte); w trybie `/pl` ostrzeżenie w książeczce (`! WARNING / CONSULT A DOCTOR...`) pozostaje po angielsku (`LostMediaBox.jsx:151-163`). |
| **Faza 3.5: CRT TV / Teletekst (`1684vh`)** | `WARN` | Na `1440×900`, `2560×1440`, `390×844` i `844×390` przebadano wszystkie 12 targetów (łącznie `108`, `96`, `119`, `23` trafień siatki), włącznie z narożnikami Fastext (`MAIL`, `IG`, `YT`, `SKLEP`). Oba przyciski kopiowania i Fastext `MAIL` wpisały dokładnie `"booking@yfl.pl"` oraz `"biznes@yfl.pl"` do schowka i pokazały **`SKOPIOWANO ✓`**, a wszystkie linki zewnętrzne wywołały `window.open(..., '_blank', 'noopener,noreferrer')`. Dezaktywacja na granicy `1804–1812vh` czysta (`1808vh` aktywne → `1810vh` nieaktywne). **Uwagi:** na `390×844` `[KOPIUJ]` styka się z prawą ramką CRT i wskaźnik `06 / 06` ma słaby kontrast na tle poświaty obudowy; w kodzie `TvRoom.jsx:642-648` projekcja płaskich narożników pomija wybrzuszenie `BULGE = 0.018m` (teoretyczne odchylenie ~1.3–2.4% w środku szkła, praktycznie mieściło się w komórkach `40×22`/`24×18`). |
| **Faza 3.6: Strona 404 (`/pl/test-404`, `/eng/test-404`)** | `WARN` | Obie ścieżki zwracają **HTTP `200`** (SPA fallback w `wrangler.jsonc:13`, kompensowane klientowo przez `<meta name="robots" content="noindex">`). Ekran `P404` CRT i hit-testy (46 trafień) działają; `▶ [P100] RETURN TO BASE` wraca do `/eng`. **Wady:** kliknięcie `[ENG]` na ekranie CRT zmienia język i `<title>` na angielski, ale URL zostaje `/pl/test-404` (`NotFound.jsx:504`); ponadto `.nf-sr` pomija linki IG/YT/Spotify obecne na ekranie 3D CRT (`NotFound.jsx:618-627`). |
| **Faza 4: Audio & Spatial Audio (wszystkie triggery)** | `FAIL` | `[SPRAWDZONE PRZEZ WEBAUDIO/NETWORK]`; `[NIEPRZETESTOWANE NA FIZYCZNYCH GŁOŚNIKACH]` dla subiektywnego odsłuchu. Przetestowano bramkę (z i bez flagi autoplay — `0` błędów `play()`), `SoundToggle`/`M` w 5 sekcjach, crossfade bedów wolny i `<2s` (0 wiszących `<audio>`), 11 one-shotów przód/tył (w tym odwrócony `wall-burst`) i 2. pętlę po `1928vh -> 28vh`, 6 snippetów, `visibilitychange` (natychmiastowe `suspend`/`pause` i czysty powrót bez duplikatów). **2 błędy P1 + 1 P2:** (1) **P1:** utwór 19 `Hollywood` (`index 18`) w `NOWA FALA` brakuje w `public/audio/tracks/manifest.json:178-197` i na dysku — odsłuch zatrzymuje audio (`0` requestów, cisza); (2) **P1:** `bed-hero` spada do `gainTarget = 0` między `1895..1899.9vh` (`gV = 0.0232` przy postoju na `1897vh`), po czym przeskakuje do `0.48` na `1900vh`, bo `spatialBridge.js:83` zmienia pokój na `'tiled'` przy `1895vh`, a `scrollDriver.js:29` zawija `audioVh` dopiero przy `1900vh`; (3) **P2:** `cue('dvd-action')` w `engine.js:758-759` to pusty stub (`break`), a `.merch-btn` nie ma `data-sfx="off"`. |
| **Faza 5.1: Multi-viewport & Mobile Touch** | `FAIL` | **`2560×1440`:** `PASS` (`0` overflow/clip/errors). **`390×844` Portrait (`hasTouch: true`):** `PASS` (`0` overflow, gest pionowy nad DVD scrolluje `+211px`, poziomy obraca pudełko przy `-1px` dryfu, Teletext przełącza na `24×18`, `P200` modal skacze na `202vh`). **`844×390` Landscape (`hasTouch: true`):** **`FAIL`** — (1) otwarta beczka `AlbumScene` ucina utwór `04` i wypycha `05..20` pod dolny pasek `.tt-mob` i poza viewport (`y: 411..912px > 390px`); (2) Teletext na ekranie panoramicznym (`aspect 2.16 >= 0.9`) wybiera siatkę `40×22` w okienku ~240×170px, przez co linki mają **~6px wysokości** i są nieczytelne oraz nieklikalne palcem. |
| **Faza 5.2: Wydajność & Adaptive Quality (`1440×900`, RTX 2070 SUPER)** | `PASS` | Stałe **`141.0 – 144.3 FPS`** (`p50: 6.9 ms`, `p95: 7.0–7.1 ms`, maks. pojedynczy skok `20.8 ms` na wejściu `Merch -> TvRoom`, `0` hitchy `>33.3 ms`, `0` błędów konsoli). `AdaptiveQuality` nie obniżył jakości (`canvasDpr = 1.0`, progi `<52 FPS` w `qualityController.js`). Uwaga z kodu `[SPRAWDZONE TYLKO W KODZIE]`: `StoryCanvas.jsx:109-135` przy `webglcontextlost` odmontowuje `<Canvas>`, uniemożliwiając wywołanie `webglcontextrestored`; `HalfFloatType` FBO w `Compositor.jsx:167` i `particleSim.js:427` nie sprawdza wsparcia renderowania buforów float; pętla `AlbumScene.jsx:128,139` czyta `offsetHeight`/`offsetTop` w każdej klatce rAF. |
| **Faza 5.3: Dostępność (A11y) & `prefers-reduced-motion`** | `FAIL` | Działają: skrót `M`, `.tt-track` strzałkami, `.echo-sr` przez `:focus-within`, `TapeIndex` modal. **4 poważne błędy:** (1) `WaveMenu.jsx:274-286` pętla `Tab` po `SITE BY ITOM ↗` ucieka z dialogu na `<script>` / `.header-logo-btn` / `.header-shop-link`; (2) `AlbumScene.jsx:220` po `Escape` nie przywraca fokusu na otwierający przycisk (zostaje `BODY`); (3) Boot Gate blokuje `Space` (`scrollLock.js:8`) i pozwala wyjść `Tab`em w ukryte `.tt-tick-btn`; (4) `prefers-reduced-motion: reduce` wyłącza Lenis/snap/animacje CSS, ale **nadal odtwarza `/hero-stacked.mp4` (`paused: false`)**, drgania/obroty kamery 3D, cząsteczki, kroki pikseli `#boot` i barrel/scramble `AlbumScene`. |
| **Faza 5.4: Pełne i18n (`/pl` vs `/eng`) & SEO / `<noscript>`** | `FAIL` | W widocznym DOM po hydracji (`Header`, `Timeline`, `WaveMenu`, `Single`, `Albums`, `About`, `Merch` HUD/booklet, `CRT`) tłumaczenie `/eng` jest spójne (poza intencjonalnymi nazwami własnymi i `SKLEP.YFL.PL`). **Krytyczne braki:** (1) `/eng` serwuje i utrzymuje polski `<link rel="canonical" href=".../pl">`, polskie `og:*` (`og:locale="pl_PL"`, `og:url="/"`), polskie `twitter:*`, JSON-LD `pl-PL` oraz wyłącznie polskie `.seo-fallback` i `<noscript>` (`index.html:19-65, 621-674`, `LanguageContext.jsx:73-80`); (2) tekstura tylnej okładki DVD `/studio/lost-media-dvd-back.webp` jest po polsku w trybie `/eng`, a napis ostrzegawczy wewnątrz książeczki jest po angielsku w `/pl`; (3) `/en` utrwala polską bramkę dźwiękową; (4) `NotFound` przełączenie języka nie aktualizuje URL. |

### 2. MAPA TRIGGERÓW AUDIO + ANOMALIE (Audyt #1)
- **Topologia:** `3D HRTF PannerNode` / `StereoPannerNode` → dry → `sfx (0.92)` → `sfxComp (-14..-24 dB)` → `fx (LPF 20000 Hz)` → `master` → `limiter (-3 dB)` → `meter` → `destination`; wet → `roomReverb (HPF 110 Hz → LPF toneHz → tightConv 0.85s + hallConv 2.35s)` → `reverb (0.68)` → `fx`. Bedy/snippety → `music (0.92)` → `fx`. `AlbumScene` track → `Gain(0.82)` → `master` (omija LPF `fx`) + `0.22` reverb. UI → `ui (0.62)` → `master`.
- **5 profili pogłosu:** `tiled` (`0..404vh`, `>=1895vh`), `tower` (`404..814vh`), `clinic` (`814..1273vh`), `merch` (`1273..1552vh`), `crt` (`1552..1895vh`).
- **Triggery:** `gate-insert-a` (`[data-sound="1"]`), `bed-hero` (`0..129vh`, `>=1900vh`, `tvChan 1.45..1.98`), `bed-clinic` (`810..1283vh`), `bed-merch` (`1253..1828vh`, LPF `520 -> 16000 Hz`), `charge-riser` (`56vh fwd`), `wall-burst` (`115vh fwd` / `163vh rev`), `bullet-time` (`131vh fwd`), `deep-whoosh` (`338vh fwd` / `388vh rev`), `panel-lock ×5` (`480..800vh fwd` / `500..820vh rev`), `channel-switch-1/-2` (`1649vh`, `1816.5vh`), `za-kazdym-razem` (`139..312vh`), 5× snippety albumów (`468..810vh`), `FX_ZONES` (`bullet 760 Hz`, `lost-media 3600 Hz`, `menu 850 Hz`, `album 1600 Hz`, `seek 520 Hz`), `album-track` (`340ms` dwell), `barrel`/`teletext` `microTick`, `ui-click`/`toggle`/`menu`, `motion` synth (`73.42 Hz + 110 Hz`), pusty stub `dvd-action`.
- **Anomalie:** (1) brak `nowa-fala/18` (`Hollywood`); (2) dziura `bed-hero` w `1895..1899.9vh`; (3) pusty stub `cue('dvd-action')`; (4) ~1.5s nakładanie `lost-media-teaser` z `bed-clinic` przy wolnym przejściu `810..816vh`.

### 3. REJESTR BUGÓW (Audyt #1 — skrót archiwalny)
- **P1 (13 pozycji):** (1) `.tt-track` kręci DVD (`InvertedShowroom.jsx:115`); (2) odwrócony snap po `>=60vh` w górę (`SmoothScroll.jsx:74-75`); (3) brakujący audio track 19 `Hollywood`; (4) `#boot` zablokowany `Space`, ucieczka `Tab`, polski tekst na `/en`; (5) polskie SEO/OG/`<noscript>` na `/eng` + polski tył DVD & `0 12345 67890 5` / `"50 GB"` + angielskie ostrzeżenie w `/pl`; (6) ucieczka `Tab` w `WaveMenu`, fokus na `<body>` po `AlbumScene`, podwójne zamknięcie `Escape`; (7) `844×390` landscape ucięta beczka `04+` i Teletekst ~6px; (8) zaznaczanie tekstu `.merch-bar` przy 360° dragu; (9) nadwrażliwy top-wrap `-10px`/`ArrowUp` przy `0px`; (10) dziura `bed-hero` na `1895..1899.9vh`; (11) wstęga `Tower` tnie lata + ciemny `scrubText` w O mnie; (12) niepełne `prefers-reduced-motion` + brak `mouseleave` w S6; (13) zepsute `webglcontextlost` w `StoryCanvas.jsx:109-135` + brak walidacji `HalfFloatType` FBO + nieanulowany 90s `startTextureTrickle`.
- **P2 (6 pozycji):** (1) tłok `SHOP/DŹWIĘK` nad `N` w Hero + brak scrimu w Singlu; (2) pusty `cue('dvd-action')` + pre-fetch `gate-insert-a.webm`; (3) połykanie szybkich klików podczas `TapeSeek`; (4) rekompilacja 6 shaderów `LostMediaBox` przy zmianie języka + layout thrashing rAF w `AlbumScene` + brak `dispose` `clinic.label`; (5) 404 HTTP 200, brak zmiany URL przy toggle języka, brak IG/YT/Spotify w `.nf-sr`, inny dither bez `ErrorBoundary`; (6) ciasny `[KOPIUJ]` i słaby kontrast `06/06` na `390×844`, nieskorygowana aspektowo dyspersja lupy, płaska projekcja CRT bez `BULGE`, rzadki klip prawej krawędzi ~122–144px w S5→S6, nieużywany font `Anton`, brak reguły `manifest.json` w `_headers`.

### 4. WYNIK JURY (Audyt #1 — 24 jurorów, odrzucono top 2 + low 2, n = 20)
- **Design (40%):** `7.60` · **Usability (30%):** `6.70` · **Creativity (20%):** `8.00` · **Content (10%):** `7.00` → **Ważony: `7.35` (Styk SOTD)** · **DEV Jury: `7.80`**.
- **Top 5 Fixes (Audyt #1):** (1) kolizje interakcji & fizyka scrolla; (2) A11y klawiatury, modali i `#boot`; (3) domknięcie `/eng`, SEO i tekstury DVD; (4) czytelność S5/S6 + Mobile Landscape `844×390`; (5) dziury audio (`Hollywood`, `1895..1900vh`, `dvd-action`) & `webglcontextlost`. *(Prognoza po Top 5: `8.07`.)*

---

## CZĘŚĆ 4: PEŁNE ARCHIWUM AUDYTU #2 (CHATGPT / CODEX — 6 GRUDNIA 2026)

# Audyt Young Multi · 6 grudnia 2026

**7,16/10 — Honorable Mention. DEV Jury 6,65/10.** Najmocniejszy moment to przejście z wieży albumów do odbicia w okularach i dalej do Kliniki. Największy koszt przed zgłoszeniem mają trzy rzeczy, które juror może odtworzyć samodzielnie. Spacja nie zatwierdza wyboru na bramce, Tab wypada z otwartego menu, a ponowne włączenie dźwięku w trackliście uruchamia inny fragment niż zaznaczony utwór.

Audyt objął [wdrożenie produkcyjne](https://youngmulti.itomdev.com/eng) oraz lokalne repozytorium na commicie `37f94fd`. Interakcje sprawdziłem w przeglądarce, a sieć, klatki i Web Audio zmierzyłem w osobnych sesjach Chromium. Mobilny dotyk był emulowany. Pozycje `vh` oznaczają jednostki osi narracji. Przy `1440 × 900` każde `100 vh` odpowiada `900 px` scrolla. Kod projektu pozostał bez zmian.
Surowe ślady i skrypt pomiarowy: `C:/Users/tomsz/.codex/visualizations/2026/12/06/01a24c43-92e3-7bf2-97f7-5a51f16f5eea/young-multi-audyt/slady-pomiarow.zip`

### 1. Macierz testów

#### Faza 0 · Cold load, sieć, boot i preloader

| Wynik | Próba | Dowód |
|---|---|---|
| `WARN` | Zimny start `1440 × 900`, cache wyłączony | `/` → `/pl`: TTFB `269 ms`, FCP `1,42 s`, DOMContentLoaded `1,46 s`, load `3,64 s`, bramka gotowa po `7,18 s`. Bezpośrednie `/eng`: odpowiednio `147 ms`, `1,08 s`, `0,86 s`, `1,51 s` i `5,27 s`. To dwa osobne pomiary, więc różnica obejmuje także warunki wykonania. |
| `WARN` | Transfer i kolejność | `9,06 MB` do wejścia bez dźwięku, `9,52 MB` po wejściu z dźwiękiem. W zimnym PL zarejestrowałem `302` i `63` odpowiedzi `200`, bez 4xx/5xx ani CORS. Pierwsze idą dokument, fonty, CSS i główny JS. Około `1,49 s` zaczynają się Three.js i StoryCanvas, około `1,62 s` MP4, od `2,38 s` modele i tekstury późniejszych scen, a około `3,69 s` dekoder Draco i zależności modeli TV. Największy pojedynczy plik to `multi-head-dots.bin`, `3,12 MB`. |
| `PASS` | Routing dla jurora | Polski pomiar HTTP dał `/` → `/pl`, osobna sesja przeglądarkowa trafiła na `/eng`, a cookie `ym_lang=eng` wymusiło `/eng`. Oba adresy bezpośrednie dały `200`. Worker najpierw sprawdza cookie, potem kraj IP, a bez geolokalizacji `Accept-Language`. |
| `PASS / FAIL` | Blokada i sterowanie bramką | Kółko i klik poza przyciskami w fazie ładowania pozostawiły `scrollY=0`. Obie opcje działają po kliknięciu, `Tab → Tab → Enter` uruchamia wariant bez dźwięku. Spacja na wybranym przycisku nie uruchomiła strony. Trzeci `Tab` wpada na niewidoczny `01 Start`, kolejne na `Singiel` i `Albumy`. Ochrona przed ponowną aktywacją jest w kodzie w postaci flagi `picked`. |
| `PASS / WARN` | Przejście `PLAY → Hero` | W przebiegu PL `boot:cut` nastąpił `302 ms` po `boot:play`. We wszystkich dziewięciu próbkach szerokość dokumentu wynosiła `1440 px`, scroll pozostał na `0`, a pobrane klatki pokazały sylwetkę po obu stronach cięcia. `[NIEPRZETESTOWANE]` Migotanie trwające jedną klatkę. Przy starcie pojawiło się jedno ostrzeżenie o deprecjacji `THREE.Clock`. LCP nie zarejestrował się w tych śladach. |

Transfer PL według zakończonych odpowiedzi CDP (w MB dziesiętnych):
- `BIN`: `3,44` · `GLB + glTF`: `1,55` · `MP4`: `1,10` · `Obrazy JPG, WebP, PNG`: `2,08` · `JS`: `0,59` · `WASM`: `0,062` · `Fonty`: `0,21` · `Audio`: `0,007` · `HTML, CSS i pozostałe`: `0,027`

Ślady: `boot.json`, `bootSound.json`, `start-przejscie.jpg`, `src/lib/scrollLock.js:8`, `worker/index.js:18`.

#### Faza 1 · Przejazd narracyjny 0–100%
Przejechałem oś porcjami kółka i zatrzymałem się w 17 punktach. W tym przebiegu wyłączyłem snap, żeby zatrzymać także klatki przejściowe. Snap i pętlę powtórzyłem osobno z normalnym sterowaniem.

| Wynik | Rozdział | Obserwacja przy `1440 × 900` |
|---|---|---|
| `WARN` | Hero i rozpad, `0–118 vh` | Sylwetka przecina litery i zachowuje ciągłość z bramką. W `78–118 vh` raster z tła staje się siatką pęknięć, więc przejście ma czytelny związek z przestrzenią. Przy jasnych fragmentach wielkiego napisu małe `SHOP` i `SOUND` tracą czytelność. |
| `WARN` | Singiel, `225 vh` | Podział na okładkę z tytułem po lewej i metadane po prawej działa. Kontur `RA2EM` miejscami ginie na krawędzi okładki i na gruzie. Próby na czterech krańcach kafla pokazały rozszczepienie RGB i zmianę rastra, bez widocznej otwartej szczeliny w badanych klatkach. |
| `PASS / WARN` | Wieża, `365–810 vh` | Przelot przez wyrwę odsłania tę samą przestrzeń, w której wiszą okładki. Kolor otoczenia zmienia się wraz z albumem i odróżnia postoje. W trakcie obrotu duży split-flap, mała lista i okładka chwilami konkurują o uwagę. Tytuły w stanie spoczynku są czytelne. |
| `PASS / WARN` | Okulary i Klinika, `850–1225 vh` | Przy `850 vh` w szkle widać tę samą wieżę i wstęgi, które przed chwilą zajmowały ekran. To najlepiej uzasadniony montaż 3D w projekcie. Głowa, pad, winyl i logo YFL wiążą kolejne sceny z biografią. Wczesne klatki podświetlania słów pozostawiają całe fragmenty akapitu bardzo ciemne. Na postoju przy ok. `1005 vh` pełny akapit był czytelny. |
| `PASS / WARN` | Merch, `1471 vh` | Zamknięte pudełko, grzbiet, zawias i tęczowy refleks CD dobrze komunikują fizyczne wydanie. Na ustalonej pozycji HUD i obiekt były zsynchronizowane. W szybkim przebiegu złapałem klatkę z HUD-em Merch nad obrazem Kliniki. Nie potwierdziłem trwałego niedopasowania. |
| `PASS / WARN` | CRT i powrót, `1684–1900 vh` | Materiał telewizora, krzywizna ekranu i scanlines wracają do języka wizualnego bramki. Skala kontaktu jest wystarczająca na desktopie, mocno spada w landscape. Próbki z `1865` i `1900 vh` pokazują wejście przez ekran i przejęcie obrazu przez Hero. |

`[NIEPRZETESTOWANE]` Pochodzenie poszczególnych grafik i udział narzędzi generatywnych. Wygląd tekstury sam w sobie tego nie rozstrzyga.

#### Faza 2 · Scroll, snap, pętla i nawigacja

| Wynik | Próba | Dowód |
|---|---|---|
| `PASS / WARN` | Flick tam i z powrotem | W `2,55 s` podałem 24 impulsy kółka po `±1600 px`. Strona dotarła do `16 589` z `17 460 px`, czyli 95% fizycznego zakresu, i wróciła do `6 px`, bez dialogu i bez blokady. Pełne przekroczenie końca zweryfikowałem osobnym testem. W śladzie obciążeniowym wystąpiło pięć ostrzeżeń WebGL o sprzężeniu framebuffer–tekstura. |
| `FAIL / PASS` | Przerwanie snapu w obu kierunkach | W dół: impuls `+850`, odczekanie aż snap przekroczy `875 px`, impuls `−640`. Pozycje `881 → 886 → 1818 px`. Jeden przeciwny impuls nie przejął sterowania. W górę: od `2025 px` impuls `−850`, podczas snapu `PageDown`. Pozycje `1128 → 1915 → 1915 px`, czyli kierunek zmienił się zgodnie z wejściem. |
| `PASS / WARN` | Dolna pętla i top-wrap | Przy zejściu za koniec scroll wrócił w początkową część narracji. W przeciwną stronę jeden impuls `−8 px` na `scrollY=0` przeniósł stronę do `17 100 px`. Pierwsza klatka może wyglądać jak Hero, chociaż dalsze przewijanie w górę prowadzi już w stronę CRT. |
| `PASS / FAIL` | Menu i suwak | Pięć szybkich cykli odwracało animację, a po zamknięciu menu strona była odblokowana. Dwa przeciągnięcia suwaka dały `3251` i `15 069 px`. Skok Menu → Albumy wylądował na `4410 px`, a tracklista → Menu → Kontakt zamknęła obie warstwy. W trakcie tej ostatniej operacji dwa dialogi miały równocześnie `aria-modal="true"`. |
| `PASS / WARN` | `PL ↔ ENG` w trakcie narracji | Na Singlu PL zachował `1813 px`, zmieniając URL, `html[lang]` i etykiety. Przełączenie z powrotem zadziałało. Osobno potwierdziłem zmianę treści CRT na 404 i angielską książeczkę. `[SPRAWDZONE TYLKO W KODZIE]` Przerysowanie książeczki w locie na tej samej pozycji. |

Ślady: `flow.json`, `edge.json`, `src/components/SmoothScroll/SmoothScroll.jsx:50`, `src/story/overlays/EchoOverlay.jsx:91`.

#### Faza 3 · Interakcje i 404

| Wynik | Obiekt | Co przeszło, gdzie pojawiło się tarcie |
|---|---|---|
| `PASS / WARN` | Singiel | Kliknąłem okładkę oraz wszystkie cztery linki i zarejestrowałem cele. Odrębne próby HTTP zwróciły `200` dla wszystkich czterech unikalnych adresów. Spotify i Tidal wywołują identyczny smartlink, więc użytkownik ponownie wybiera usługę. `[NIEPRZETESTOWANE]` Odtwarzanie po zalogowaniu do zewnętrznych usług. |
| `PASS / WARN` | Albumy | Otworzyłem Nową Falę `20/20`, Trapstar `13/13`, Trap After Death `12/12`, Toxic `18/18` i Lost Media `7` pozycji, w tym `2` ukryte. Otwarcie przed wyhamowaniem kamery działało. Przy przewijaniu Nowej Fali strona została na `4410 px`. Na `390 × 844` gest zmienił `Nowy sezon` na `Więcej` przy zachowaniu `4136 px`. `Esc`, przycisk `CLOSE` i skok do Kontaktu zwolniły blokadę. Po `Esc` fokus wrócił do `<body>`. |
| `PASS / WARN` | Klinika | Szybkie ruchy kursorem przez chmurę oraz ruch na krawędź viewportu pozwoliły obserwować rozproszenie i odzyskanie kształtu na badanych klatkach. Powroty między morphami nie zostawiły mi trwałej obcej warstwy. `[NIEPRZETESTOWANE]` Wyjście fizycznym kursorem poza okno w każdym stadium morphu. |
| `PASS / WARN` | DVD | `Flip` pokazuje tył, `Open` odsłania CD i książeczkę. Po wyjściu do Kontaktu i powrocie przyciski znów pokazały `Flip`, `Open`. Kolejne przeciągnięcia odsłoniły grzbiet i obie strony bez zmiany `13 239 px`, ale zaznaczyły tekst HUD-u na niebiesko. Lupa jest widoczna nad płytą, znika nad dolnymi przyciskami i podczas chwytu. W EN książeczka ma `MEMORY THERAPY CENTRE` i `+ MORE TRACKS`, a polskie nazwy piosenek są nazwami własnymi. Drobny nadruk na tyle jest trudny do odczytania, szczególnie w landscape. Kąta pełnego obrotu nie mierzyłem klatka po klatce. |
| `PASS / WARN` | Kontakt CRT | Przy `1440 × 900` i `390 × 844` sprawdziłem po współrzędnych dwa przyciski kopiowania, cztery wiersze z linkami i cztery klawisze Fastext. Wszystkie wywołały odpowiednią akcję. Na desktopie osobno odczytałem ze schowka `booking@yfl.pl` i `biznes@yfl.pl` oraz zobaczyłem `COPIED ✓`. W landscape zmniejsza się czytelność i powierzchnia celu. |
| `PASS / FAIL` | 404 | Obie bezpośrednie trasy pokazały zlokalizowany CRT. W `/eng/test-404` zadziałały cztery wiersze social/sklep oraz zmiana języka i powrót na `/pl`. Zmiana języka samego błędu przełączyła ekran i tytuł, lecz zostawiła `/eng/test-404`. Obie fałszywe ścieżki zwracają `HTTP 200`. W drzewie dostępności 404 widziałem przycisk języka oraz dwa linki, bez odpowiedników klawiaturowych dla Instagramu, YouTube i Spotify. `[NIEPRZETESTOWANE]` Wszystkie duplikaty Fastext na obu wersjach 404. |
| `[NIEPRZETESTOWANE]` | Dostępność zewnętrznego checkoutu | Oba adresy produktów sklepu zwróciły `429` klientowi HTTP. Wynik nie rozstrzyga, jak sklep zareaguje na zwykłą sesję użytkownika. |

Ślady: `targets.json`, `desktop-dvd-lens.jpg`, `landscape-404.jpg`, `src/data/release.js:15`.

#### Faza 4 · Audio i spatial audio

| Wynik | Próba | Dowód |
|---|---|---|
| `PASS` | Wejście z dźwiękiem i bez | Po wyborze ON `AudioContext` był `running`, a `bed-hero` ruszył. Po OFF nie było aktywnego kontekstu. Mimo wyboru OFF pobrał się jeden plik bramki, około `7 KB`. Elementy utworzone przez `new Audio()` śledziłem poza DOM. Samo `querySelectorAll('audio')` zwracało zero również przy odtwarzaniu. |
| `PASS / WARN` | Crossfade i szybki skok | Przy `1290–1471 vh` równolegle pracowały bed Kliniki i Merch. Przy `1820–1910 vh` pracowały bed Merch i Hero. W próbkach nie znalazłem trzech jednocześnie grających bedów. Dwie aktywne instancje oznaczają odtwarzanie elementów, a nie równą słyszalność obu. Ciche instancje są pauzowane po `180` tickach, więc czas zależy od obciążenia i częstotliwości aktualizacji. |
| `PASS / WARN` | Cue w obie strony i po pętli | W dodatkowej próbie `AudioBufferSource.start` wystąpił m.in. przy `116, 132, 162, 117` i `133 vh`. Po przejściu przez pętlę kolejne progi zarejestrowały starty przy `58, 119` i `135 vh`. Zmiany kanału zarejestrowałem w osobnym przebiegu. Część strzałów wypadła przy dużych skokach, zgodnie z filtrem prędkości i priorytetów. |
| `PASS / FAIL` | Audition i szybka beczka | Po serii 13 szybkich naciśnięć końcowa próbka miała jeden aktywny plik utworu `nowa-fala/13.webm`. Po dojściu do ukrytej pozycji `Lost Media` ślad był pusty. Zamknięcie zatrzymało próbkę utworu. **Mute → unmute przy otwartym albumie uruchomił `nowa-fala-a.webm` z wieży, choć aktywne pozostało `Czemu nie wierzyłeś`.** |
| `PASS` | `visibilitychange` na aktywnym utworze | `Nowy sezon` przed zmianą karty był na `1,04 s`. W ukrytej karcie `AudioContext=suspended`, ten sam element był w pauzie przy `1,07 s`. Po powrocie kontekst był `running`, a pozycja `1,54 s` w tej samej instancji. |
| `[NIEPRZETESTOWANE]` | Odsłuch i rzadkie wyścigi | Ocena głośności, panoramy na słuchawkach, irytującego timbre, kliku przy przecinaniu próbek oraz zamknięcia dokładnie w chwili odpowiedzi na silnie opóźniony request. Ślady potwierdzają stan transportu i wywołania. |

Ślady: `audio.json`, `audio2.json`.

#### Faza 5 · Viewporty, wydajność, dostępność i i18n

| Wynik | Próba | Dowód |
|---|---|---|
| `PASS / WARN` | `1440 × 900` i `1920 × 1080` | Główne kontrolki i rozdziały mieściły się w obu układach. Największe przerwy pierwszego wejścia w krótkich oknach rAF: Singiel `278/368 ms`, Merch `146/77 ms`, Kontakt `28/28 ms` odpowiednio na obu rozmiarach. Wbudowany HUD na wejściu do Kontaktu pokazał też osobne maksima `146/113 ms` w swoim oknie pomiarowym. Hero i ustalona wieża na tym sprzęcie pracowały zwykle w okolicach `144 FPS`. |
| `PASS` | `390 × 844`, emulowany dotyk | Działały dolny pasek, indeks w stylu P200, poziomy obrót i pionowy scroll DVD oraz dotykowa beczka. Po ruchu poziomym pozycja zmieniła się o około `1 px`, po pionowym o `182 px`. CRT zachował działające cele dotykowe. |
| `WARN` | `844 × 390`, emulowany dotyk | Header, indeks, panel tracklisty i przyciski DVD mieściły się w badanych stanach. Widoczna treść CRT zajęła środkowy fragment ekranu, a copy i linki stały się małymi celami. Porównanie z portrait pokazuje utratę czytelności mimo większej szerokości urządzenia. |
| `PASS / WARN` | Adaptive Quality | RTX 2070 SUPER, ANGLE/D3D11, DPR 1. Zwykłe postoje w większości utrzymały bufor `1,00×`. W próbie z ograniczeniem CPU `6×` po oknie `49 FPS` bufor miał `1224 px` zamiast `1440 px`, czyli `0,85×`. Kolejne próbki dawały `102–111 FPS`. To wynik emulacji na desktopie. `[NIEPRZETESTOWANE]` Rzeczywisty telefon, Safari/iOS, iGPU i pomiar komfortu przy dłuższej sesji. |
| `FAIL / PASS` | Klawiatura i fallback | Bramka wypuszcza `Tab` w tło. Otwarte menu po `SITE BY ITOM` oddaje fokus wierszom dyskografii. Za to 24 kolejne `Tab` w samym albumie pozostały w dialogu. Kontakt ma dostępny odpowiednik HTML z linkami i kopiowaniem. `[NIEPRZETESTOWANE]` Pełny przebieg z NVDA/VoiceOver i komplet kombinacji `Shift+Tab` we wszystkich dialogach. |
| `FAIL` | `prefers-reduced-motion` | Flaga `reduce` została rozpoznana, a Lenis i snap pominięte. Nadal widoczne były pełnoekranowe zmiany kamery, render scen 3D i ruch pudełka. Preferencja ogranicza sposób przewijania i część mikroanimacji. Brakuje spokojnego przebiegu całej historii. |
| `FAIL / PASS` | HTML, SEO i tłumaczenia | `/eng` po starcie aktualizuje `lang`, `title` i `description`. Surowe `/eng` oraz wyrenderowany DOM nadal miały `canonical /pl`, polskie `og:title` i `og:locale=pl_PL` w HTML. Bez JS na `/eng` wyświetlił się czytelny polski fallback. ENG 404 ma angielski tytuł i `noindex` po JS, lecz polskie `description` i Open Graph. Polski interfejs zachowuje `SHOP`, a polska książeczka ma zakodowane angielskie `MEMORIES AND EMOTIONS`, `WARNING` i `CONSULT A DOCTOR, MR. [REDACTED]`. `[REDACTED]` widnieje w celowo stylizowanym nadruku. `[NIEPRZETESTOWANE]` Odczyt każdego drobnego napisu na wszystkich teksturach. |

### 2. Mapa triggerów audio i anomalie (Audyt #2)

Progi pochodzą z kodu. Ślady z fazy 4 potwierdzają wybrane odpalenia, zatrzymania i zmiany kontekstu. Kierunek `↓` oznacza ruch w stronę Kontaktu.

| Trigger | Próg lub zdarzenie | Skutek |
|---|---|---|
| `gate-insert`, Hero | Wybór `With sound` | Próbka zatwierdzenia, uruchomienie kontekstu w geście użytkownika i start bedu Hero. |
| Bed Hero | Od startu, duck `89–113 vh`, zejście `111–129 vh` | Źródło za ścianą, filtr zależny od ruchu. Powraca na drugim przełączeniu CRT i przez pętlę. |
| `charge-riser` | `56 ↓` | Narastanie przy ścianie. |
| `wall-burst` | `115 ↓ / 163 ↑` | Impakt, podcięcie risera. W górę odwrócona próbka zaczyna się wcześniej, żeby wybrzmieć przy składaniu ściany. |
| `bullet-time` i low-pass | `131 ↓`. Filtr na `119 → 180 → 320 → 354` | Przestrzenny akcent przy kaflu, filtr dochodzący do `760 Hz`, następnie otwierający się przy wyjściu z Singla. |
| Singiel | `139–312`, dwell `0`, rate `0,88` | Fragment przy kaflu z tłumieniem odległości i reverbem. Bardzo szybkie przeloty mogą ominąć start. |
| `deep-whoosh` | `338 ↓ / 388 ↑` | Przelot przez wyrwę, ta sama próbka w obu kierunkach. |
| `panel-lock ×5` | `480, 560, 640, 720, 800 ↓` · `500, 580, 660, 740, 820 ↑` | Mechaniczny akcent w przestrzeni każdej okładki. |
| Fragmenty albumów `×5` | `468–512`, `548–592`, `628–672`, `708–752`, `788–810` | Dwell `120 ms` i limit prędkości. Kolejno Nowa Fala, Trapstar, Trap After Death, Toxic i Lost Media. Filtr Lost Media do `3,6 kHz` z rampą `790 → 802 → 814 → 822`. |
| Bed Kliniki i skan | Wejście bedu `810–859`, zejście `1233–1283` | Źródło przy głowie i pogłos pomieszczenia. `[SPRAWDZONE TYLKO W KODZIE]` Wizualny laser w oknie `890–940 vh` nie ma odrębnego cue w `SOUNDS`. |
| Bed Merch / CRT | Rampa `1253–1426`, z uwzględnieniem aktywnej sceny | Przy DVD low-pass `520 Hz`. Po odsłonięciu telewizora ten sam bed przechodzi na kotwicę TV, filtr otwiera się do `16 kHz`, a przy zanurzeniu bed ustępuje Hero. |
| Dwa `channel-switch` | `1649` i `1816,5`, oba kierunki | Akcent kanału z kotwicy TV. |
| Ruch kamery i przestrzeń | Zmiana `vh`, prędkości i obrotu wieży | Syntezowany niski szum ruchu, aktualizacja pozycji i orientacji słuchacza, pogłos zależny od pomieszczenia. Skok powyżej `40 vh` i `2500 vh/s` pomija burst zdarzeń. Szybka jazda ogranicza jednoczesne strzały do priorytetowego. |
| Menu, album i przewijanie taśmy | Otwarcie/zamknięcie menu lub albumu, `seek-start` i `seek-end` | Menu i album mają warianty `deep-whoosh`, filtry `850/1600 Hz`. Przewijanie taśmy ustawia `520 Hz`, wycisza fragment i zamraża sterownik zdarzeń. `seek-rate` jest pusty. |
| Beczka i audition | Zmiana centrum i `340 ms` postoju | Mikroklik beczki. Ujawniony utwór jest ładowany z manifestu na żądanie, ukryty wygasza poprzedni. Klucz żądania unieważnia stary wybór przy zamknięciu. |
| UI, CRT i DVD | Klik, hover CRT, copy, `M`/`SoundToggle`, obrót/otwarcie | Ogólny klik UI gra ceramiczną próbkę, hover CRT daje tick, copy dwa ticki w odstępie `75 ms`. Toggle zmienia wysokość próbki kliknięcia. Ogólny hover dochodzi do pustego `synth.hover()`, a dedykowany `dvd-action` jest pusty. Przyciski DVD zachowują ogólny klik. |
| Karta i wyciszenie | `visibilitychange`, `SoundToggle` | Ukrycie pauzuje źródła i zawiesza kontekst. Mute wygasza warstwy oraz planuje zawieszenie po `600 ms`. Włączenie przy otwartej beczce gubi wybór utworu. |

**Najważniejsza anomalia:** `setOn(false)` zeruje `E.albumOpen` i czyści aktywny utwór (`src/audio/engine.js:930`). Stan dialogu React nadal jest otwarty, a efekt audition zależy od zmiany utworu (`src/story/overlays/AlbumScene.jsx:85`). Po `M → M` sterownik widzi wieżę jako aktywną i odtwarza jej fragment. Zmiana pozycji w beczce ponownie uruchamia ścieżkę audition.

### 3. Rejestr błędów i tarcia UX (Audyt #2)

| Priorytet | Gdzie i jak odtworzyć | Wpływ na ocenę |
|---|---|---|
| `P0` | **Bramka.** Otwórz `/pl`, poczekaj na `STOP`, ustaw fokus na `Z dźwiękiem`, naciśnij Spację. Bramka pozostaje. Przejdź Tabem za drugą opcję. Fokus trafia na ukryte rozdziały. | Pierwsza wymagana interakcja łamie podstawowy kontrakt klawiatury. Bloker przed zgłoszeniem i duże odjęcie w Usability. |
| `P0` | **Menu i modale.** Otwórz menu na Albumach, przejdź Tabem przez `SITE BY ITOM`. Następny fokus trafia na wiersz Nowej Fali pod menu. Otwórz menu przy aktywnej trackliście, by otrzymać dwa jednoczesne `aria-modal`. | Użytkownik może aktywować kontrolki zasłoniętej warstwy. Obciąża Time-to-task, A11y i DEV. |
| `P1` | **Audio albumu.** Włącz dźwięk, otwórz Nową Falę, zatrzymaj beczkę na utworze, naciśnij `M`, odczekaj, naciśnij `M`. Beczka pokazuje ten sam tytuł, a sieć i element audio wskazują fragment okładki. | Audio jest częścią obietnicy projektu. Rozjazd między wyborem a odtwarzaniem uderza jednocześnie w Usability i DEV. |
| `P1` | **Zimny start.** Odpal `/` bez cache. Czekasz około `7,18 s` na decyzję o dźwięku, a przeglądarka pobiera prawie `5 MB` BIN/GLB/glTF przed wejściem. Przy pierwszym Singlu pojawiła się przerwa `278–368 ms`. | Koszt jeszcze przed rozpoczęciem doświadczenia. Duże odjęcie za responsywność i DEV. |
| `P1` | **Sterowanie taśmą.** Impuls `−8 px` na szczycie przenosi do odpowiednika końca. Przy snapie Hero → Singiel pojedyncza silna kontra nie zmieniła celu z `1818 px`. | Słabnie poczucie kontroli w głównym mechanizmie całej strony. |
| `P1` | **Rendering przy stresie.** Wykonaj serię długich skoków i szybkich zmian kierunku. W jednym z przebiegów Chromium zgłosił pięć `GL_INVALID_OPERATION` związanych z renderowaniem do używanej tekstury. Podejrzana ścieżka: `Compositor.jsx:638` renderuje Studio do `worldRT`, podczas gdy materiał soczewki ma dostęp do `worldTex` (`Studio.jsx:1216`). | Ryzyko dla oceny DEV. |
| `P1` | **Reduced motion i landscape.** Ustaw `reduce` i przejdź do Kliniki lub TV. Nadal przemieszcza się pełnoekranowa kamera. W `844 × 390` otwórz Kontakt i spróbuj odczytać drobne wiersze lub wybrać `COPY`. | Ograniczony dostęp do treści i działania kontaktowego. Odjęcie w Usability i Design. |
| `P1` | **ENG i 404.** Pobierz HTML `/eng`, wyłącz JS, a potem otwórz `/eng/test-404`. Zobaczysz polski canonical/OG i polski fallback, a dla błędu odpowiedź `200`. Przełącz język na ekranie 404, by uzyskać polską treść pod prefiksem ENG (`wrangler.jsonc:12`, `index.html:19`). | Tarcie dla zagranicznego jurora, podglądów i indeksowania. Odjęcie w Content i DEV. |
| `P2` | **DVD i bieżąca hierarchia.** Przeciągnij pudełko z `(545,445)` do `(1121,445)` w `1440 × 900`. Tekst i przyciski w HUD dostają natywne zaznaczenie. Użyj lupy na najmniejszym nadruku. Aberracja barwna bywa mocniejsza niż poprawa czytelności. | Widoczne szwy między sceną a dokumentem. Strata w Design na poziomie polish. |
| `P2` | **Małe etykiety i ścieżki wyjścia.** W Hero obserwuj `SOUND` przy jasnej typografii. Na Singlu porównaj klik Spotify i Tidal. W albumie zamknij beczkę przez `Esc` i sprawdź fokus. | Dodatkowy koszt przy prostych działaniach. W szczególności użytkownik klawiatury musi po zamknięciu odnaleźć miejsce ponownie. |

### 4. Symulacja jury Awwwards (Audyt #2 — 24 głosy, odrzucono 3 najdalsze od średniej, n = 21)

| # | Archetyp | Design | Usability | Creativity | Content | DEV | Wynik |
|---:|---|---:|---:|---:|---:|---:|---:|
| 1 | Creative Dev | 7,9 | 6,1 | 8,5 | 6,9 | 7,3 | 7,38 |
| 2 | Creative Dev | 7,8 | 6,2 | 8,3 | 6,8 | 7,1 | 7,32 |
| 3 | Creative Dev | 8,0 | 5,9 | 8,5 | 6,8 | 7,2 | 7,35 |
| 4 | Agency CD | 7,9 | 6,1 | 8,2 | 6,8 | 6,7 | 7,31 |
| 5 | Agency CD | 7,8 | 6,2 | 8,1 | 6,9 | 6,6 | 7,29 |
| 6 | Agency CD | 8,6 | 6,9 | 8,9 | 7,5 | 7,8 | 8,04 |
| 7 | UI/Brand | 7,8 | 6,2 | 7,7 | 6,7 | 6,5 | 7,19 |
| 8 | UI/Brand | 7,7 | 6,1 | 7,9 | 6,8 | 6,6 | 7,17 |
| 9 | UI/Brand | 8,0 | 6,0 | 7,8 | 7,1 | 6,7 | 7,27 |
| 10 | UX Lead | 7,4 | 5,9 | 7,7 | 6,8 | 6,4 | 6,95 |
| 11 | UX Lead | 7,7 | 5,6 | 7,9 | 6,7 | 6,4 | 7,01 |
| 12 | UX Lead | 7,6 | 5,8 | 7,8 | 6,9 | 6,4 | 7,03 |
| 13 | Motion Director | 8,0 | 6,2 | 8,5 | 6,9 | 7,1 | 7,45 |
| 14 | Motion Director | 7,9 | 6,1 | 8,4 | 6,8 | 7,0 | 7,35 |
| 15 | Motion Director | 7,8 | 6,0 | 8,5 | 7,0 | 7,0 | 7,32 |
| 16 | Perf/A11y Purist | 7,4 | 5,5 | 7,8 | 6,7 | 6,0 | 6,84 |
| 17 | Perf/A11y Purist | 7,5 | 5,5 | 7,9 | 6,8 | 6,1 | 6,91 |
| 18 | Perf/A11y Purist | 6,9 | 4,7 | 7,4 | 6,4 | 5,4 | 6,29 |
| 19 | Minimalist | 7,5 | 5,9 | 7,8 | 6,7 | 6,5 | 7,00 |
| 20 | Minimalist | 7,6 | 6,0 | 7,9 | 6,9 | 6,5 | 7,11 |
| 21 | Minimalist | 7,5 | 6,1 | 7,8 | 6,6 | 6,6 | 7,05 |
| 22 | Harsh Veteran | 7,6 | 5,8 | 8,0 | 6,7 | 6,5 | 7,05 |
| 23 | Harsh Veteran | 7,5 | 5,9 | 7,9 | 6,8 | 6,5 | 7,03 |
| 24 | Harsh Veteran | 6,8 | 5,0 | 7,4 | 6,0 | 5,8 | 6,30 |
| — | **Średnia po odrzuceniu** | **7,71** | **5,96** | **8,04** | **6,81** | **6,65** | **7,16** |

**Rozliczenie odjęć (Audyt #2):**
- **Design 7,7 (`−2,3`):** `−0,5` kolizja skali nagłówka i headera w Hero · `−0,4` czytelność CRT w landscape · `−0,4` wygaszone fragmenty tekstu Kliniki · `−0,3` zaznaczenie podczas dragu i zaobserwowany przelot HUD-u · `−0,4` konkurencja okładki, wstęg i indeksu w ruchu · `−0,3` kontur RA2EM na świetlistym tle.
- **Usability 6,0 (`−4,0`):** `−0,7` klawiatura na bramce i w menu · `−0,5` koszt wejścia · `−0,5` niedokończone reduced motion · `−0,5` top-wrap i kontra snapu · `−0,5` błędny unmute · `−0,4` małe cele landscape · `−0,4` dwa modale i utrata fokusu po zamknięciu · `−0,3` uboższa obsługa klawiaturą na 404 · `−0,2` powtórny wybór usługi na smartlinku.
- **Creativity 8,0 (`−2,0`):** `−0,6` podobny sposób odkrywania kolejnych treści przez postój kamery i odsłonięcie HUD-u · `−0,5` lupa robi wrażenie, ale drobny nadruk pozostaje trudny do czytania · `−0,4` morphy Kliniki zmieniają obraz bardziej niż sposób eksploracji biografii · `−0,3` kanały CRT opierają się głównie na tej samej siatce linków · `−0,2` gest przewijania w górę ma koszt orientacji nieproporcjonalny do efektu.
- **Content 6,8 (`−3,2`):** `−0,7` trzy krótkie akapity biografii przy długości całej sekwencji Kliniki · `−0,5` dwa różne CTA prowadzą do tego samego smartlinku · `−0,5` polskie metadane i fallback ENG · `−0,5` mieszany język drobnych nadruków książeczki · `−0,4` część treści 404 dostępna tylko przez ekran CRT · `−0,3` informacja o fanowskim charakterze słabo widoczna na pierwszym ekranie · `−0,3` fizyczny tył i cyfrowa tracklista pokazują różny zakres zapowiedzi bez wyjaśnienia.
- **DEV 6,7 (`−3,3`):** `−0,8` payload bramki i pierwsze długie klatki · `−0,6` ostrzeżenia pipeline’u WebGL · `−0,6` focus i warstwy modalne · `−0,5` stan audio po unmute · `−0,4` geografia canonical i soft 404 · `−0,4` zachowanie kamery w reduced motion.

**Werdykt (Audyt #2):** Honorable Mention (`7,16`), o `0,04 pkt` poniżej przedziału „styk SOTD”. DEV (`6,65`) poniżej progu `>7`.

### 5. TOP 5 HIGH-ROI FIXES (Audyt #2)

1. **Domknąć klawiaturę i dialogi** (`+0,45 Usability`, ok. `+0,14` ważonego): natywna Spacja na bramce, wyłączenie z fokusu zasłoniętych kontrolek, jeden aktywny modal, przywracanie fokusu po zamknięciu.
2. **Odblokować Hero przed ładowaniem reszty taśmy + usunąć sprzężenie render targetu** (`+0,35 Usability`, `+0,10 Design`, ok. `+0,15` ważonego): bramka zależna od 1. klatki Hero, reszta doładowywana przed użyciem, zero ostrzeżeń GL.
3. **Zachować wybrany utwór podczas mute** (`+0,25 Usability`, `+0,10 Creativity`, ok. `+0,10` ważonego): uniezależnić stan dialogu/utworu od globalnego wyciszenia, żeby `M → M` nie włączało snippetu Wieży.
4. **Oddać sterowanie widzowi** (`+0,20 Usability`, `+0,25 Design`, ok. `+0,16` ważonego): pierwsza kontra przerywa snap, próg świadomego top-wrapu, spokojny tryb `reduce`, czytelny Kontakt w landscape `844 × 390`.
5. **Dowieźć dwie pełne wersje językowe od pierwszej odpowiedzi** (`+0,45 Content`, `+0,05 Usability`, ok. `+0,06` ważonego): osobne heady/fallbacki, HTTP 404 dla błędnych ścieżek, synchronizacja URL 404, poprawa CTA i etykiet tekstur.
