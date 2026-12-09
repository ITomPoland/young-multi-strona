# BACKLOG POPRAWEK, RUNDA 3: `youngmulti.itomdev.com`

**Data:** 6 grudnia 2026 · **Commit audytowany:** `35c4faa`
**Źródła:** trzy niezależne audyty Awwwards (Fazy 0–6) + Twoje uwagi po lekturze:

| Audyt | Wynik | Werdykt | DEV |
|---|---:|---|---:|
| Claude (Playwright + Chrome 158, RTX 2070 SUPER, analizator WebAudio) | **7.54** (D 7.72 · U 6.91 · C 8.24 · Ct 7.28) | SOTD, dolna półka | ~7.3 |
| ChatGPT (proxy + Chromium, ślady sieci i audio) | **7.35** (D 7.76 · U 6.30 · C 8.19 · Ct 7.16) | Honorable Mention / styk SOTD | 6.9 |
| Gemini (teamwork, Playwright GPU) | **7.55** (D 7.68 · U 7.13 · C 7.96 · Ct 7.49) | SOTD | 7.9 |
| **Konsensus** | **~7.48** | **styk SOTD → SOTD** | **~7.4** |

**Wniosek:** kreatywność jest na poziomie SOTD/SOTM we wszystkich trzech audytach. Wynik ciągnie w dół **Usability (6.3–7.1)**: jeden błąd w albumach, ciężki start, drobne tarcia mobile i a11y. Cel po domknięciu P0+P1: **~7.85–7.95** (mocny SOTD, pewny DEV Award).

### STATUS (10.12.2026)

**Zrobione (zweryfikowane na lokalnym buildzie, Playwright + Chrome):**
- **R3-01** zły album: panel bez `mode="wait"`, „Tracklista” czyta indeks w chwili kliknięcia, klik w wiersz zapamiętuje album docelowy na czas przelotu. Repro A 8/8 OK, w trakcie przelotu panel od razu pokazuje i otwiera cel.
- **R3-02** napis hero: za sylwetką wyśrodkowany w pionie i na pełnej szerokości, gdy wysokość pozwala; przed sylwetką (`isTextFront`, też telefon w poziomie) na dole nad cue. Sprawdzone na 1024×768, 1100×1000, 1280×1024, 1366×1024, 1440×900, 2560×1080, 844×390, 390×844.
- **R3-03 (częściowo)** lagi po wejściu:
  1. tekstury (portret, klinika, TV, DVD, okładki, hero) dekodowane poza głównym wątkiem (`src/lib/rawTexture.js`, `createImageBitmap`): `texSubImage2D` 329 → ~80 ms;
  2. bramka dźwięku czeka, aż shadery sceny hero skompilują się pod preloaderem (`worldCompiled`): znika ~0.5 s przycięć zaraz po PLAY, bramka ~0.45 s później;
  3. Wieża kompiluje shadery i wysyła okładki do GPU w tle (`compileAsync`), zanim kamera dojedzie;
  4. późne sceny (Wieża, Studio, TV) montują się już za bramką, gdy ktoś wybiera dźwięk;
  5. produkcja bez `checkShaderErrors`.
  - **Wynik:** kliknięcie po 2.5 s na bramce daje **0 przycięć po PLAY** (maks. klatka 35 ms, było 333 ms). Kliknięcie natychmiast daje 111/68/366/75 ms (było 534/157/139/374/99).
  - **Zostaje:** ~350 ms czystego JS w Studio (losowanie kształtów `aboutShapes.makeShapes` + `packHeadParticles`), które przy natychmiastowym kliknięciu trafia ~1.2 s po PLAY. Następny krok: przenieść to do Web Workera (albo pociąć na klatki).
- **R3-04** Space nie zamyka albumu (fokus na dialogu, pierwszy Tab na „Zamknij”).
- **R3-07** jeden whoosh przy zamknięciu albumu (deduplikacja w `engine.js`).
- **R3-09** teletekst mobile: `BOOKING·KONC.` + `KOPIUJ` od kolumny 18.
- **R3-12** lupa tylko nad pudełkiem (po otwarciu też nad książeczką): `Studio.jsx` (`merchBoxRect`) + `Compositor.jsx`.
- **R3-17** licznik bramki `TAPE = 1900`.
- **R3-18** `og:url` na `/pl`.

- **Optymalizacja assetów (10.12.2026):**
  - kropki głowy w formacie MHD2 (`multi-head-dots-v2.bin`, normale oct8, 3.12 → 2.08 MB), pobierane przez Range według sprzętu: telefon ~0.65 MB, zintegrowane GPU ~1 MB, desktop ~1.84 MB (`scripts/head-dots-v2.mjs`, `prepare-head.mjs` zapisuje już MHD2);
  - `.glb` / `.gltf` / `.bin` serwowane jako brotli przez worker (bliźniaki `.br` z `vite.config.js`, `run_worker_first` dla `/studio/*` i `/tv/*`): `multi-head.glb` 783 → 528 KB, modele TV ~3× mniejsze;
  - portret, okładka singla i pusty pokój hero: JPEG → WebP q82 (−276 KB; `multi-portrait.jpg` zostaje tylko dla JSON-LD).
  - **Po wdrożeniu do sprawdzenia na produkcji:** `curl -I -H "Accept-Encoding: br" https://youngmulti.itomdev.com/studio/multi-head.glb` → `content-encoding: br`.
  - **Dalej możliwe:** wideo hero VP9/AV1 (~−0.4 MB przed bramką), KTX2 dla 2048 px (pamięć GPU na telefonach).

**Dalej otwarte:** R3-03 (Worker dla Studio), R3-05, R3-06, R3-08, R3-10, R3-11, R3-13 … R3-29 (poza zrobionymi wyżej).

Legenda źródeł: `[C]` Claude · `[G]` ChatGPT · `[Gm]` Gemini · `[TY]` Twoja uwaga. **Status „potwierdzone”** = sprawdzone w kodzie i/lub odtworzone w przeglądarce w tej sesji.

---

## 0. DECYZJE AUTORA: NIE RUSZAĆ

Te punkty audyty zgłaszały, ale zostają świadomie:

- **Okładka singla wywołuje się dopiero pod kursorem** (`HeroTile.jsx:107`). Zamierzony efekt. *(zgłosił [C])*
- **Justowany tekst w „O mnie”** (`StorySection.css:1194`). Zamierzony zabieg. *(zgłosił [C])*
- **Polska tylna okładka DVD na `/eng`** (`lost-media-dvd-back.webp`). Autentyczne polskie wydanie (EXT-02 z rundy 2). Zgłaszały ją jeszcze [G] i [Gm] z kosztem do −0.35 Content. Ryzyko znane, decyzja bez zmian.
- **Brak plakietki „fan concept” w pierwszym kadrze.** Status jest w meta, menu i O mnie (EXT-04).
- **Napisy marki** `SITE BY ITOM ↗` i `YFL // DVD BOX EDITION` mogą zostać po angielsku w PL (nazwa własna / druk na produkcie). Zmiana tylko, jeśli chcesz.

---

## 1. P0: BLOKER SOTD

### R3-01 · „Tracklista” otwiera zły album `[C][G]` (potwierdzone, odtworzone 2/4)
- **Gdzie:** `src/story/overlays/AlbumsOverlay.jsx:379` (`<AnimatePresence mode="wait">`), `:392` (`onClick={(e) => openAlbum(detailIdx, e)}`), `:345` (`const detailIdx = near`)
- **Co się dzieje:** panel szczegółów pod listą (opis + przycisk „Tracklista”) zostaje na poprzedniej płycie. Przy `mode="wait"` wychodzący panel żyje jeszcze ~300 ms, a przy szybkich zmianach klucza framer-motion potrafi się zablokować na starym. Jego przycisk ma w domknięciu stary `detailIdx`.
- **Repro A (Claude):** 1440×900 → menu „O mnie” → menu „Albumy” → po 2.2–3.5 s klik w wiersz **Toxic**. Wiersz TOXIC jest podświetlony, a panel pokazuje „Całość: Fast Life Sharky…” (TRAP AFTER DEATH). „Tracklista” otwiera TRAP AFTER DEATH i cofa kamerę 730 → 650 vh.
- **Repro B (ChatGPT):** `/eng`, start na Nowej Fali → wybierz Trapstar → **od razu** „Tracklist” → otwiera się NOWA FALA (podobnie TAD → otwiera Trapstar).
- **Repro C:** klik w wiersz albumu, a w trakcie przelotu kamery klik „Tracklista” → otwiera album, który akurat mija kamera, i zawraca kamerę.
- **Plan naprawy:**
  1. Panel bez `mode="wait"`: zwykły crossfade (stary i nowy nałożone, `position: absolute` na wychodzącym) albo `mode="popLayout"`. Wychodzący panel dostaje `pointer-events: none` / `inert`.
  2. `onClick` nie bierze indeksu z domknięcia. Czyta go z refa w momencie kliknięcia: `nearRef.current` (albo `pendingTargetRef.current`, jeśli trwa przelot po kliknięciu wiersza).
  3. `goTo(i)` (klik w wiersz) zapisuje `pendingTargetRef = i` do końca `glideTo`. „Tracklista” w tym czasie otwiera **cel** i pokazuje jego opis od razu, zamiast albumów mijanych po drodze.
- **Odbiór:** dla każdej z 5 płyt, także przy kliknięciu „Tracklista” 0–500 ms po wyborze wiersza i w trakcie przelotu, zgadzają się tytuł dialogu, okładka, tracklista i odsłuch. Repro A powtórzone 10× daje 0 rozjazdów.
- **Wpływ:** +0.25…0.40 Usability · +0.15…0.25 DEV

---

## 2. P1: WYRAŹNE TARCIE / RYSY

### R3-02 · Napis YOUNG MULTI w hero: zła pozycja na ekranach prawie kwadratowych i na telefonie w poziomie `[TY]` (potwierdzone na zrzutach) + `[Gm]` (kolizja z headerem na 844×390)
- **Gdzie:** `src/story/hero/typography.js:20-24` (`isTextFront`), `:63` (wybór układu: `aspect < TEXT_FRONT_MAX_ASPECT`), `:76-77` (układ „przed”), `:94` (`top = top0`, czyli zawsze do góry); wywołanie w `src/story/Compositor.jsx:419`; przełącznik warstwy w `Compositor.jsx:758, 843` (`uTextFront`)
- **Co się dzieje (zrzuty 1024×768, 1100×1000, 1280×1024, 1366×1024, 844×390):**
  1. W układzie poziomym (`aspect ≥ 1`) napis jest zawsze przyklejony do górnej krawędzi siatki (`top = grid.inkTop`). Na 16:9 / 16:10 tego nie widać, bo napis wypełnia prawie całą wysokość. Na ekranach bliskich kwadratowi napis wisi u góry, a **dolne 40–50% kadru jest puste**.
  2. **Dwa różne warunki:** `isTextFront()` mówi „przed sylwetką” dla `aspect < 1` **lub** `krótszy bok ≤ 500 px` (telefon w poziomie). Natomiast wybór układu w `renderTypographyCanvas` patrzy tylko na `aspect < 1`. Na 844×390 napis stoi **przed** Multim, ale ma układ „z góry”, więc wchodzi pod header (`SKLEP ↗` / `DŹWIĘK` na literach).
  3. Ultrawide 2560×1080: napis jest ograniczony wysokością (węższy niż ekran) i też przyklejony do góry.
- **Docelowa reguła (Twoja):**
  - **Napis PRZED sylwetką** (telefony portret i poziom, wszystko z `isTextFront() === true`) → **na dole**, jak dziś na telefonach w pionie.
  - **Napis ZA sylwetką** (desktop, tablety w poziomie, ekrany prawie kwadratowe) → **na środku w pionie**.
  - **Kiedy wysokość pozwala → na całą szerokość** (YOUNG na pełne `n` kolumn, tak jak w Operze na Twoim ekranie). Dopiero gdy pełna szerokość się nie mieści w wysokości, zmniejszać o 2 kolumny (to robi już dzisiejsza pętla).
- **Plan naprawy:**
  1. W `renderTypographyCanvas` zamienić warunek `aspect < TEXT_FRONT_MAX_ASPECT` (`:63`) na `isTextFront(width, height)`, żeby warstwa (shader) i układ (canvas) zawsze się zgadzały.
  2. **Gałąź „przed”** dla telefonu w poziomie (aspect > 1, krótszy bok ≤ 500): wysokość bloku z limitem ok. `0.42–0.48 × height`, wybór najszerszej pary, która się mieści, i `top = grid.bottom - lock.h`, czyli nad cue „Przewiń” i paskiem `.tt-mob-bar`. Pilnować `top ≥ dół headera + odstęp`. Portret zostaje jak jest (`:76-77`).
  3. **Gałąź „za”:** pętla jak dziś (od pełnych `n` kolumn w dół, aż `p.h <= roomH`), potem wyśrodkowanie w pionie: `top = top0 + (roomH - lock.h) * 0.5`. Optycznie można dać `0.46–0.48`, bo MULTI jest cięższe. **Zgodnie z regułą siatki z `?grid`** zaokrąglić `top` do rytmu wierszy siatki / linii bazowej (`gridMetrics`, `inkMetrics`), żeby atrament dalej siedział na liniach.
  4. Sprawdzić miejsca, które dziedziczą pozycję napisu: tekstura hero w telewizorze (ECHO, kanał 2 i nurkowanie w ekran), maska sylwetki w `heroShaders.js` (`uTextFront`), rozpad w S1. Pętla ma lądować w identycznym kadrze (ECHO.loop = story-vh 0).
  5. Przy okazji ten fix rozwiązuje większość kontrastu headera na hero (R3-11): na kwadratowych ekranach litery odjadą od `SKLEP` / `DŹWIĘK`.
- **Odbiór (zrzuty hero po PLAY):** 1024×768, 1100×1000, 1280×1024, 1366×1024 → blok YOUNG MULTI wyśrodkowany w pionie, na pełnej szerokości siatki (o ile się mieści), bez pustej połowy kadru. 1440×900 i 1920×1080 → bez zauważalnej zmiany (już wypełnione). 2560×1080 → wyśrodkowany w pionie. 844×390 → napis na dole, przed sylwetką, nic nie wchodzi pod header. 390×844 → bez zmian. Pętla CRT → hero bez skoku w ostatniej klatce. Siatka `?grid` → atrament na liniach.

### R3-03 · Ciężki start i przycięcia przy pierwszym wejściu w sceny `[C][G][Gm]` (potwierdzone)
- **Dane:** przed bramką 2.1 MB / 42 requesty, bramka gotowa po ~2.1 s [C][Gm]. ChatGPT przez proxy zmierzył ~5 s do pokazania opcji i 3.4 s od kliknięcia do zdjęcia bramki. **W 5 s po bramce dochodzi 9.3 MB** (`multi-head-dots.bin` 3.05 MB, `multi-head.glb` 784 KB, `clinic.glb` 719 KB, `room.webp` 438 KB…). W tym czasie na hero przycięcie klatki do **347 ms**, przy przejściu bramka→hero do 132 ms. Pierwsze wejście w scenę: singiel 236–285 ms, wieża 104 ms, merch 125–132 ms (na RTX 2070; na iGPU będzie gorzej).
- **Plan naprawy:**
  1. Ciężkie zasoby późnych scen (głowa, klinika, CRT) pobierać po `requestIdleCallback` i w kawałkach, a dekodowanie/parsowanie robić poza klatką hero (worker / `createImageBitmap`). Ewentualnie dopiero po pierwszym scrollu, z lekkim placeholderem na wypadek szybkiego skoku z menu (patrz R3-29).
  2. `multi-head-dots.bin`: kwantyzacja pozycji do int16 (+ ewentualnie meshopt / gzip-friendly układ). Cel: 3 MB → ~1 MB.
  3. Prekompilacja shaderów i upload tekstur scen przed wejściem (`renderer.compileAsync` / ciche wyrenderowanie poza ekranem w idle), żeby pierwsze wejście nie robiło skoków > 50 ms.
- **Odbiór:** zimny start bez cache: przed przejęciem hero ≤ 3 MB. Przez 10 s bezczynności na hero żadna klatka > 50 ms. Pierwsze wejście w każdą scenę: maks. klatka < 50 ms (RTX), < 100 ms na laptopie z iGPU.
- **Wpływ:** +0.15…0.35 DEV · +0.10…0.30 Usability

### R3-04 · Space zamyka otwarty album `[C]` (potwierdzone)
- **Gdzie:** `src/story/overlays/AlbumScene.jsx:311` (fokus startowy na „Zamknij”), `src/lib/scrollLock.js:17` (Space przepuszczony na przyciskach)
- **Repro:** otwórz album → naciśnij Space (odruch „przewiń” albo „play”) → album się zamyka.
- **Plan:** fokus startowy na samym dialogu (`tabIndex={-1}` na `.album-scene`, `aria-labelledby` na tytule). Pierwszy Tab prowadzi do „Zamknij”. Alternatywa: Space w dialogu = odsłuch/pauza aktywnego utworu.
- **Odbiór:** Space po otwarciu nie zamyka dialogu. Tab, Shift+Tab i Esc działają jak dziś.

### R3-05 · Snap rusza 1.3–1.5 s po zatrzymaniu `[C]` (potwierdzone pomiarem)
- **Gdzie:** `src/components/SmoothScroll/SmoothScroll.jsx:15` (`IDLE_MS = 260`) i `:54` (`Math.abs(lenis.velocity) > 0.05`)
- **Co się dzieje:** snap czeka, aż długi ogon wygładzania Lenisa spadnie poniżej 0.05. Użytkownik już stoi, a po ponad sekundzie strona sama jedzie 60–80 vh. To odbiera się jak przejęcie scrolla.
- **Plan:** próg prędkości ~0.3–0.5 (albo snap po 150–250 ms od ostatniego zdarzenia wejścia, niezależnie od ogona) i start snapu od bieżącej pozycji z łagodnym easingiem.
- **Odbiór:** od ostatniego zdarzenia kółka do startu snapu ≤ 400 ms. Przerwanie snapu w obie strony nadal działa (dziś działa dobrze).

### R3-06 · Mobile: za małe cele dotykowe i drobny druk HUD `[C][G][Gm]` (potwierdzone)
- **Gdzie:** `.merch-btn` (`StorySection.css:1387`), `.story-albums-open` (`:497`, `:730`), header (`SKLEP ↗` ~21 px wysokości), HUD merchu w landscape (10.2–10.9 px)
- **Pomiary:** 390×844: Obróć 22×21, Otwórz 34×21, Zamów 49×21, „Tracklista” 71×20. 844×390: przyciski merchu ~18 px wysokości, opis 10.2 px.
- **Plan:** obszar klikalny ≥ 44×44 px (pseudo-element `::before` z `inset: -12px`, bez zmiany wyglądu), w landscape HUD ≥ 12–13 px. Obróć/Otwórz mogą dostać ramkę/ikonę, żeby było widać, że to najważniejsza interakcja sekcji.
- **Odbiór:** 390×844 i 844×390: każdy przycisk/link ma hit-box ≥ 44 px, żaden tekst HUD < 12 px.

### R3-07 · Podwójny `deep-whoosh` przy zamykaniu albumu `[Gm]` (potwierdzone w kodzie)
- **Gdzie:** `src/story/overlays/AlbumsOverlay.jsx:232` (`close()` → `soundCue('album', { open: false })`) **oraz** `src/story/overlays/AlbumScene.jsx:130` (cleanup przy odmontowaniu, po animacji wyjścia ~350 ms)
- **Efekt:** dwa odwrócone whooshe w odstępie ~362 ms. Brzmi jak zdublowany trigger.
- **Plan:** zostawić jedno źródło, najlepiej cleanup w `AlbumScene` (pokrywa każdą ścieżkę zamknięcia, także skok z menu), a usunąć wywołanie z `close()`. Sprawdzić, że `trackStop` dalej odpala się od razu przy zamknięciu (dziś robi to `cue('album', {open:false})`).
- **Odbiór:** jedno zamknięcie = jeden `deep-whoosh` w logu `AudioBufferSourceNode.start`.

### R3-08 · Ogłoszenie rozdziału (`aria-live`) zostaje w starym języku `[G]` (potwierdzone w kodzie)
- **Gdzie:** `src/components/TapeTimeline/TapeTimeline.jsx:170-178` (`scheduleAnnounce` ogłasza tylko przy zmianie rozdziału: `if (s.chapter === s.announced) return`)
- **Repro:** `/eng` → Merch → menu → PL, bez scrolla. Region live dalej mówi „Chapter 5 of 6: Merch”.
- **Plan:** przy zmianie `lang` wyzerować `s.announced` i przepisać `el.live.textContent` oraz `aria-valuetext` (`writeAria`) w nowym języku (efekt na `[t]` już istnieje: `api.current.measure()`).
- **Odbiór:** po PL↔ENG bez scrolla region live i `aria-valuetext` są w bieżącym języku.

### R3-09 · Teletekst na telefonie: „BOOKING·KONCERTYKOPIUJ” `[C][G][Gm]` (potwierdzone)
- **Gdzie:** `src/story/tv/teletext.js:82` i `:84`. Etykieta `bookingHeadShort` (16 znaków: kolumny 1–16), a `copyShort` startuje w kolumnie 17, czyli zero odstępu. Teksty w `src/i18n/translations.js:155-160` (EN `:332-333`).
- **Plan:** `copyShort` od kolumny 18 i skrócenie etykiet tak, żeby zostały ≥ 2 spacje (np. `KONCERTY` / `BOOKING`, `BIZNES` / `WSPÓŁPRACA`, EN `BOOKING` / `BUSINESS`).
- **Odbiór:** na 390×844 i 844×390 między etykietą a `KOPIUJ`/`COPY` widać przerwę ≥ 1 znaku. Hit-test kopiowania dalej trafia.

### R3-10 · Wstęga 3D wieży przecina kolumnę lat na liście albumów `[C][G][Gm]` (potwierdzone)
- **Gdzie:** `src/story/world/Tower.jsx` (tor wstęgi) vs `state.current.albumsBox` z `AlbumsOverlay.jsx` (wolna strefa)
- **Repro:** widoczne przy 2560×1440 i 844×390 (u Gemini też 1440×900): taśma „TRAPSTAR 2018 / NOWA FALA 2017” idzie przez `2017 / 2018 / 2019 / 2021`.
- **Plan:** odsunąć tor wstęgi od lewej krawędzi `albumsBox.x0` (margines ~1–2 kolumny) albo zasłonić ją w strefie listy (maska po stronie listy / wstęga za panelem listy z `depthTest`).
- **Odbiór:** na 1440×900, 2560×1440, 844×390 żadna litera wstęgi nie zachodzi na kolumnę lat ani na „Tracklista ↗”.

### R3-11 · Kontrast headera (`SKLEP ↗`, miernik `DŹWIĘK`) na jasnych literach hero `[C][G][Gm]`
- **Gdzie:** `Header.css` (blend `exclusion`), hero
- **Co się dzieje:** „P” w SKLEP i słupki miernika dźwięku giną, gdy pod spodem przechodzi krawędź jasnej litery.
- **Plan:** najpierw R3-02 (to rozwiązuje kwadratowe ekrany i 844×390). Jeśli na 16:10 dalej kłuje: delikatny ciemny gradient pod paskiem headera (8–10% wysokości, tylko na hero) albo minimalnie niższy start bloku YOUNG.
- **Odbiór:** zrzut hero 1440×900 / 1920×1080 / 844×390: każda litera `SKLEP ↗` i miernik czytelne.

---

## 3. P2: POLISH POD SOTM

### R3-12 · Lupa DVD nad pustym tłem `[C][G][Gm]` (zrobisz sam)
- **Gdzie:** `src/story/Compositor.jsx:851-867` (prostokąt `p.x 0.24–0.76`, `p.y 0.18–0.84` na szerokich ekranach)
- **Co się dzieje:** lupa włącza się też w pustej strefie obok pudełka (lewa góra, blisko HUD) i pokazuje pustą bańkę. Dodatkowo lerp `0.14` na klatkę zależy od FPS.
- **Plan:** włączać lupę po trafieniu w rzut pudełka (raycast / prostokąt ekranowy pudełka z `merchBox` + margines), a wygaszać nad HUD i przyciskami. Lerp zależny od `dt` (`1 - exp(-dt*k)`).
- **Odbiór:** lupa tylko nad pudełkiem / otwartym wnętrzem. Nad pustym tłem, HUD i przyciskami jej nie ma.

### R3-13 · Snippety muzyki urywają się po ~18 s i zostaje cisza `[Gm]` (potwierdzone w kodzie)
- **Gdzie:** `src/audio/engine.js:537` (`musicPlay`), `:558` (`el.loop = false`)
- **Repro:** stój na singlu (220 vh) > 20 s → `ended: true` i cisza (bedy są wtedy przyciszone do 0.1×).
- **Plan (do wyboru):** `loop = true` z płynnym przejściem na granicy pętli, **albo** na `ended` oddać miejsce bedowi (`E.music = null`, bedy wracają do pełnego poziomu).
- **Odbiór:** po 60 s postoju na singlu / albumie nie ma ciszy.

### R3-14 · Odsłuch utworu ~12 dB głośniej niż świat `[C]` (zmierzone)
- **Gdzie:** `src/audio/engine.js:684` (`g.gain.setTargetAtTime(0.82, …)`)
- **Dane:** bedy −25…−31 dB RMS, odsłuch w albumie −16…−18 dB.
- **Plan:** gain ~0.35–0.45 (−6…−7 dB) albo normalizacja do poziomu bedów + 3–4 dB.
- **Odbiór:** otwarcie albumu daje skok głośności ≤ 5 dB.

### R3-15 · Wyciszony bed gra dalej po skoku (do ~15 s) `[G]` (potwierdzone w kodzie)
- **Gdzie:** `src/audio/engine.js:494-523` (`silentFor` liczony z `dt` tylko wtedy, gdy wołane jest `setBedsState`), sterownik zamrożony podczas seek (`scrollDriver.js`, `freeze`)
- **Efekt:** element `<audio>` o gainie ~0 dalej dekoduje. Niesłyszalne, ale marnuje CPU i utrudnia diagnostykę.
- **Plan:** pauza po czasie z `ctx.currentTime` / `performance.now()` od momentu, gdy cel spadł do zera, niezależnie od zamrożenia. Na `seek-end` jednorazowo przeliczyć bedy.
- **Odbiór:** po skoku Klinika → Kontakt stary bed ma `paused === true` ≤ 2.5 s po wygaszeniu.

### R3-16 · Dźwięk bramki nie jest pobierany przy wejściu klawiaturą `[Gm]` (potwierdzone)
- **Gdzie:** `index.html:592` (prefetch tylko na `pointerenter`)
- **Plan:** dodać `focus` (fokus i tak startuje na „Z dźwiękiem”), czyli pobrać od razu przy pokazaniu bramki, jeśli fokus jest na tej opcji (~7 KB).
- **Odbiór:** Enter z klawiatury odtwarza `gate-insert` bez opóźnienia.

### R3-17 · Licznik bramki `0:32:20` vs koniec taśmy `0:31:40` `[Gm]` (potwierdzone)
- **Gdzie:** `index.html:296` (`var TAPE = 1940`) vs `src/lib/tapeClock.js:15` (`TAPE_END = ECHO.loop` = 1900)
- **Plan:** `TAPE = 1900` w bramce (albo wstrzyknięcie wartości przy buildzie).
- **Odbiór:** bramka przewija od tej samej wartości, na której kończy się żywa taśma.

### R3-18 · `og:url` na `/pl` wskazuje `/`, a canonical `/pl` `[G][Gm]` (potwierdzone curlem)
- **Gdzie:** `index.html:45` (`og:url` = `/`), `worker/index.js:126-129` (podmienia tylko dla `/eng`)
- **Plan:** `og:url` = `https://youngmulti.itomdev.com/pl` w `index.html` (albo w workerze dla PL).
- **Odbiór:** `curl /pl` daje `og:url` == canonical.

### R3-19 · Sekcja „O mnie” czytelna dla czytników przy `opacity: 0` `[Gm]` (potwierdzone w kodzie)
- **Gdzie:** `src/story/overlays/AboutOverlay.jsx:120` (sam `opacity`, brak `visibility`)
- **Plan:** jak w innych overlayach: `visibility = useTransform(rootOpacity, o => o < 0.02 ? 'hidden' : 'visible')`.
- **Odbiór:** na 0 vh `.story-about` ma `visibility: hidden`.

### R3-20 · `glideTo` ignoruje `prefers-reduced-motion` `[Gm]` (potwierdzone w kodzie)
- **Gdzie:** `src/lib/scrollLock.js` (`glideTo`: bez Lenisa → `window.scrollTo({ behavior: 'smooth' })`)
- **Plan:** przy reduced motion `behavior: 'auto'` (natychmiast) i od razu `onComplete`.
- **Odbiór:** z reduced motion klik w wiersz albumu przenosi natychmiast.

### R3-21 · Brak `inert` na reszcie strony przy menu, albumie i indeksie mobile `[Gm]` (potwierdzone w kodzie)
- **Gdzie:** `WaveMenu.jsx` (dialog bez `inert` tła), `AlbumScene.jsx:121` (jedyne `inert` w kodzie, ustawiane na sobie), `TapeIndex.jsx:60-61`
- **Uwaga:** pułapki Tab działają (sprawdzone), więc to higiena dla czytników ekranu, nie błąd klawiatury.
- **Plan:** przy otwartym dialogu `inert` na `main`, `.tt-desk`, `.tt-mob` (i headerze poza przyciskiem zamknięcia menu).
- **Odbiór:** czytnik / drzewo dostępności przy otwartym dialogu widzi tylko dialog.

### R3-22 · Po przeciągnięciu taśmy fokus zostaje na suwaku i PageDown skacze o rozdział `[G][Gm]` (potwierdzone w kodzie)
- **Gdzie:** `src/components/TapeTimeline/TapeTimeline.jsx:321` (`el.track.focus()` na `pointerdown`)
- **Plan:** fokus tylko przy interakcji klawiaturą. Po skończonym przeciąganiu myszą `blur()` (albo `focus` tylko gdy `e.pointerType !== 'mouse'`).
- **Odbiór:** po przeciągnięciu myszą PageDown przewija stronę jak zwykle.

### R3-23 · Detale audio: laser milknie na postoju, pusty `synth.hover` `[Gm]` (potwierdzone)
- **Gdzie:** `src/audio/scrollDriver.js:305` (`laserOn = … && moving`), `src/audio/synth.js:170` (`hover: () => {}`), `src/audio/uiSounds.js:30`
- **Plan:** laser: cichy hum na postoju (np. 30% poziomu), pełny w ruchu. Hover: zaimplementować bardzo cichy tick albo usunąć wywołanie i stub (martwy kod).

### R3-24 · Ostrzeżenie `THREE.Clock: deprecated` w konsoli `[C][G][Gm]` (EXT-03)
- **Plan:** sprawdzić `npm outdated @react-three/fiber` (czy nowsza v9 używa już `THREE.Timer`). Jeśli nie, zostawić albo przypiąć wersję three bez ostrzeżenia.
- **Odbiór:** czysta konsola przy wejściu.

### R3-25 · `hero-poster-stacked.jpg` pobierany 2× `[C]`
- **Gdzie:** `index.html:542` (`Image()` bez CORS) + `Compositor.jsx:398` (`TextureLoader`, CORS anonymous), dwa różne wpisy w cache
- **Plan:** w bramce `img.crossOrigin = 'anonymous'` (ten sam tryb), albo przekazać obraz z bramki do tekstury.

### R3-26 · Drobne niespójności nazw `[C][Gm]`
- Pasek rozdziałów „Singiel” vs menu „Nowa piosenka” (ujednolicić).
- Fastext CRT w PL: `MAIL / IG / YT` (OK jako skróty uniwersalne; opcjonalnie `MAIL` → `POCZTA`).

### R3-27 · Top-wrap: średni swipe trackpadem na hero teleportuje do Kontaktu `[C]` (do decyzji)
- **Gdzie:** `src/story/overlays/EchoOverlay.jsx:142-147` (próg 420 px, postój ≥ 750 ms)
- **Dane:** muśnięcie (−87 px), jedno i dwa kliknięcia kółka zostają na hero ✓. Swipe ~−714 px (typowy odruch na MacBooku) przenosi na 1818 vh.
- **Opcje:** zostawić (to „pętla taśmy”), albo podnieść próg do ~700–900 px i wymagać postoju ≥ 1.2 s. **[NIEPRZETESTOWANE na prawdziwym trackpadzie.]**

### R3-28 · Lost Media: 7 pozycji w trackliście vs 20 na tyle DVD `[G]` (opcjonalne)
- Etykieta w dialogu już mówi „5 UJAWNIONYCH SINGLI · PEŁNA TRACKLISTA (20 UTW.) WKRÓTCE”. Ewentualnie to samo zdanie przy przycisku „Obróć” albo w opisie merchu.

### R3-29 · Wczesny skok z menu zaraz po PLAY: krótki kadr hero przed doczytaniem sceny `[Gm]` (**nie odtworzone**, do retestu)
- **Gdzie (wg Gemini):** `WaveMenu.jsx:213-222` (`jumpTo` / `glideTo` zamiast `seekToVh`, więc bez pre-mountu scen), `Compositor.jsx:566` (`heroOn`, gdy `s.tv` / `s.studio` jeszcze `null`)
- **Mój retest:** zimny cache, skok do Kontaktu i Merch ~1.1 s po PLAY. Po 400 ms ciemno (fala menu), po 800 ms już właściwa scena, hero nie mignęło. Na wolniejszym łączu lub GPU może wyjść.
- **Plan, jeśli się potwierdzi:** skoki z menu przez `seekToVh` (zasłona szumu `TapeSeek` + pre-mount), a `heroOn` tylko dla `vh < ~400`.

---

## 4. DO RETESTU (zgłoszone pojedynczo, niepotwierdzone)
- `[G]` `Space` na angielskiej bramce na „Without sound” dało `Sound [pressed]` (1 próba, zwykły klik był OK).
- `[G]` Po szybkim skoku wstecz z otwartego DVD do „O mnie” chwilowo tekst biografii na widocznym pudełku i stary rozdział na taśmie (stan sam ustępował).
- `[G]` `06 Contact` na prawym pasku w trakcie pętli zostawił stronę na Singlu (1 próba).
- `[G]` HUD `?perf` w wieży 46–58 fps (u Claude i Gemini 144 fps na tym samym GPU): sprawdzić na słabszym sprzęcie.

## 5. CZEGO ŻADEN AUDYT NIE SPRAWDZIŁ (EXT-05)
Odsłuch na słuchawkach/głośnikach, prawdziwy iPhone (Safari: audio, gest DVD, blokada ekranu), prawdziwy trackpad MacBooka (R3-27), laptop z iGPU (R3-03), Firefox/Safari, czytnik ekranu (NVDA/VoiceOver).

---

## 6. PROPONOWANA KOLEJNOŚĆ

| Sprint | Zakres | Ryzyko | Oczekiwany efekt |
|---|---|---|---|
| **A: szybkie i pewne** | R3-01, R3-02, R3-04, R3-07, R3-09, R3-12, R3-16, R3-17, R3-18 | niskie | usunięty bloker, poprawiony hero na kwadratowych ekranach i telefonie w poziomie, czystsze audio |
| **B: odczuwalny UX** | R3-05, R3-06, R3-08, R3-10, R3-11, R3-13, R3-14, R3-19, R3-20, R3-22 | średnie (snap, wstęga) | +0.3…0.4 Usability |
| **C: wydajność** | R3-03 (+ ewentualnie R3-29) | wyższe (ładowanie scen) | DEV Award z zapasem |
| **D: polish** | R3-15, R3-21, R3-23…R3-28 | niskie | domknięcie listy pod SOTM |

**Po każdym sprincie:** zimny start bez cache (1440×900 i 390×844), przejazd 0→100% + pętla, otwarcie każdego albumu (także szybkie kliknięcie „Tracklista” po wyborze wiersza), zmiana PL↔ENG w środku strony, konsola = 0 błędów.
