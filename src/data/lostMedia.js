// LOST MEDIA premieres at midnight, Polish time (CET = UTC+1), on 11.12.2026. Everything on the
// page that reads "pre-order / soon / out on 11.12" derives from LOST_MEDIA_OUT, so the site flips
// to "out now" on its own: anyone who loads it after midnight sees the album as released.
// ?lm=out or ?lm=soon forces either state (for checking both before / after the date).
export const LOST_MEDIA_RELEASE_AT = Date.parse('2026-12-11T00:00:00+01:00');
export const LOST_MEDIA_DATE = '11.12.2026';

function forcedState() {
  if (typeof window === 'undefined') return null;
  try {
    const v = new URLSearchParams(window.location.search).get('lm');
    return v === 'out' ? true : v === 'soon' ? false : null;
  } catch {
    return null;
  }
}

export const LOST_MEDIA_OUT = forcedState() ?? Date.now() >= LOST_MEDIA_RELEASE_AT;

export const LOST_MEDIA_SPOTIFY = 'https://open.spotify.com/album/75RssKh5YwmTkNsgpnqZb2';
