// What's New in Settings, newest release first. Add an entry whenever a version goes up
// (patchNotes.test.js fails without one): about five notes, a sentence or two each. The full
// list goes in the GitHub release.
//
// `android` and `web` are that release's version numbers; leave one out if it didn't change.
// `on`: a note for only the Android app ('android') or only the web ('web').
export const RELEASES = [
  {
    date: '2026-12-24',
    android: '3.3',
    web: '4.1.3',
    notes: [
      { text: 'Weather alerts say when they start and end and what to expect, with an icon for each hazard.' },
      { text: 'Choose whose forecast you see under Sources in Settings, and compare how accurate each one has been near you.', on: 'android' },
      { text: 'Choose whose forecast you see under Forecast Source in Settings, and compare how accurate each one has been near you.', on: 'web' },
      { text: 'Rain is named by how hard it falls, so a day and its hours agree. In the US, light rain that other forecasts don’t expect shows as cloud.' },
      { text: 'The rainfall card is simpler, and the storm card’s chart is smoother. Both now give the same end time.' },
      { text: 'Arrows on the radar show where storms are heading. You can turn them off in the map’s layers menu.', on: 'web' },
      { text: 'Fixed the radar and Storm Center freezing, and the Storm Center opening when you click Home.', on: 'web' },
      { text: 'On the launch screen, the app’s icon turns into the current weather, and the weather icon moves.', on: 'android' },
      { text: 'New notification sounds, with one just for weather alerts. A notice of rain about to start counts down to it.', on: 'android' },
    ],
  },
  {
    date: '2026-12-23',
    android: '3.2',
    web: '4.1.2',
    notes: [
      { text: 'New weather icons: soft, rounded 3D clouds, with a deep blue one for storms.' },
      { text: 'The launch screen shows the current weather where the app opens.', on: 'android' },
      { text: 'The pages behind Details are redesigned, with the reading in a sentence and a chart of the next 24 hours.' },
      { text: 'In the lower 48 states, new radar scans arrive about every 2 minutes. They used to take 6 to 8.' },
      { text: 'The Storm Center shows what’s really falling outside now, and says whether a tornado is on the ground or only seen on radar.' },
      { text: 'Each notification sound has a Test button, which also tells you if something is keeping it quiet.', on: 'android' },
    ],
  },
  {
    date: '2026-12-23',
    android: '3.1',
    web: '4.1.1',
    notes: [
      { text: 'The daily forecast covers up to 15 days, with rain and snow amounts on wet days.' },
      { text: 'A new Home: the weather now and the day in words, then the next 24 hours, the week beside a small radar, and the conditions.', on: 'web' },
      { text: 'The full radar map has its own tab.', on: 'web' },
      { text: 'A storm card appears under the current weather while a storm is on or near. It says when the storm is at its worst and when it eases.', on: 'android' },
      { text: 'Notifications have their own sounds, and can warn you about a first freeze, extreme heat, high wind and poor air quality.', on: 'android' },
      { text: 'In the US, the current temperature comes from the nearest weather station.' },
      { text: 'Widgets have two looks to choose from and a refresh button.', on: 'android' },
      { text: 'On Automatic, the radar changes to the nearest station as you move the map.' },
    ],
  },
  {
    date: '2026-12-22',
    android: '3.0',
    web: '4.1.0',
    notes: [
      { text: 'The Storm Center is redesigned: what’s coming, when and how much, over a scene that follows the forecast.' },
      { text: 'Explore can find places having a kind of weather right now, from heavy rain to clear skies.' },
      { text: 'Hold a spot on the full-size radar map to see its weather. On a computer, right-click.' },
      { text: 'Each day in the forecast opens its own page, with a sentence on the day and its hours.' },
      { text: 'Tap a chip in the briefing for more, such as what to wear through the day.' },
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
