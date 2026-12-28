// What's New in Settings, newest release first. Add an entry whenever a version goes up
// (patchNotes.test.js fails without one): eight at most, a few plain words each, saying what is
// new and not how it works.
//
// `android` and `web` are that release's version numbers; leave one out if it didn't change.
// `on`: a note for only the Android app ('android') or only the web ('web').
export const RELEASES = [
  {
    date: '2026-12-27',
    android: '3.8',
    notes: [
      { text: 'Widgets update more reliably with the app closed, especially on Samsung phones.' },
      { text: 'Widgets match the app’s forecast more closely.' },
      { text: 'New Keep Widgets Updated setting, on phones that need it.' },
      { text: 'Bug fixes.' },
    ],
  },
  {
    date: '2026-12-27',
    android: '3.7',
    web: '4.1.7',
    notes: [
      { text: 'Smoother page opening and closing.', on: 'android' },
      { text: 'Cleaner loading screen.' },
      { text: 'New icons for hail, sleet, freezing rain, blizzards, haze and wind.' },
      { text: 'Ice buildup in Storm Center.' },
      { text: 'Redrawn rain and snow on the radar.' },
      { text: 'Simpler Sources page.' },
      { text: 'Separate storm notifications with their own sound.', on: 'android' },
      { text: 'Bug fixes.' },
    ],
  },
  {
    date: '2026-12-26',
    android: '3.6',
    web: '4.1.6',
    notes: [
      { text: 'Faster, smoother app, with bug fixes.' },
      { text: 'More accurate rain, snow and sleet.' },
      { text: 'Improved weather icons.' },
      { text: 'Smoother radar, with new rain and snow colors.' },
      { text: 'Radar forecast up to 5 hours ahead.' },
      { text: 'New Storm Center scenes.' },
      { text: 'New look when you hold a card.', on: 'android' },
      { text: 'Clearer rain and snow notifications.', on: 'android' },
      { text: 'Redesigned settings.', on: 'web' },
    ],
  },
]

/** The releases of one platform ('android' or 'web'), each with its number there and its notes. */
export const releasesFor = (platform, releases = RELEASES) => releases
  .filter((r) => r[platform])
  .map((r) => ({
    version: r[platform],
    date: r.date,
    notes: r.notes.filter((n) => !n.on || n.on === platform).map((n) => n.text),
  }))
