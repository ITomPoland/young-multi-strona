// Single source of truth for the current single (used by the story chapter S3 and the mini-player).

export const LATEST_RELEASE = {
  titleLine1: 'CHROME',
  titleLine2: 'BABY',
  fullTitle: 'CHROME BABY',
  artists: 'YOUNG MULTI X F1LTHY',
  album: 'LOST MEDIA',
  releaseDate: '08.12.2026',
  albumDate: '11.12.2026',
  producers: 'F1LTHY & BEN LIDSKY',
  // (as set in the S3 meta, in normal case)
  artistsLine: 'Young Multi, F1LTHY',
  albumLine: 'Lost Media',
  producersLine: 'F1LTHY, Ben Lidsky',
  // a new file name per single: /*.webp is served immutable for a year (public/_headers)
  coverSrc: '/release-cover-chrome-baby.webp',
  youtubeUrl: 'https://www.youtube.com/watch?v=PLMzHlRSbGw',
  smartLink: 'https://yfl.lnk.to/CHROMEBABY',
  platforms: [
    { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/album/7s0R5yuUCidy7Ak63lZviD' },
    {
      id: 'apple',
      name: 'Apple Music',
      url: 'https://music.apple.com/pl/album/chrome-baby-single/6844637311'
    },
    { id: 'ytmusic', name: 'YouTube Music', url: 'https://music.youtube.com/watch?v=PLMzHlRSbGw' },
    { id: 'smartlink', name: 'All platforms', url: 'https://yfl.lnk.to/CHROMEBABY' }
  ]
};
