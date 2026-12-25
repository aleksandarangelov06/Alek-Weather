// What's New in Settings, newest release first. Add an entry whenever a version goes up
// (patchNotes.test.js fails without one): eight at most, a few plain words each, saying what is
// new and not how it works.
//
// `android` and `web` are that release's version numbers; leave one out if it didn't change.
// `on`: a note for only the Android app ('android') or only the web ('web').
export const RELEASES = [
  {
    date: '2026-12-25',
    android: '3.5',
    web: '4.1.5',
    notes: [
      { text: 'Smoother animations when you open and close pages.', on: 'android' },
      { text: 'Better swipe back.', on: 'android' },
      { text: 'Hold a card to move it.', on: 'android' },
      { text: 'New alert pages.' },
      { text: 'Power outage and school closing chances in the Storm Center.' },
      { text: 'Colors in the hourly forecast.' },
      { text: 'New rain and snow icons, with Santa hats for Christmas.' },
      { text: 'Widget fixes.', on: 'android' },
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
