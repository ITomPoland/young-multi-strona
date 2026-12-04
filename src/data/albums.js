// Discography shown on the album ring (story chapter S5). Clicking an album opens its scene:
// the cover becomes the backdrop and the tracklist runs in a barrel (AlbumScene).
import nowaFala from '../assets/NowafalaCover.avif?w=1024&format=webp';
import trapstar from '../assets/trapstarCover.avif?w=1024&format=webp';
import tad from '../assets/tadCover.avif?w=1024&format=webp';
import toxic from '../assets/toxicCover.avif?w=1024&format=webp';

export const ALBUMS = [
  {
    id: 'nowa-fala',
    title: 'NOWA FALA',
    year: '2017',
    cover: nowaFala,
    listenUrl: 'https://open.spotify.com/album/2PbAxvDGicFP4ZPuviDu2d',
    note: 'Debiut. 1. miejsce OLiS, Platyna.',
    tracklist: [
      'Nowy sezon',
      'Skrrrt (feat. Beteo)',
      'Diamenty (feat. Bedoes)',
      'Plotki',
      'Więcej',
      'Nowa Fala',
      'Pytasz mnie (feat. Merghani)',
      'Dron (feat. Nocny Sosa)',
      'Beast Mode',
      'Trap',
      'Kim ty jesteś?',
      'Pusta szklanka',
      'Warszawa nocą (feat. TXNSHI)',
      'Czemu nie wierzyłeś',
      'Plecak',
      'Pogba',
      'Lifestyle',
      'Ona dzwoni (feat. Merghani)',
      'Hollywood (feat. Young Jacob, Raff J.R)',
      'Nie wiem'
    ]
  },
  {
    id: 'trapstar',
    title: 'TRAPSTAR',
    year: '2018',
    cover: trapstar,
    listenUrl: 'https://open.spotify.com/album/3ACCBb3oc6BpFdezUv6CFK',
    note: 'Znowu 1. miejsce OLiS, Platyna. Peja, Bedoes, Żabson.',
    tracklist: [
      'Self Made',
      'Podziały (feat. Peja)',
      'Ronaldinho',
      'Córka tatusia',
      'Trap II',
      'Plan',
      'Błysk flesza',
      'Skrzydła',
      'Kosmita (feat. Żabson)',
      'Jeden dzień',
      'Noc rozliczenia',
      'High Life',
      'Kiedy odejdę (feat. Bedoes)'
    ]
  },
  {
    id: 'trap-after-death',
    title: 'TRAP AFTER DEATH',
    year: '2019',
    cover: tad,
    listenUrl: 'https://open.spotify.com/album/6VpwsvDZgGAptONixRbQu4',
    note: 'Całość: Fast Life Sharky. Ciemno i ciężko.',
    tracklist: [
      '9 żyć',
      'Skate 3',
      'Torba',
      'Modelki (feat. Aleshen)',
      'Trotyl',
      'Trap Forteca (feat. Simpson)',
      'Fck Fame (feat. A.M, Skengdo)',
      'Fake Freestyle',
      'Drip (feat. Co Cash)',
      'Tsunami',
      '10K (feat. Matiskater)',
      'K4FLE! (feat. Żabson)'
    ]
  },
  {
    id: 'toxic',
    title: 'TOXIC',
    year: '2021',
    cover: toxic,
    listenUrl: 'https://open.spotify.com/album/4ffBtV3qGXuUwhudySZdle',
    note: 'Powrót w stylu rage. Platyna.',
    tracklist: [
      'Bez serca (feat. Miszel, Matiskater)',
      'Ballada o samotności (vlone)',
      'Toxic Luv (feat. White 2115)',
      'Przekręt (feat. Trill Pem)',
      '48100',
      'Oscar (feat. White Widow)',
      'Mam już dość',
      'Beksa',
      'Bardzo boli',
      'Fanta (feat. Waima)',
      'Nigdy nie śpię',
      'Ziomeczki ziomy',
      'S3N!',
      'Sól',
      'Wolność',
      'Blik',
      'Trill',
      'Toast'
    ]
  },
  {
    // announced, not out yet: shown as a damaged tape. null = a track not revealed yet
    id: 'lost-media',
    title: 'LOST MEDIA',
    year: '11.12.2026',
    cover: '/release-cover.jpg',
    upcoming: true,
    listenUrl: 'https://sklep.yfl.pl/products/lost-media-cd-przedsprzedaz',
    note: 'Zapowiedź. Single „Red Alabaster (Intro)” i „Za każdym ra2em” już są.',
    tracklist: ['Red Alabaster (Intro)', 'Za każdym ra2em (feat. Jula)', null, null, null]
  }
];
