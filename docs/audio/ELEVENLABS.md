# Dźwięki do wygenerowania w ElevenLabs

Lista do odhaczania. Każdy dźwięk ma swoją nazwę pliku, prompt, ustawienia i moment w historii, w którym gra.

## Zanim zaczniesz

- **Plan płatny.** Na planie Free ElevenLabs nie daje licencji komercyjnej, a to strona artysty. Dźwięki wygenerowane na płatnym planie można używać bezterminowo, także po zakończeniu subskrypcji.
- **Model:**
  - **pętle** (oznaczone `PĘTLA`) → model **v2** (`eleven_text_to_sound_v2`) z włączonym **Loop**. W v3 opcja Loop nie działa, a v2 zniknie 1.03.2027, więc pętle trzeba zrobić wcześniej.
  - **pojedyncze dźwięki** (`RAZ`) → model **v3**.
- **Długość:** ustaw ręcznie (Duration). Automatyczna długość kosztuje więcej kredytów i bywa przypadkowa.
- **Prompt influence:** ~0,5–0,6 (dokładniej trzyma się promptu).
- **Format pobierania:** najlepiej WAV 48 kHz, jeśli plan pozwala; inaczej MP3 44,1 kHz 192 kbps. Kompresję do lekkich formatów zrobię ja.
- **Warianty:** wygeneruj 3–4 wersje każdego dźwięku i wrzuć wszystkie (`-a`, `-b`, `-c`…). Wybiorę najlepszą albo użyję kilku na zmianę, żeby dźwięki UI nie brzmiały jak automat.
- **Gdzie wrzucać:** `art/audio/` w projekcie (folder jest poza gitem). Nazwy jak w tabeli, np. `wall-burst-a.wav`, `wall-burst-b.wav`.
- Regulamin SFX: dźwięki wolno używać w stronie, ale nie udostępniać ich do pobrania jako osobnych sampli.

## Lista

### Wejście (preloader)

- [ ] **`gate-insert`** · RAZ · 1,5 s
  Bramka „Z dźwiękiem”: kaseta wchodzi do magnetowidu, rusza taśma.
  > VHS cassette pushed into a VCR, mechanical clunk, then the tape motor whirs up, close-mic, dry

- [ ] **`tape-hiss`** · PĘTLA · 15 s
  Cichy szum taśmy pod całą stroną.
  > constant analog VHS playback hiss with faint 50 Hz mains hum, steady, no events

### S1–S2 · hero, pył, wybuch ściany

- [ ] **`hero-room`** · PĘTLA · 20 s
  Pokój z kafelkami w hero.
  > small tiled bathroom room tone, faint fluorescent tube buzz, distant city traffic through a wall, occasional drip

- [ ] **`dust-pull`** · RAZ · 3 s
  Multi rozsypuje się w pył, który wciąga w fugi.
  > fine dry dust swirling and being sucked into narrow cracks, soft granular hiss rising, airy, no impact

- [ ] **`cracks-charge`** · RAZ · 3 s
  Fugi świecą coraz mocniej, pęknięcia rosną tuż przed wybuchem.
  > ceramic tiles cracking under rising pressure, small ticks and creaks building up, electrical hum swelling, tension

- [ ] **`wall-burst`** · RAZ · 2,5 s
  Ściana pęka.
  > concrete wall bursting outward, ceramic tiles shattering, heavy debris scatter, big impact

### S3 · singiel (bullet time)

- [ ] **`bullet-time`** · RAZ · 4 s
  Czas zwalnia, kamera łapie kafelek z singlem.
  > extreme slow-motion bullet flyby, deep warped whoosh, reversed reverb swell, low sub drop

### S4 · przez dziurę

- [ ] **`whip-hole`** · RAZ · 0,8 s
  Szarpnięcie kamery przez dziurę.
  > fast camera whip-pan whoosh, airy, short tail

### S5 · wieża z albumami

- [ ] **`tower`** · PĘTLA · 20 s
  Ciemna wieża.
  > vast dark empty concrete tower interior, deep low drone, electrical hum of LED panels, distant wind

- [ ] **`panel-lock`** · RAZ · 0,6 s · 3 warianty
  Okładka „łapie ostrość” na panelu LED.
  > LED video wall powering on, electrical buzz and soft relay click

- [ ] **`lost-media-glitch`** · RAZ · 2,5 s
  LOST MEDIA, uszkodzona taśma.
  > corrupted VHS tape glitch, warbling pitch dropouts, digital stutter, tape crinkle

- [ ] **`album-open`** · RAZ · 1 s
  Klik w okładkę: panel leci na ekran.
  > large LED panel sliding forward, smooth electric swoosh, soft mechanical settle at the end

### S6 · odbicie w okularach, klinika, skan

- [ ] **`lens-reveal`** · RAZ · 1,5 s
  To było odbicie w okularach.
  > subtle glass shimmer, high crystalline ring, airy reverse swell

- [ ] **`clinic`** · PĘTLA · 20 s
  Klinika LOST MEDIA.
  > sterile clinic room tone, ventilation hum, distant soft medical monitor beeps

- [ ] **`capsule-seal`** · RAZ · 1,5 s
  Kapsuła zamyka się wokół głowy.
  > glass capsule sealing, pneumatic hiss, soft latch

- [ ] **`laser-scan`** · PĘTLA · 4 s
  Laser jedzie w dół głowy (wysokość dźwięku pójdzie za scrollem).
  > sci-fi laser scanner sweep, smooth electronic hum, steady tone

- [ ] **`particles`** · RAZ · 3 s
  Głowa rozpada się w kropki.
  > digital particles dissolving, granular sparkling crackle fading out

- [ ] **`morph`** · RAZ · 1,2 s · 3 warianty
  Kropki układają się w pada / winyl / logo YFL.
  > swarm of tiny particles rushing into a new shape, soft digital whoosh with a gentle click as it settles

### S7 · DVD LOST MEDIA

- [ ] **`dvd-flip`** · RAZ · 2 s
  Kamera przelatuje przez krawędź pudełka i nad okładką.
  > deep airy whoosh passing over a large plastic surface, slow, cinematic

- [ ] **`dvd-case`** · RAZ · 0,5 s
  Pudełko DVD na swoim miejscu.
  > DVD plastic case snapping, crisp click

### S8 · telewizor, telegazeta, powrót

- [ ] **`crt-room`** · PĘTLA · 12 s
  Pokój z telewizorem.
  > old CRT television idle hum with high-pitched whine and faint static, quiet living room at night

- [ ] **`channel-switch`** · RAZ · 0,8 s · 2 warianty
  Telewizor przełącza kanał (na telegazetę i z powrotem).
  > CRT TV channel switch clunk with short burst of static

- [ ] **`teletext-beep`** · RAZ · 0,2 s · 3 warianty
  Najechanie i kopiowanie maila na telegazecie.
  > short soft digital beep from an old television remote menu, dry

- [ ] **`dive-in`** · RAZ · 2 s
  Wlot w szybę z powrotem do hero.
  > CRT screen zoom-in whoosh, static rising then a sudden cut

### Przewijanie taśmy (skoki VHS) i UI

- [ ] **`tape-wind`** · PĘTLA · 4 s
  Szum przewijania FF/REW (prędkość dźwięku pójdzie za prędkością skoku).
  > VHS tape fast-forwarding, squealing tape, whirring motor, warbly chipmunk audio

- [ ] **`vcr-stop`** · RAZ · 0,4 s
  Koniec przewijania i STOP w preloaderze.
  > VCR stop button clunk, mechanical, short

- [ ] **`ui-hover`** · RAZ · 0,15 s · 3 warianty
  Najechanie na przyciski (oszczędnie).
  > tiny plastic VCR remote button click, very short, dry

- [ ] **`ui-click`** · RAZ · 0,3 s · 3 warianty
  Kliknięcia.
  > chunky VCR front-panel button press, short

- [ ] **`menu-wave`** · RAZ · 1,2 s
  Fala menu wylewa się z hamburgera.
  > soft rushing wave of digital static sweeping across, airy, short tail

## Kawałki Multiego

Pliki w najlepszej jakości, jaką masz (WAV albo MP3 320), też do `art/audio/tracks/`. Przytnę je, ściszę do jednego poziomu i skompresuję.

| Gdzie gra | Plik | Fragment |
|---|---|---|
| Singiel (bullet time, zwolniony i przytłumiony) | `za-kazdym-razem` | refren, ~15 s; podaj, od której sekundy |
| Album Nowa Fala (okładka w ostrości) | `nowa-fala` | najbardziej rozpoznawalny utwór z albumu, ~20 s |
| Album Trapstar | `trapstar` | jw. |
| Album Trap After Death | `trap-after-death` | jw. |
| Album Toxic | `toxic` | jw. |
| LOST MEDIA (zapowiedź, przepuszczona przez „uszkodzoną taśmę”) | `lost-media-teaser` | ~8 s czegoś z nowego albumu, co możesz już pokazać |

Fragment albumu zaczyna grać dopiero po ~0,3 s zatrzymania na okładce (nie przy przelatywaniu), wchodzi w 0,6 s i ścisza tło. Naraz gra tylko jeden fragment.
