# ElevenLabs SFX v2 — Ciemny, Fizyczny Sound Design (styl `wall-burst`)

Krótkie, konkretne prompty napisane w dokładnie tej samej estetyce co `wall-burst`, który siadł idealnie: **głęboki, ciepły, ciężki dół i prawdziwe fizyczne materiały (Foley / kino)** — zero słów typu `UI`, `glassy`, `crystalline`, `shimmer`, `chime`, `bell`.

**Ustawienia w ElevenLabs:** Model **v3** · ręczny **Duration** jak poniżej · **Prompt Influence `0.60–0.68`**.
Przesłuchaj 4 warianty uchem i wrzuć do `Downloads` tylko te, które brzmią organicznie i ciężko (bez syku i pisku).

---

## 1. `ash-dissolve` · Rozsypanie się Multiego w popiół / pył (S1 Hero)
Prawdziwy, miękki, suchy popiół / drobny ciemny piasek przesypujący się blisko mikrofonu i wciągany delikatnie w głąb pokoju.
- **Duration:** `2.5 s` · **Prompt Influence:** `0.60`
- **Prompt:**
  > `Close-mic foley of fine dry volcanic ash and soft dark sand crumbling and trickling gently into a hollow ceramic space, warm tactile organic grain texture, subtle low-end rumble underneath, cinematic sound design, clean fade out, no harsh high hiss, no wind`

## 2. `charge-riser` · Przygotowanie ściany do wybuchu (S2, tuż przed `wall-burst`)
Kinowe narastanie głębokiego sub-bassu + ciche, napinające się, suche pękanie grubych płytek ceramicznych — idealny wstęp pod `wall-burst`.
- **Duration:** `2.2 s` · **Prompt Influence:** `0.62`
- **Prompt:**
  > `Dark cinematic sub-bass tension swell building smoothly over two seconds with subtle dry stress creaks and tight micro-cracks of thick ceramic stone under pressure, deep warm low-end crescendo ending cleanly just before impact, modern film trailer sound design, no shrill synth, no white noise hiss`

## 3. `deep-whoosh` · Wyjście z dziury (S4) i otwieranie menu
Bardzo ciemny, miękki, ciężki kinowy sub-whoosh (ruch samej masy powietrza i basu, zero świszczącego wiatru w wysokich tonach).
- **Duration:** `1.2 s` · **Prompt Influence:** `0.65`
- **Prompt:**
  > `Single deep dark low-pass cinematic sub-bass whoosh pass-by, soft weighty muffled air movement with warm chesty low-end body, smooth rounded attack and clean silent tail, dark modern movie transition sound design, no high-frequency hiss, no sharp whistle`

## 4. `album-reveal` · Odkrywanie wszystkich 5 okładek w wieży (dopasowane 1:1 do shadera w `Tower.jsx`)
Wizualnie w `Tower.jsx` okładka to 3-metrowy zakrzywiony ekran LED, który prostuje się do przodu, a po siatce **11×11 kwadratowych kafelków** rozchodzi się od środka **fala pęknięć rozbijająca dither kafelek po kafelku** z krótkim glitchem (nawiązanie do ściany z Hero). Dlatego zamiast syntezatora jak z PSP czy puknięcia w drewno masz 2 fizyczne kierunki dopasowane prosto do tej animacji:

- **Opcja A — Fala pękających kafelków (1:1 z animacją mozaiki, spójne z `wall-burst`):**
  - **Duration:** `0.8 s` · **Prompt Influence:** `0.65`
  - **Prompt:**
    > `Brief rapid cascade of tiny dry matte ceramic tiles cracking and snapping cleanly outward in half a second, crisp tight domino-like micro-fracture wave with subtle warm low-end body, clean dark studio foley one-shot ending cleanly in silence, no shattering glass, no synth pad, no beep`

- **Opcja B — Ciemny ekran LED łapiący ostrość (bardziej subtelny, cyfrowo-analogowy):**
  - **Duration:** `0.7 s` · **Prompt Influence:** `0.65`
  - **Prompt:**
    > `Short crisp dark analog display focus lock, brief 0.3 second muted static crackle snapping cleanly into warm silence with a subtle soft low-end settle, modern minimalist dark screen power-on foley, dry studio sound design, no musical note, no synth pad, no high beep`

## 5. `particles-igloo` · Cząsteczki / kropki w „O mnie” (jak robi to igloo.inc!)
Na `igloo.inc` to **nie jest szorowanie piasku** — to są ultraczyste, miękkie, rozproszone **mikro-krople / delikatne drewniano-szklane „plucks” lub mroźne mikro-iskierki lodu** zawieszone w chłodnej przestrzeni. Ponieważ w kodzie wytniemy z tego pojedyncze kropelki/fragmenty albo puścimy miękko pod ruch kursora, masz 2 warianty do przetestowania w ElevenLabs (wybierz ten, który lepiej siądzie uchem):

- **Wariant A — Mroźne kryształki / kropelki Igloo Inc (chłodne, sterylne, krystaliczne, bez szorowania):**
  - **Duration:** `1.5 s` · **Prompt Influence:** `0.62`
  - **Prompt:**
    > `Delicate scattered micro-droplets and soft muted hollow wooden-glass plucks rippling lightly like tiny floating frost particles dispersing in slow motion, ultra-clean warm low-pass softness, spacious calm resonance, minimalist luxury sound design, no scraping, no sand, no harsh ringing`

- **Wariant B — Ciemniejszy, bardziej aksamitny / głęboki (bliżej klimatu *LOST MEDIA*):**
  - **Duration:** `1.5 s` · **Prompt Influence:** `0.62`
  - **Prompt:**
    > `Soft muffled acoustic kalimba and muted water droplet micro-bubbles rippling gently in slow motion in a dark quiet space, smooth rounded attack, warm hypnotic tactile texture, clean studio recording, no scraping, no grit, no background hiss`

## 6. `crt-channel` · Zmiana kanału na starym telewizorze CRT (S8)
Prawdziwy stary telewizor kineskopowy (nie pstryczek od lampki!): charakterystyczny głuchy impuls cewki/lampy (degauss thump) + ułamek sekundy (0,2 s) gęstego, ciepłego analogowego śniegu/statyki uciętego czysto w ciszę.
- **Duration:** `0.8 s` · **Prompt Influence:** `0.65`
- **Prompt:**
  > `Authentic 1990s CRT television changing channel, warm hollow cathode tube static zap burst lasting a fraction of a second with a soft low electrical degauss thump and muted analog snow snap cutting abruptly to silence, vintage analog TV foley, no continuous hum`
