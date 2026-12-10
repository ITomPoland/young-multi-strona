// Bilingual copy dictionary (Polish / English) for /pl and /eng routes.

import { LOST_MEDIA_OUT } from '../data/lostMedia';

// LOST MEDIA copy before / after the premiere (midnight 11.12.2026, see data/lostMedia.js)
const lm = (soon, out) => (LOST_MEDIA_OUT ? out : soon);

export const TRANSLATIONS = {
  pl: {
    htmlLang: 'pl',
    meta: {
      title: 'Young Multi – fanowski koncept strony | Lost Media, muzyka, merch',
      description:
        `Fanowski koncept strony Young Multi (Michał Rychlik), projekt nieoficjalny. ${lm('Nowy album LOST MEDIA 11.12.2026', 'Nowy album LOST MEDIA już jest')}, singiel „CHROME BABY”, dyskografia, merch YFL i kontakt do bookingu.`,
      notFoundTitle: '404 – nie ma takiej strony | Young Multi'
    },
    header: {
      logoAlt: 'Logo YFL — powrót na górę strony',
      shopLabel: 'SKLEP',
      shopAria: 'Oficjalny sklep YFL',
      langSwitchAria: 'Zmień język na angielski',
      menuOpenAria: 'Otwórz menu',
      menuCloseAria: 'Zamknij menu',
      soundLabel: 'Dźwięk'
    },
    hero: {
      scrollCue: 'Przewiń, aby odkryć'
    },
    rail: {
      navAria: 'Rozdziały',
      sliderAria: 'Taśma: pozycja w historii',
      announce: (n, total, label) => `Rozdział ${n} z ${total}: ${label}`,
      backToStart: 'Powrót do początku',
      indexOpen: 'Spis rozdziałów',
      indexTitle: 'Rozdziały',
      indexNow: 'Teraz',
      indexStart: 'Początek',
      close: 'Zamknij',
      chapters: [
        { id: 'hero', label: 'Start' },
        { id: 'nowa-piosenka', label: 'Singiel' },
        { id: 'dyskografia', label: 'Albumy' },
        { id: 'o-mnie', label: 'O mnie' },
        { id: 'merch', label: 'Merch' },
        { id: 'kontakt', label: 'Kontakt' }
      ]
    },
    menu: {
      dialogAria: 'Menu',
      navAria: 'Rozdziały',
      creditLabel: 'Nieoficjalny koncept fanowski · YFL · Strona: iTom',
      items: [
        { id: 'nowa-piosenka', label: 'Nowa piosenka', anchor: 'nowa-piosenka' },
        { id: 'albumy', label: 'Albumy', anchor: 'dyskografia' },
        { id: 'o-mnie', label: 'O mnie', anchor: 'o-mnie' },
        { id: 'merch', label: 'Merch', anchor: 'merch' },
        { id: 'kontakt', label: 'Kontakt', anchor: 'kontakt' }
      ]
    },
    single: {
      watchAria: (artists, title) => `Obejrzyj teledysk ${artists} — ${title} na YouTube`,
      kicker: (date) => `Nowy singiel, ${date}`,
      fromAlbum: (album) => `z albumu ${album}`,
      prodBy: (producers) => `prod. ${producers}`,
      streamsAria: 'Platformy streamingowe',
      allPlatforms: 'Wszystkie serwisy'
    },
    albums: {
      sectionTitle: 'Dyskografia',
      soon: 'wkrótce',
      playTape: 'Odtwórz taśmę',
      tracklist: 'Tracklista',
      openAria: (title) => `${title}: otwórz tracklistę`,
      goToAria: (title) => `Przejdź do albumu ${title}`,
      sceneTop: (year) => `DYSKOGRAFIA · ${year}`,
      close: 'ZAMKNIJ',
      releaseKicker: (year) => `Premiera ${year}`,
      albumKicker: (year) => `Album, ${year}`,
      tracksRevealed: (shown) => `${shown} UJAWNIONYCH SINGLI · PEŁNA TRACKLISTA (20 UTW.) WKRÓTCE`,
      tracksCount: (count) => `${count} UTWORÓW`,
      listenAlbum: 'Posłuchaj na Spotify',
      preorderAlbum: 'Zamów w przedsprzedaży',
      listenCue: 'POSŁUCHAJ ↗',
      hiddenTrackSr: 'Utwór jeszcze nieodsłonięty',
      hint: 'SCROLL ↕ · ESC',
      notes: {
        'nowa-fala': 'Debiut. 1. miejsce OLiS, Platyna.',
        trapstar: 'Znowu 1. miejsce OLiS, Platyna. Peja, Bedoes, Żabson.',
        'trap-after-death': 'Całość: Fast Life Sharky. Ciemno i ciężko.',
        toxic: 'Powrót w stylu rage. Platyna.',
        'lost-media': lm(
          'Zapowiedź. Single „Red Alabaster (Intro)”, „Power Up”, „CHROME BABY”, „Za każdym ra2em”, „AK47” i „Gdzie mój dom?” już są.',
          'Nowy album, premiera 11.12.2026. 20 utworów, Young Family Label.'
        )
      }
    },
    about: {
      heading: 'O mnie: Young Multi',
      chapters: [
        {
          index: '01',
          title: 'Początek',
          words: [
            'Chłopak z',
            ['Głubczyc,'],
            'który zaczynał od gier. Ksywkę dał mu kanał',
            ['MultiGameplayGuy'],
            '— jeden z większych gamingowych na polskim YouTube.'
          ]
        },
        {
          index: '02',
          title: 'Nowa Fala',
          words: [
            'W 2017 debiut',
            ['„Nowa Fala”'],
            'wskoczył prosto na',
            ['pierwsze miejsce OLiS.'],
            'Skok z YouTube’a do trapu podzielił ludzi. Zrobił swoje.'
          ]
        },
        {
          index: '03',
          title: 'Young Family',
          words: [
            'Zaczynał sam: zero kontaktów, mikrofon i internet. Dziś prowadzi',
            ['Young Family Label'],
            'i otworzył drzwi kolejnym twórcom z YouTube’a.'
          ]
        }
      ],
      stats: [
        [lm('4', '5'), lm('albumy', 'albumów')],
        ['2×', 'pierwsze miejsce OLiS'],
        ['3×', 'platyna'],
        ['2017', 'debiut']
      ]
    },
    merch: {
      presale: lm('Przedsprzedaż, premiera 11.12.2026', 'Już jest, premiera 11.12.2026'),
      desc: 'Album na CD w pudełku DVD, z książeczką. Wysyłka w grudniu.',
      limited: 'Limitowany box, 499 zł',
      priceShort: '59 zł',
      ctrlAria: 'Pudełko 3D',
      flipFront: 'Przód',
      flipBack: 'Obróć',
      openClose: 'Zamknij',
      openBox: 'Otwórz',
      order: 'Zamów'
    },
    contact: {
      srHeading: 'Kontakt',
      labels: {
        booking: 'Booking i koncerty: booking@yfl.pl (kopiuj)',
        biznes: 'Biznes i współprace: biznes@yfl.pl (kopiuj)',
        ig: 'Instagram',
        yt: 'YouTube',
        sp: 'Spotify',
        shop: 'Sklep YFL'
      },
      teletext: {
        title: 'KONTAKT',
        bookingHead: 'BOOKING · KONCERTY',
        bookingHeadShort: 'BOOKING·KONC.',
        bizHead: 'BIZNES · WSPÓŁPRACE',
        bizHeadShort: 'BIZNES·WSPÓŁPR.',
        copyBtn: '[KOPIUJ]',
        copyShort: 'KOPIUJ',
        copied: 'SKOPIOWANO ✓',
        shopLabel: 'SKLEP.YFL.PL',
        fastextShop: 'SKLEP',
        footer: 'YOUNG MULTI · SITE BY ITOM.DEV'
      }
    },
    notFound: {
      message: 'Nie ma takiej strony',
      cta: 'WRACAJ DO BAZY'
    },
    errorBoundary: {
      title: 'Utracono sygnał 3D',
      desc: 'Twoja przeglądarka zresetowała kontekst graficzny WebGL.',
      reload: 'ODŚWIEŻ STRONĘ'
    }
  },
  eng: {
    htmlLang: 'en',
    meta: {
      title: 'Young Multi – Fan-made Concept Site | Lost Media, Music, Merch',
      description:
        `Fan-made concept site for Polish rapper Young Multi (Michał Rychlik), unofficial project. ${lm('New album LOST MEDIA out 11.12.2026', 'New album LOST MEDIA out now')}, single "CHROME BABY", discography, YFL merch & booking.`,
      notFoundTitle: '404 – Page Not Found | Young Multi'
    },
    header: {
      logoAlt: 'YFL Logo — back to top',
      shopLabel: 'SHOP',
      shopAria: 'Official YFL Store',
      langSwitchAria: 'Switch language to Polish',
      menuOpenAria: 'Open menu',
      menuCloseAria: 'Close menu',
      soundLabel: 'Sound'
    },
    hero: {
      scrollCue: 'Scroll to explore'
    },
    rail: {
      navAria: 'Chapters',
      sliderAria: 'Tape: position in the story',
      announce: (n, total, label) => `Chapter ${n} of ${total}: ${label}`,
      backToStart: 'Back to the start',
      indexOpen: 'Chapter index',
      indexTitle: 'Chapters',
      indexNow: 'Now',
      indexStart: 'Start',
      close: 'Close',
      chapters: [
        { id: 'hero', label: 'Start' },
        { id: 'nowa-piosenka', label: 'Single' },
        { id: 'dyskografia', label: 'Albums' },
        { id: 'o-mnie', label: 'About' },
        { id: 'merch', label: 'Merch' },
        { id: 'kontakt', label: 'Contact' }
      ]
    },
    menu: {
      dialogAria: 'Menu',
      navAria: 'Chapters',
      creditLabel: 'Unofficial fan concept · YFL · Site by iTom',
      items: [
        { id: 'nowa-piosenka', label: 'New Single', anchor: 'nowa-piosenka' },
        { id: 'albumy', label: 'Albums', anchor: 'dyskografia' },
        { id: 'o-mnie', label: 'About', anchor: 'o-mnie' },
        { id: 'merch', label: 'Merch', anchor: 'merch' },
        { id: 'kontakt', label: 'Contact', anchor: 'kontakt' }
      ]
    },
    single: {
      watchAria: (artists, title) => `Watch ${artists} — ${title} music video on YouTube`,
      kicker: (date) => `New single, ${date}`,
      fromAlbum: (album) => `from the album ${album}`,
      prodBy: (producers) => `prod. ${producers}`,
      streamsAria: 'Streaming platforms',
      allPlatforms: 'All platforms'
    },
    albums: {
      sectionTitle: 'Discography',
      soon: 'soon',
      playTape: 'Play tape',
      tracklist: 'Tracklist',
      openAria: (title) => `${title}: open tracklist`,
      goToAria: (title) => `Jump to album ${title}`,
      sceneTop: (year) => `DISCOGRAPHY · ${year}`,
      close: 'CLOSE',
      releaseKicker: (year) => `Release ${year}`,
      albumKicker: (year) => `Album, ${year}`,
      tracksRevealed: (shown) => `${shown} SINGLES REVEALED · FULL TRACKLIST (20 TRACKS) TBA`,
      tracksCount: (count) => `${count} TRACKS`,
      listenAlbum: 'Listen on Spotify',
      preorderAlbum: 'Pre-order CD',
      listenCue: 'LISTEN ↗',
      hiddenTrackSr: 'Track not yet revealed',
      hint: 'SCROLL ↕ · ESC',
      notes: {
        'nowa-fala': 'Debut LP. #1 OLiS chart, Platinum.',
        trapstar: 'Back to #1 on OLiS, Platinum. Feat. Peja, Bedoes, Żabson.',
        'trap-after-death': 'Entirely produced by Fast Life Sharky. Dark and heavy.',
        toxic: 'Rage-era return. Platinum.',
        'lost-media': lm(
          'Upcoming album. Singles "Red Alabaster (Intro)", "Power Up", "CHROME BABY", "Za każdym ra2em", "AK47" & "Gdzie mój dom?" out now.',
          'New album, released 11.12.2026. 20 tracks, Young Family Label.'
        )
      }
    },
    about: {
      heading: 'About: Young Multi',
      chapters: [
        {
          index: '01',
          title: 'Origins',
          words: [
            'A kid from',
            ['Głubczyce'],
            'who started with gaming. His name came from',
            ['MultiGameplayGuy'],
            '— one of the biggest gaming channels on Polish YouTube.'
          ]
        },
        {
          index: '02',
          title: 'Nowa Fala',
          words: [
            'In 2017 his debut',
            ['“Nowa Fala”'],
            'went straight to',
            ['#1 on the OLiS chart.'],
            'Jumping from YouTube into trap divided the scene. He did it anyway.'
          ]
        },
        {
          index: '03',
          title: 'Young Family',
          words: [
            'Started solo: zero connections, a mic, and the internet. Today he leads',
            ['Young Family Label'],
            'and opened the door for a new wave of creators.'
          ]
        }
      ],
      stats: [
        [lm('4', '5'), 'albums'],
        ['2×', '#1 OLiS chart'],
        ['3×', 'platinum'],
        ['2017', 'debut']
      ]
    },
    merch: {
      presale: lm('Pre-order, release 11.12.2026', 'Out now, released 11.12.2026'),
      desc: 'Physical CD edition in a collector DVD case with booklet. Ships December.',
      limited: 'Limited box, 499 PLN',
      priceShort: '59 PLN',
      ctrlAria: '3D DVD Box controls',
      flipFront: 'Front',
      flipBack: 'Flip',
      openClose: 'Close',
      openBox: 'Open',
      order: 'Order'
    },
    contact: {
      srHeading: 'Contact',
      labels: {
        booking: 'Booking & shows: booking@yfl.pl (copy)',
        biznes: 'Business & collabs: biznes@yfl.pl (copy)',
        ig: 'Instagram',
        yt: 'YouTube',
        sp: 'Spotify',
        shop: 'YFL Store'
      },
      teletext: {
        title: 'CONTACT',
        bookingHead: 'BOOKING · LIVE SHOWS',
        bookingHeadShort: 'BOOKING · SHOWS',
        bizHead: 'BUSINESS · COLLABS',
        bizHeadShort: 'BUSINESS·COLLAB',
        copyBtn: '[COPY]',
        copyShort: 'COPY',
        copied: 'COPIED ✓',
        shopLabel: 'SHOP · YFL.PL',
        fastextShop: 'SHOP',
        footer: 'YOUNG MULTI · SITE BY ITOM.DEV'
      }
    },
    notFound: {
      message: 'Page not found',
      cta: 'RETURN TO BASE'
    },
    errorBoundary: {
      title: '3D Signal Lost',
      desc: 'Your browser reset the WebGL graphics context.',
      reload: 'RELOAD PAGE'
    }
  }
};
