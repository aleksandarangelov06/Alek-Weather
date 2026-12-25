// What's New in Settings, newest release first. Add an entry whenever a version goes up
// (patchNotes.test.js fails without one): eight at most, a few plain words each, saying what is
// new and not how it works.
//
// `android` and `web` are that release's version numbers; leave one out if it didn't change.
// `on`: a note for only the Android app ('android') or only the web ('web').
export const RELEASES = [
  {
    date: '2026-12-24',
    android: '3.4',
    web: '4.1.4',
    notes: [
      { text: 'New app icon and weather icons, with better animations.' },
      { text: 'More realistic rain.' },
      { text: 'New start screen.', on: 'android' },
      { text: 'Cleaner home screen.' },
      { text: 'Redesigned widgets.', on: 'android' },
      { text: 'Clothing and Activities pages in Details.' },
      { text: 'Faster, smoother radar.' },
      { text: 'Search in Settings.' },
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
