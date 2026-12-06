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

## CZĘŚĆ 2: ULEPSZENIA WIZUALNE I INTERAKTYWNE (POMYSŁY UŻYTKOWNIKA — NA PÓŹNIEJ)

### 1. Żywy pędzel z prawdziwą fizyką i pędem (styl Lando Norris / fluid ribbon) w Hero i przez CAŁĄ stronę
- **Hero (S1):**
  - Przerobić ślad `trailA/trailB` (`Compositor.jsx` + `TRAIL_FRAG` w `heroShaders.js`) na **prawdziwy pędzel z bezwładnością, pędem kątowym, zmienną grubością od prędkości i delikatną adwekcją (semi-Lagrangian fluid smear / momentum ribbon)** zamiast prostego punktu na sprężynie.
  - Szybki zamach myszą zostawia dynamiczną, zwężającą się smugę z organicznym „ogonem”, który jeszcze przez moment płynie siłą bezwładności po zatrzymaniu dłoni (jak płynny ślad na stronie Lando Norrisa).
- **Globalny pędzel ze spersonalizowaną rolą w KAŻDEJ sekcji:**
  - **S1 Hero:** Zmywa dither / wywołuje czysty obraz + płynne rozciągnięcie chromatyczne (momentum smear).
  - **S3 Nowa Piosenka (Singiel):** Ten sam pędzel nie tylko wywołuje okładkę na kafelku głównym, ale **fizycznie trąca i wprawia w lekki obrót/dryf pobliskie latające odłamki kafelków (`TileWall` / `HeroTile`)** w promieniu wiązki kursora (impuls pędu przekazywany do pozycji/rotacji odłamków!).
  - **S5 Dyskografia (Wieża Albumów):** Pędzel zostawia subtelny ślad zakłócenia/magnetyzmu na 3D okładkach (delikatny tilt/specjalny błysk krawędzi + lekkie ugięcie pędem wstęgi 3D obok kursora).
  - **S6 O mnie (Klinika):** Pędzel przechodzi płynnie w naszą spójną, jednolitą falę 3D na chmurze kropek (wspólny wektor prędkości i pędu z resztą strony!).
  - **S7 Merch (3D DVD Box):** Pędzel przełącza się w krystaliczną lupę optyczną z wygładzonym bezwładnym prowadzeniem (zamiast sztywnego 1:1 przyklejenia do kursora).
  - **S8 CRT TV (Kontakt):** Kursor działa jak namagnesowanie kineskopu (subtelne lokalne przyciąganie linii skanowania / degauss glow w miejscu najazdu na szkło CRT).

### 2. Interaktywna deformacja tła wewnątrz otwartego Albumu (`AlbumScene`)
- Gdy użytkownik otworzy dowolny album (`AlbumScene`), tło 3D (rozpuszczona w ditherze okładka albumu) reaguje żywo na ruch kursora oraz na prędkość kręcenia beczką tracklisty:
  - płynna deformacja UV / fala dyspersji z tym samym silnikiem pędu co w Hero (`tTrail`),
  - delikatny impuls wizualny zsynchronizowany z `getSoundLevel()` (bas / energia aktualnie odsłuchiwanego utworu delikatnie pulsuje głębią tła i poświatą aktywnego wiersza!).

---

## CZĘŚĆ 3: PROPOZYCJE „SOTM CRAFT & SIGNATURE MOMENTS” (NA POZIOM 8.30+)

1. **Audio-Reaktywna Fizyka i Dither (`getSoundLevel()` w shaderach):**
   - Mamy już gotowy `AnalyserNode` (`getSoundLevel()` w `src/audio/sound.js`)! Podpięcie subtelnego, wygładzonego `uAudioLvl` do:
     - lekkiego pulsowania szczelin pęknięć ściany w S2 przed wybuchem,
     - żywej poświaty aktywnego utworu i deformacji tła w `AlbumScene`,
     - delikatnego oddechu gęstości kropek w S6 Klinice (gdy gra `Gdzie mój dom?`),
     - migotania poświaty lampy kineskopu w S8 CRT.
   - Zero „dyskoteki” — wyłącznie kinowe, ledwo wyczuwalne mikro-reakcje (jak Active Theory / Lusion), które sprawiają, że strona z dźwiękiem żyje zupełnie inaczej.

2. **CRT Teletekst Easter-Egg (`P200` / `P300`):**
   - Na ekranie CRT w S8 dodać 1–2 ukryte podstrony Teletekstu (np. kliknięcie `LOST MEDIA` lub klawisze `1`/`2`/`3` na klawiaturze przełącza `P100 KONTAKT` → `P200 ARCHIWUM / DYSKOGRAFIA` → `P300 CREDITS & TECH STACK` z analogowym efektem „szukania strony” P101..P300). Jurorzy Awwwards uwielbiają nagrody za ciekawość.

3. **Fizyczny „Degauss” kineskopu przy wejściu w S8 oraz przy zmianie języka `PL ↔ ENG` na CRT:**
   - Krótka, 350-milisekundowa fala rozmagnesowania RGB (jak naciśnięcie przycisku DEGAUSS w starym monitorze Sony Trinitron) z subtelnym dźwiękiem cewki — natychmiast podbija **Creativity** i zapada w pamięć.

4. **Odcisk prędkości scrolla na typografii (Kinetic Type Slant / Tracking):**
   - W S5 Wieża (split-flap / tytuły) i w `AlbumScene` (beczka) dodać subtelne pochylenie/rozciągnięcie glifów proporcjonalne do prędkości kręcenia (`vel`), które wraca elastycznie do zera na postoju.

5. **Mikro-interakcja „Kliknij i przytrzymaj” na Hero (`Hold to Charge`):**
   - Poza samym scrollem, przytrzymanie przycisku myszy na Hero mogłoby subtelnie napinać pęknięcia ściany i pędzel (dając użytkownikowi natychmiastowy „wow” feedback już w 3. sekundzie strony).

---

*Po wdrożeniu wybranych pozycji z tej listy: ponowny deploy i świeża potrójna runda audytu (Antigravity + Codex + Claude) + obowiązkowy ręczny test na iPhonie (Safari) i MacBooku (trackpad + słuchawki).*
