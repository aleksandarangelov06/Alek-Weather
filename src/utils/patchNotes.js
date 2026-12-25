// What's New in Settings, newest release first. Add an entry whenever a version goes up
// (patchNotes.test.js fails without one): ten notes at most, a sentence or two each. The full
// list goes in the GitHub release.
//
// `android` and `web` are that release's version numbers; leave one out if it didn't change.
// `on`: a note for only the Android app ('android') or only the web ('web').
export const RELEASES = [
  {
    date: '2026-12-24',
    android: '3.4',
    web: '4.1.4',
    notes: [
      { text: 'New app icon, with the same 3D sun and cloud as the forecast.' },
      { text: 'The sun, moon, snow, fog and heavy rain icons are now 3D like the clouds. The outline icons are redrawn to match, and the two sets are called 3D and 2D in Settings.' },
      { text: 'New start screen. The last place you opened fills the top with its weather and sky, and your other places are listed below.', on: 'android' },
      { text: 'Home is easier to read at a glance. Rain and the next hours come right after the current weather, and the week is a plain list. Tap Show 15 days for the rest.', on: 'android' },
      { text: 'Home is redesigned: today in words, a strip of the next 24 hours, then the week beside the radar.', on: 'web' },
      { text: 'Redesigned widgets that say what’s coming, like “Rain from 3 PM”. Widgets and notifications now go by the same reading as the app, radar included.', on: 'android' },
      { text: 'Falling rain on the main screen looks more like real rain and is easier to see on dark skies.' },
      { text: 'You can search Settings.' },
      { text: 'Details has two new pages: what to wear through the day, and how good it is for being outside, driving and exercise.' },
      { text: 'In the US, fog is checked against nearby airport weather stations, so it shows up when the forecast misses it.' },
      { text: 'The radar opens faster and no longer flashes when you zoom.' },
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
