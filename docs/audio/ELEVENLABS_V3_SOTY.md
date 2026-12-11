# ElevenLabs SFX v3 — Paczka SOTY dla Young Multi (Igloo × Overworld × Lusion × Santioni)

Paczka stworzona bezpośrednio na bazie rozbiórki kodu i pomiarów akustycznych (LUFS / True Peak) ze stron **Igloo Inc (SOTY 2024)**, **Lusion v3 (SOTY 2023)**, **Overworld Audio (SOTD)** i **Santioni Spirits**.

**Czego NIE ruszamy (już siedzi kinowo):** `charge-riser`, `wall-burst`, `bullet-time`, `gate-insert`, `deep-whoosh`.
**Co wymieniamy / dodajemy:** wszystkie miejsca, gdzie dotąd grały prymitywne oscylatory z `synth.js`, biały szum, martwa cisza (Wieża S5) lub brakowało przejść między pokojami.

---

## Globalne ustawienia w ElevenLabs Sound Effects

| Parametr | Ustawienie dla **One-Shotów** (klik, przejście, impakt) | Ustawienie dla **Pętli tekstur** (cząsteczki, skan, DVD, VHS, pokój) |
| --- | --- | --- |
| **Model** | **SFX v2 / v3 (najnowszy)** | **SFX v2 / v3 (najnowszy)** |
| **Looping** | **OFF** | **ON** *(kluczowe — AI robi bezszwową pętlę bez kliku na łączeniu!)* |
| **Duration** | **Zawsze ręcznie** (nigdy Auto!) — patrz przy każdym prompcie | **Zawsze ręcznie** (`3.5–8.0 s`) |
| **Prompt Influence** | **`0.65 – 0.75`** *(wysoko, żeby model słuchał `bone-dry / no hiss`)* | **`0.58 – 0.68`** *(trochę więcej organicznej tekstury)* |
| **Format eksportu** | **WAV 48 kHz** (lub najwyższe MP3) | **WAV 48 kHz** (lub najwyższe MP3) |

### Złota zasada selekcji (z 4 wygenerowanych take'ów)
1. **Podgłośnij słuchawki o +6 dB przed odsłuchem.**
2. **Odrzucaj natychmiast** każdy take, w którym słyszysz:
   - szum jak „auta za ścianą” / nawiew / wiatr w wysokim paśmie (powyżej 6 kHz),
   - melodię, akordy albo „kosmiczny synth z taniego sci-fi”,
   - klik/trzask na samym końcu pętli (przy `Looping: ON`),
   - „brudny ogon” szumu po zakończeniu one-shota.
3. **Gdzie wrzucać:** bezpośrednio do `art/audio/` z dokładnymi nazwami z listy poniżej (np. `ui-hover-a.wav`, `ui-hover-b.wav`, `ui-hover-c.wav`). Po wrzuceniu odpalimy `node scripts/audio/encode.mjs` (z poprawionym True Peak capem pod standard Igloo/Lusion!).

---

## PRIORYTET 1 — Największy skok jakości (8 promptów na pierwszy ogień)

### 1. `ui-hover` · Szept pod kursorem (styl Lusion × Igloo — zero „patyka”!)
- **Pliki:** `ui-hover-a.wav`, `ui-hover-b.wav`, `ui-hover-c.wav` *(3 warianty pod Fisher-Yates shuffle bag)*
- **Ustawienia:** Duration **`0.5 s`** · Looping: **OFF** · Prompt Influence: **`0.62`**
- **Prompt:**
  > `Single ultra-soft muffled low-frequency velvet UI hover pulse, gentle rounded warm sub-thump with a barely audible smooth muted electronic air tap lasting 60 milliseconds, pillowy soft attack with zero sharp click or snap, modern minimalist luxury web interface sound, bone-dry, no wood, no cracking, no crisp click, no hiss`
- **Czego szukać:** aksamitnego, bardzo miękkiego, stłumionego „puf/mhm” w niskim środku — bez ostrego transjentu i bez kliknięcia jak z drewna/plastiku.

### 2. `particles-loop` · Cząsteczki Multiego w Clinic S6 (sekret `particles.ogg` z Igloo Inc!)
- **Pliki:** `particles-loop-a.wav` *(1 idealna pętla — silnik napędzi ją prędkością kursora z Attack 0.2 / Release 0.05)*
- **Ustawienia:** Duration **`4.0 s`** · Looping: **ON** · Prompt Influence: **`0.62`**
- **Prompt:**
  > `Seamless continuous micro-texture of delicate scattered sub-millimeter frosted glass droplets and muted hollow obsidian beads softly rippling in slow motion inside a quiet sterile chamber, ultra-clean warm low-pass crystalline micro-ticks suspended in stillness, hypnotic luxury ASMR sound design texture, no sand scraping, no broadband white noise, no wind hiss, no harsh high ringing, no melody`
- **Czego szukać:** delikatnego, rzadkiego, „szklano-mroźnego” migotania bez ciągłego szumu piasku/powietrza w tle.

### 3. `album-reveal` · Wyostrzenie wielkiego ekranu LED w Wieży S5 (zastępuje nudny `panel-lock`, bez „patyka”!)
- **Pliki:** `album-reveal-a.wav`, `album-reveal-b.wav`, `album-reveal-c.wav` *(3 warianty)*
- **Ustawienia:** Duration **`0.9 s`** · Looping: **OFF** · Prompt Influence: **`0.60`**
- **Prompt:**
  > `Short dark minimalist cinematic focus lock, soft muted warm low-end sub-bass bloom paired with a silky distant analog shutter glide resolving smoothly in half a second, ultra-clean luxury dark UI reveal sound, rounded velvet attack and smooth fade into silence, no wood snap, no cracking, no sharp click, no beep, no white noise`
- **Czego szukać:** krótkiego, ciemnego, aksamitnego „złapania ostrości” w klimacie Twojego `glass-pass`, które elegancko wprowadza startujący za moment snippet płyty.

### 4. `glass-pass` · Wielkie przejścia między pokojami (S5→S6 okulary, S6→S7 plunge, S7→S8 wyjście z CRT)
- **Pliki:** `glass-pass-a.wav`, `glass-pass-b.wav` *(2 warianty — silnik użyje ich też w rewersie i z różnym filtrem!)*
- **Ustawienia:** Duration **`1.8 s`** · Looping: **OFF** · Prompt Influence: **`0.62`**
- **Prompt:**
  > `Dark cinematic acoustic pressure shift passing smoothly through a thick sheet of heavy architectural glass into a vast quiet chamber, deep silky sub-bass swell with a brief muted cold glass harmonic shimmer in the midrange, rounded velvet attack and clean controlled decay into silence, modern A24 film transition sound design, no windy whoosh, no white noise hiss, no shrill whistle`
- **Czego szukać:** uczucia „przekroczenia bariery / zmiany ciśnienia w uszach” z eleganckim, głębokim dołem i cieniem chłodnego szkła — zero świszczącego wiatru.

### 5. `tower-sub-loop` · Architektoniczny room-tone Wieży S5 (sekret `room.ogg` z Igloo — koniec z martwą ciszą!)
- **Pliki:** `tower-sub-loop-a.wav` *(1 czysta pętla — zakodujemy ją w MONO na `-32 LUFS` dokładnie jak Igloo)*
- **Ustawienia:** Duration **`8.0 s`** · Looping: **ON** · Prompt Influence: **`0.60`**
- **Prompt:**
  > `Seamless minimal dark architectural room resonance of an empty monumental subterranean concrete cylinder, ultra-smooth warm sub-bass stillness around 55 Hz with barely audible velvety low-mid air density, pure meditative negative space for luxury web audio background, completely flat and steady without modulation, no traffic, no ventilation rumble, no wind, no hiss, no musical notes`
- **Czego szukać:** idealnie gładkiej, ciemnej, ledwo wyczuwalnej „głębi sali”, bez żadnych wahań głośności i bez szumu powyżej 500 Hz.

### 6. ~~`dvd-friction-loop`~~ & ~~`dvd-latch`~~ *(WYCOFANE — zero szurania, zero otwierania pudełka!)*
- Pudełka w Merch S7 już nie otwieramy, więc `dvd-latch` odpada całkowicie.
- Do obrotu pudełka dłonią (`dvdSpin`) wykorzystamy w silniku ciemny, miękki rezonans oparty na `glass-pass` / `tower-sub-loop` z dynamicznym filtrem i stereo panningiem pod prędkość dragu — zero szurania jak deskorolka!

### 8. `crt-channel` · Przeskok kanału na starym Sony Trinitron CRT (S8)
- **Pliki:** `crt-channel-a.wav`, `crt-channel-b.wav` *(2 warianty)*
- **Ustawienia:** Duration **`0.8 s`** · Looping: **OFF** · Prompt Influence: **`0.66`**
- **Prompt:**
  > `Authentic 1990s Sony Trinitron CRT television channel switch, sharp mechanical front-panel tactile click followed immediately by a 150 millisecond burst of warm analog cathode tube static zap and soft low electrical thump cutting abruptly into dead silence, dry close-mic vintage electronics foley, no continuous hum, no harsh high-pitched whine`
- **Czego szukać:** autentycznego, ciasnego „pstryk + krrt-bup → CISZA”, bez długiego szumienia śniegu.

---

## PRIORYTET 2 — Tura 2: Domknięcie 10/10 (wycinamy ostatnie oscylatory z `synth.js` i puste momenty!)

### 9. `ash-dissolve-loop` · S1 Hero: Multi rozsypuje się w pył wciągany w fugi (0→90 vh — dziś cisza!)
- **Pliki:** `ash-dissolve-loop-a.wav` *(1 pętla — silnik sprzęgnie ją z postępem i prędkością scrolla 3D przed `charge-riser`!)*
- **Ustawienia:** Duration **`4.0 s`** · Looping: **ON** · Prompt Influence: **`0.60`**
- **Prompt:**
  > `Seamless dark organic micro-texture of ultra-fine dry obsidian dust and velvet volcanic ash gently lifting and drifting in slow motion inside a quiet tiled stone room, soft muffled warm low-mid granular air movement with subtle deep sub-resonance underneath, A24 dark atmospheric cinema sound design, completely smooth without sharp clicks, no harsh sand scraping, no white noise hiss, no wind whistle, no melody`
- **Czego szukać:** ciemnego, aksamitnego, wciągającego „sypania w zwolnionym tempie” bez ostrego szurania piasku.

### 10. `lost-media-glitch` · S5 Wieża: 5. album *LOST MEDIA* (uszkodzony nośnik 3D!)
- **Pliki:** `lost-media-glitch-a.wav`, `lost-media-glitch-b.wav` *(2 warianty)*
- **Ustawienia:** Duration **`1.2 s`** · Looping: **OFF** · Prompt Influence: **`0.62`**
- **Prompt:**
  > `Brief surgical analog VHS tape signal dropout and dark magnetic flutter, sudden half-second warped pitch-dip stutter with a tight warm muffled static micro-tear snapping cleanly into complete silence, direct line-in analog tape sound design, dark atmospheric hip-hop aesthetic, no long white noise tail, no harsh digital screech, no wood snap`
- **Czego szukać:** krótkiego, mrocznego „zacięcia taśmy” z wyczuwalnym zjazdem pitchu, uciętego ostro w ciszę.

### 11. `clinic-scan-loop` · S6 Clinic: Sterylny skan optyczny twarzy Multiego (890–940 vh — zastępuje bzyczący `sine 220 Hz`!)
- **Pliki:** `clinic-scan-loop-a.wav` *(1 pętla — 3D HRTF wewnątrz kapsuły, sprzężona ze skanem `revScan`!)*
- **Ustawienia:** Duration **`4.0 s`** · Looping: **ON** · Prompt Influence: **`0.62`**
- **Prompt:**
  > `Seamless minimal sterile optical glass scanner resonance inside a quiet dark architectural laboratory, ultra-smooth velvety warm glass harmonic glow around 160 Hz with a barely perceptible silky shimmering light-beam sweep, calm luxury minimalist sound design inspired by Igloo Inc, no harsh electrical buzzing, no mosquito whine, no alarm beep, no background noise`
- **Czego szukać:** czystego, spokojnego, „szklano-świetlnego” rezonansu bez żadnego bzyczenia!

### 12. `crt-degauss` · S8 CRT: Rozmagnesowanie lampy Sony Trinitron (zastępuje `sawtooth 52 Hz`!)
- **Pliki:** `crt-degauss-a.wav` *(1 mocny take)*
- **Ustawienia:** Duration **`1.4 s`** · Looping: **OFF** · Prompt Influence: **`0.66`**
- **Prompt:**
  > `Authentic 1990s CRT television power-on degauss coil thump, solid heavy internal electrical relay clunk followed by a deep warm damped 50 Hz electromagnetic coil bloom decaying smoothly over one second into dead silence, close-mic vintage analog television foley, bone-dry, no continuous buzz, no harsh high pitch, no room echo`
- **Czego szukać:** legendarnego, ciepłego, ciężkiego „KLAK-BWWOOOmmm…” starego dużego telewizora.

### 13. `tape-wind-loop` · Nawigacja / Pasek taśmy VHS (zastępuje `square 70 Hz` w `TapeSeek` i `TapeTimeline`!)
- **Pliki:** `tape-wind-loop-a.wav` *(1 pętla — silnik skaluje `playbackRate` i filtr pod prędkość przewijania!)*
- **Ustawienia:** Duration **`4.0 s`** · Looping: **ON** · Prompt Influence: **`0.64`**
- **Prompt:**
  > `Seamless close-mic foley of a 1990s hi-fi VHS deck smoothly fast-forwarding a cassette tape, warm muted rhythmic mechanical spool whir and soft velvety tape-head glide in the low-mid frequency range, steady continuous analog transport texture, bone-dry studio recording, no high-pitched squeal, no grinding gears, no background hiss`
- **Czego szukać:** gładkiego, ciepłego, analogowego wirowania szpul, bez pisku i zgrzytu.

### 14. `teletext-blip` · S8 Teletekst P100 KONTAKT (zastępuje surowy white-noise `microTick` na TV!)
- **Pliki:** `teletext-blip-a.wav`, `teletext-blip-b.wav` *(2 warianty — w silniku puszczone z 3D pozycji telewizora CRT!)*
- **Ustawienia:** Duration **`0.5 s`** · Looping: **OFF** · Prompt Influence: **`0.66`**
- **Prompt:**
  > `Single soft muted vintage 1990s CRT television remote control interface pulse, warm rounded low-mid analog electronic blip filtered smoothly through a small wooden TV speaker lasting 70 milliseconds, subtle nostalgic tactile feedback ending cleanly in silence, bone-dry close-mic recording, no harsh sharp beep, no high-pitched chime, no hiss`
- **Czego szukać:** bardzo miękkiego, stłumionego, nostalgicznego „pup/blup” jak ze starego telewizora (nie ostrego pisku z mikrofalówki!).

### 15. (Bonus) `ui-hover-hold` · Held-hover pod okładki i ważne CTA (sekret z Overworld Audio!)
- **Pliki:** `ui-hover-hold-a.wav`, `ui-hover-hold-b.wav` *(2 warianty — silnik płynnie wygasza w `100 ms` przy `mouseleave`)*
- **Ustawienia:** Duration **`1.2 s`** · Looping: **OFF** · Prompt Influence: **`0.62`**
- **Prompt:**
  > `Soft dark tactile hover swell, gentle muted warm low-pass analog filter bloom rising softly over one second like a hand hovering over warm dark glass, velvety minimal resonance with subtle sub-warmth, ultra-clean direct studio sound design, no melody, no sci-fi laser, no white noise hiss, no reverb tail`

---

## Checklista wrzucania do projektu
Gdy wygenerujesz wybrane pliki (nawet sam **Priorytet 1** na start!), wrzuć je do:
```text
c:\Users\tomsz\Desktop\young-multi-strona\art\audio\
```
z dokładnie takimi nazwami:
- **Priorytet 1:** `ui-hover-a/b/c`, `particles-loop-a`, `album-reveal-a/b/c`, `glass-pass-a/b`, `tower-sub-loop-a`, `dvd-friction-loop-a`, `dvd-latch-a/b`, `crt-channel-a/b`
- **Priorytet 2:** `ui-hover-hold-a/b`, `ui-toggle-on-a`, `ui-toggle-off-a`, `clinic-scan-loop-a`, `lost-media-glitch-a/b`, `crt-degauss-a`, `tape-wind-loop-a`

Wtedy jednym strzałem przepuszczę je przez ulepszony `scripts/audio/encode.mjs` (z headroomem SOTY!) i wepnę pod przebudowany silnik `engine.js` / `scrollDriver.js` / `uiSounds.js`.
