// Single source of truth for the current single (used by the story chapter S3 and the mini-player).

export const LATEST_RELEASE = {
  titleLine1: 'ZA KAŻDYM',
  titleLine2: 'RA2EM',
  fullTitle: 'ZA KAŻDYM RA2EM',
  artists: 'YOUNG MULTI FT. JULA',
  album: 'LOST MEDIA',
  releaseDate: '19.11.2026',
  albumDate: '11.12.2026',
  producers: 'KUBI PRODUCENT & MARCELI',
  // (as set in the S3 meta, in normal case)
  artistsLine: 'Young Multi, Jula',
  albumLine: 'Lost Media',
  producersLine: 'Kubi Producent, Marceli',
  coverSrc: '/release-cover.webp',
  youtubeUrl: 'https://www.youtube.com/watch?v=KMQQtlTJvMo',
  smartLink: 'https://yfl.lnk.to/ZAKAZDYMRA2EM',
  platforms: [
    { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/album/0iCigoQ7ouq3U8IqmxKmQc' },
    {
      id: 'apple',
      name: 'Apple Music',
      url: 'https://music.apple.com/pl/album/za-ka%C5%BCdym-ra2em-single/6836876495'
    },
    { id: 'ytmusic', name: 'YouTube Music', url: 'https://music.youtube.com/watch?v=KMQQtlTJvMo' },
    { id: 'smartlink', name: 'All platforms', url: 'https://yfl.lnk.to/ZAKAZDYMRA2EM' }
  ]
};
