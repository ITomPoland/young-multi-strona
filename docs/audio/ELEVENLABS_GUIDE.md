# Przewodnik ElevenLabs SFX — styl Igloo Inc × Young Multi

Praktyczna ściągawka, jak generować czyste, dotykowe i stylowe dźwięki pod stronę Young Multiego, zamiast rozmytego szumu w tle.

Cel brzmieniowy: **minimalizm i precyzja jak na igloo.inc** (tonalne, szklane, miękkie niskie impulsy, zero brudu w pasmach) połączone z **mrocznym, analogowym klimatem Young Multiego / LOST MEDIA**. Cały ciężar klimatu i tła mają nieść **zniekształcone kawałki Multiego**, a ElevenLabs służy wyłącznie jako oszczędna, wyraźna interpunkcja w kluczowych momentach.

---

## 1. Dlaczego poprzednie prompty brzmiały jak „auta za ścianą”

W poprzedniej liście (`docs/audio/ELEVENLABS.md`) niemal każdy dźwięk prosiliśmy o szum szerokopasmowy (broadband noise) i realistyczne tła pomieszczeń:

- **Dosłowne szumy tła:** `hero-room` miało w promptcie wprost `distant city traffic through a wall`, a obok niego grały `tape-hiss`, `tower` (`distant wind`), `clinic` (`ventilation hum`) i `crt-room` (`faint static`).
- **Nakładanie się szumów:** w `soundMap.js` jednocześnie gra stały `tape-hiss` + ambient pokoju + przejścia opisane jako `airy whoosh`, `granular hiss`, `static sweeping`. Kiedy kilka warstw szumu z AI gra razem i przechodzi przez filtr dolnoprzepustowy, ucho słyszy dokładnie jeden zamulony huk — jak samochody za ścianą albo nawiew.
- **Brak twardych granic:** bez wymuszenia `bone-dry`, `isolated` i krótkiego ręcznego czasu, ElevenLabs domyślnie dokleja „filmowe powietrze”, pogłos pokoju i szumiące ogony.

---

## 2. Zasady pisania dobrych promptów (styl Igloo Inc)

Na stronach klasy Igloo Inc dźwięk nie udaje dokumentu z dyktafonu — jest **sterylny, zaprojektowany, z wyraźnym transjentem i czystym wybrzmieniem (albo jego brakiem)**.

### Struktura promptu (4 klocki)

```text
[Źródło + materiał] + [Akcja i obwiednia] + [Charakter tonalny] + [Czystość / brak tła]
```

Przykład:
> `Single dark matte ceramic click, ultra-short sharp transient with clean decay, subtle tonal warmth, bone-dry studio recording, close-mic, isolated one-shot, no room tone, no background hiss`

### Ustawienia w ElevenLabs

- **Model:** **v3** (lub najnowszy dostępny) dla wszystkich pojedynczych dźwięków (`one-shot`) — ma wyraźnie czystsze wysokie pasmo i mniej szumu własnego niż starsze wersje. Pętli ambientowych nie generujemy.
- **Duration (długość):** **zawsze ręcznie**, nigdy `Auto`. Dla klików ustaw minimum (`0.5 s`), dla uderzeń i przejść `1.2–2.0 s`. Tryb `Auto` lubi doklejać 2–3 sekundy szumiącej ciszy.
- **Prompt Influence:** **`0.6–0.75`** (domyślne `0.3` daje modelowi za dużo luzu — zaczyna dopowiadać „klimatyczne” szumy i pogłosy). Im wyżej, tym ściślej model słucha `dry / isolated / no hiss`.
- **Format:** WAV 48 kHz (lub najwyższe MP3, jakie daje plan). Generuj po **3–4 podejścia** i zapisuj tylko te, które mają absolutną ciszę przed i po dźwięku.

### Słowa, które działają (i te, których unikać)

| Używaj (czystość i klasa) | Unikaj (robią „auta za ścianą”) |
|---|---|
| `bone-dry`, `close-mic'd`, `anechoic studio` | `room tone`, `ambient`, `distant`, `interior` |
| `isolated one-shot`, `clean silence tail` | `ventilation`, `traffic`, `wind`, `hum` |
| `crisp transient`, `tight decay`, `minimalist` | `airy whoosh`, `hiss`, `rushing static` |
| `tonal`, `glassy`, `sub-bass`, `tactile`, `muted` | długich opisów fabularnych (model dorabia wtedy muzykę lub dron) |
| `no room tone, no background noise, no reverb` | `cinematic atmosphere`, `eerie background` |

> **Zasada selekcji przy odsłuchu:** jeśli po podgłośnieniu słuchawek słyszysz jakikolwiek szum tła przed początkiem dźwięku albo długi, szumiący ogon po nim — odrzuć take i kliknij generuj jeszcze raz.

---

## 3. Czego NIE generować w ElevenLabs

Tych kategorii z dawnej listy **nie rób w ElevenLabs**:

1. **Ciągłych ambientów pokoi i szumów tła:** `tape-hiss`, `hero-room`, `tower`, `clinic`, `crt-room`. AI kiepsko robi subtelne, niemęczące tła — prawie zawsze pojawia się brudny szum albo słyszalne zapętlenie.
2. **Długich, szumiących przelotów i „powietrza”:** `dust-pull`, `whip-hole`, `dvd-flip`, `dive-in`, `menu-wave`, `capsule-seal`, `tape-wind`.
3. **Prostych mikro-piknięć UI i stałych tonów pod scroll:** `ui-hover`, `teletext-beep`, `laser-scan`, `particles`, `morph`.

**Co je zastąpi:**
- **Klimat i tło sekcji** → przefiltrowane, ciemne pętle z kawałków Young Multiego (sekcja 5 poniżej).
- **Mikro-dźwięki UI i reakcje na scroll** (hover, teletext, subtelny ton lasera, delikatny puls przejścia) → **czysta synteza w Web Audio API** (zero szumu, idealnie reaguje na prędkość scrolla, brzmi dokładnie jak nowoczesne strony typu Igloo).

---

## 4. Wyselekcjonowana lista: 9 promptów do wygenerowania

Tylko te momenty, w których realna faktura (sub-bass, mechanika, szkło, plastik, analogowy glitch) doda stronie charakteru obok muzyki Multiego. Pliki wrzucaj do `art/audio/` z końcówką wariantu (`-a.wav`, `-b.wav`, `-c.wav`).

### 1. `gate-insert` · Wejście na stronę („Z dźwiękiem”)
Mechaniczny, głęboki wjazd kasety / przełącznika — od razu ustawia klimat analogu bez brudnego bzyczenia silnika.
- **Ustawienia:** `1.2 s` · Prompt Influence `0.60` · 2–3 warianty
- **Prompt:**
  > `Single VHS cassette clicking firmly into a heavy metal slot, tactile low mechanical thud followed by a brief clean latch, close-mic foley, bone-dry studio recording, isolated one-shot, no motor hum, no background hiss`
- **Czego szukać:** mięsistego „klak-stuk” z wyraźnym dołem, bez szumu taśmy na końcu.

### 2. `ui-click` · Główny dotykowy klik interfejsu (i przełącznik audio)
Minimalistyczny, premium klik w stylu Igloo — twardy, krótki, lekko stłumiony (nie tani plastik z myszki).
- **Ustawienia:** `0.5 s` · Prompt Influence `0.70` · 3 warianty
- **Prompt:**
  > `Single minimalist matte ceramic and metal tactile switch click, ultra-short crisp transient, subtle low muted body, clean silence tail, bone-dry anechoic studio recording, isolated UI one-shot, no reverb, no background noise`
- **Czego szukać:** bardzo krótkiego (ok. 50–120 ms) „tik / tuk”, który nie męczy po 20 kliknięciach.

### 3. `wall-burst` · Rozbicie ściany kafelków (S2)
Miękki, potężny sub-bass impact + krótki, suchy trzask ceramiki — uderzenie ma czuć się w klatce, nie jak hałaśliwy wybuch z filmu akcji.
- **Ustawienia:** `1.8 s` · Prompt Influence `0.60` · 3 warianty
- **Prompt:**
  > `Deep clean sub-bass impact punch layered with a tight dry crack of thick ceramic tiles breaking, sharp controlled attack, dark weighty low-end decay, minimal debris, studio sound design one-shot, no broadband noise, no long hiss`
- **Czego szukać:** mocnego, czystego dołu (sub) i wyraźnego suchego pęknięcia bez 3-sekundowego szumu sypiącego się gruzu.

### 4. `bullet-time` · Wejście w zwolniony czas (S3)
Głęboki, czysty, tonalny puls / sub-drop — muzykalne przejście, które płynnie wpuszcza zwolniony refren Multiego.
- **Ustawienia:** `2.0 s` · Prompt Influence `0.60` · 2–3 warianty
- **Prompt:**
  > `Clean minimalist sub-bass pitch drop with a smooth dark tonal pulse, slow downward glide from warm low-mid to deep sub frequency, pristine modern electronic sound design, dry direct signal, no airy whoosh, no static, no background hiss`
- **Czego szukać:** gładkiego zejścia w dół (jak wyłączany gramofon / sub-drop w trapie), bez świstu wiatru.

### 5. `panel-lock` · Okładka łapie ostrość w wieży (S5)
Subtelny, nowoczesny „lock” — połączenie czystego tonu ze szkła i miękkiego przekaźnika. Gra tuż zanim wejdzie snippet płyty.
- **Ustawienia:** `0.6 s` · Prompt Influence `0.65` · 3 warianty
- **Prompt:**
  > `Subtle minimalist UI focus lock sound, soft electronic relay tick blended with a very short dark glassy harmonic ping, tight decay, bone-dry studio direct sound, isolated one-shot, no buzz, no room tone`
- **Czego szukać:** eleganckiego, krótkiego akcentu, który nie zagłusza startującej za ułamek sekundy muzyki.

### 6. `lost-media-glitch` · Strefa LOST MEDIA (S5)
Krótki, ostry analogowo-krystaliczny glitch — uszkodzony impuls taśmy/sygnału, ale sterylny i wyrazisty, bez długiego szumu.
- **Ustawienia:** `1.2 s` · Prompt Influence `0.60` · 3 warianty
- **Prompt:**
  > `Short sharp analog tape dropout glitch, brief warbling tonal stutter and crisp crystalline digital micro-cut, abrupt clean ending into silence, direct line-in sound design, bone-dry, no continuous hiss, no background noise`
- **Czego szukać:** charakternego „zacięcia” z wyczuwalną zmianą wysokości dźwięku (pitch wobble), które kończy się czystym cięciem.

### 7. `lens-reveal` · Odbicie w okularach / wejście do kliniki (S6)
Najbardziej „Igloo Inc” dźwięk na stronie — chłodny, czysty, szklany shimmer bez szumu powietrza.
- **Ustawienia:** `1.5 s` · Prompt Influence `0.60` · 2–3 warianty
- **Prompt:**
  > `Minimalist cold crystalline glass harmonic shimmer, pure resonant tonal swell with delicate high bell overtone, clean smooth fade-out, pristine studio synthesizer texture, no airy noise, no hiss, no room ambience`
- **Czego szukać:** chłodnego, przestrzennego, ale czystego tonu (jak szkło/kryształ), bez „dmuchania” w mikrofon.

### 8. `dvd-case` · Domknięcie pudełka DVD LOST MEDIA (S7)
Ultra-czysty, suchy, satysfakcjonujący klik twardego plastiku.
- **Ustawienia:** `0.5 s` · Prompt Influence `0.70` · 2–3 warianty
- **Prompt:**
  > `Single hard plastic DVD case snapping shut once, crisp tight mechanical click, close-mic foley, bone-dry anechoic studio recording, isolated one-shot, instant silence tail, no background noise, no reverb`
- **Czego szukać:** pojedynczego, soczystego „klap-klik” bez szelestu rąk i pogłosu stołu.

### 9. `channel-switch` · Przełączenie kanału CRT / Telegazeta (S8)
Krótki mechaniczny przełącznik + ułamek sekundy czystego impulsu elektronicznego (bez długiego „śniegu” telewizora).
- **Ustawienia:** `0.6 s` · Prompt Influence `0.65` · 2 warianty
- **Prompt:**
  > `Vintage television mechanical channel button click followed by a tiny crisp 80 millisecond electrical spark pop, clean immediate cutoff to silence, close-mic dry studio recording, isolated one-shot, no steady static hum, no room tone`
- **Czego szukać:** wyraźnego kliknięcia i mikro-strzału prądu, po którym od razu robi się czysto.

> **Wskazówka:** `album-open` i `vcr-stop` z dawnej listy nie wymagają osobnego generowania — dobrze zagrają odpowiednio `panel-lock` / synteza Web Audio oraz krótszy wariant `gate-insert` albo `ui-click`.

---

## 5. Checklista pod kawałki Young Multiego (`art/audio/tracks/`)

Muzyka Multiego ma być kręgosłupem dźwięku na stronie. Zamiast szumów z ElevenLabs, to **ciemne, przefiltrowane fragmenty jego utworów** powinny budować nastrój.

### Jakie 1–2 efekty najlepiej brzmią (jeśli przygotowujesz je sam w DAW)

1. **Na pętle tła (ambient muzyczny zamiast szumów pokoi):**
   - **Low-pass filter (EQ) na 400–800 Hz** (ścina wokal do głębokiego tła i zostawia ciepły bas/akordy — efekt „muzyka gra za grubą ścianą” albo „w ciemnej wieży”, ale muzykalnie i czysto).
   - **Lekkie spowolnienie (`-10%` do `-15%`, czyli ok. `0.85–0.90x`) + ciemny reverb** — robi hipnotyczny, mroczny podkład w stylu *slowed + dark*, idealny pod scroll. Wybieraj fragmenty instrumentalne, intra, outra albo same pady/basy bez ostrego hi-hatu.
2. **Na snippet `lost-media-teaser` (strefa uszkodzonej taśmy):**
   - Subtelny **tape wobble / wow & flutter** (lekkie pływanie stroju) + **band-pass (ok. 300 Hz – 3 kHz)** jak ze starego VHS/radia. **Nie dodawaj głośnego szumu taśmy** — charakter robią filtr i lekkie pływanie pitchu, a nie szum.
3. **Na zwykłe snippety płyt (`nowa-fala`, `trapstar`, `trap-after-death`, `toxic`) i singiel (`za-kazdym-razem`):**
   - **Wrzucaj czyste fragmenty bez efektów.** Silnik strony (`src/audio/soundMap.js`) sam nakłada miękkie wejście (0.6 s), przycisza tło pod płytą, a na `za-kazdym-razem` w bullet time automatycznie robi zwolnienie (`rate: 0.88`) i przytłumienie (`650 Hz`). Podwójny filtr z DAW + z przeglądarki zrobiłby muł.

### Format i techniczna checklista

- **Folder docelowy:** `art/audio/tracks/`
- **Format:** WAV (44.1 lub 48 kHz, 16/24-bit) albo MP3 320 kbps (kompresja do lekkiego `.webm`/`.m4a` i wyrównanie głośności idzie potem przez skrypt `encode.mjs`).
- **Pętle tła (jeśli przygotujesz muzyczne loopy pod sekcje):** przytnij równo do taktu (np. 4 lub 8 taktów, 8–16 s), bez ciszy na początku i końcu, żeby pętla nie klikała przy zapętleniu.
- **Snippety płyt:** ok. 15–20 s najbardziej rozpoznawalnego momentu (refren / wejście bitu), bez długiego cisza-intro na starcie — po zatrzymaniu na okładce muzyka ma wejść od razu z charakterem.

### Nazwy plików w `art/audio/tracks/`

| Plik (bez rozszerzenia) | Rola na stronie | Sugerowana obróbka w DAW |
|---|---|---|
| `za-kazdym-razem` | Singiel w bullet time (S3), ~15 s (refren) | Czysty plik (silnik sam zwalnia do `0.88` i przytłumia) |
| `nowa-fala` | Snippet albumu w wieży (S5), ~15–20 s | Czysty plik |
| `trapstar` | Snippet albumu w wieży (S5), ~15–20 s | Czysty plik |
| `trap-after-death` | Snippet albumu w wieży (S5), ~15–20 s | Czysty plik |
| `toxic` | Snippet albumu w wieży (S5), ~15–20 s | Czysty plik |
| `lost-media-teaser` | Zapowiedź LOST MEDIA (S5), ~8–12 s | Opcjonalnie lekki tape wobble / band-pass (bez głośnego szumu) |
| `bg-hero` *(opcjonalny loop)* | Mroczna pętla tła pod hero / kafelki (zamiast `hero-room`) | Instrumental/pad, low-pass ~600 Hz, lekko zwolnione |
| `bg-tower` *(opcjonalny loop)* | Głęboka pętla tła pod wieżę albumów (zamiast `tower`) | Ciemny bas/akord z kawałka Multiego, low-pass ~500 Hz + ciemny reverb |
| `bg-clinic` *(opcjonalny loop)* | Chłodna, minimalistyczna pętla pod klinikę i DVD (zamiast `clinic`) | Bardzo delikatny pad / ambientowa tekstura bez perkusji |
