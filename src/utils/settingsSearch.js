import { UNIT_GROUPS, UNIT_GROUP_KEYS } from './units'
import { HELP_TOPICS } from './helpTips'

// Search over Settings: the phone styles' (SettingsPage.jsx) and the Web style's (WebSettings.jsx,
// further down). Every setting here has the name
// its own row shows, so a result can point at that row.

const unitEntries = (view) => UNIT_GROUP_KEYS.map((group) => ({
  label: UNIT_GROUPS[group].label,
  view,
  words: `units ${UNIT_GROUPS[group].options.map((o) => o.label).join(' ')}${group === 'visibility' ? ' visibility miles kilometers' : ''}`,
}))

const notifyEntries = (notifying) => [
  ['Rain & Snow', 'notifications amount'],
  ['Weather Alerts', 'notifications warnings severe tornado'],
  ['Extreme Conditions', 'notifications freeze heat wind air quality'],
  ['Weather Tomorrow', 'notifications summary daily evening morning time'],
  ['Location', 'notifications place home current'],
  ['Quiet Hours', 'notifications night sleep do not disturb silent'],
  ['Sounds', 'notifications tone ringtone volume test', { fold: 'Sounds' }],
].map(([label, words, more]) => ({ label, view: 'notifications', words, ...(notifying ? more : { row: 'Notifications' }) }))

/**
 * Every setting on offer now, given `on`: what's switched on or available on this device.
 * `view` is the page it's on (null for the main list), `words` other names people use for it,
 * and `fold` the row that has to be opened first. One hidden until its switch is on gives that
 * switch as `row`, so the search still leads somewhere.
 */
export function settingsIndex(on) {
  const color = (label, words) => ({ label, view: 'colorcoding', words, ...(!on.coloring && { row: 'Color Coding' }) })
  return [
    { label: 'Units', view: 'units', words: 'imperial metric measurement' },
    { label: 'Temperature', view: 'units', words: 'units fahrenheit celsius degrees f c' },
    ...unitEntries('units'),
    on.nearby && { label: 'Open to Nearby Place', view: null, words: 'location gps start home launch current' },
    on.app && { label: 'Notifications', view: 'notifications', words: 'alerts push' },
    ...(on.app ? [
      ...notifyEntries(on.notifying),
      { label: 'Haptics', view: null, words: 'vibration vibrate touch feedback' },
    ] : []),
    on.widgetsHeld && { label: 'Keep Widgets Updated', view: null, words: 'widget battery background refresh sleeping' },
    { label: 'Theme', view: 'theme', words: 'dark light mode night appearance system' },
    { label: 'App Style', view: 'theme', words: 'design ios android default look' },
    { label: 'Weather Effects', view: 'theme', words: 'animations animated sky rain background motion' },
    on.tilt && { label: 'Gyroscope Tilt', view: 'theme', words: 'motion sensor lean rain slant', ...(!on.effects && { row: 'Weather Effects' }) },
    on.style === 'android' && { label: 'Theme Color', view: 'theme', words: 'material you wallpaper accent' },
    (on.style === 'android' || on.style === 'ios') && { label: 'Card Transparency', view: 'theme', words: 'glass see through opacity blur', ...(!on.effects && { row: 'Weather Effects' }) },
    { label: 'Icon Style', view: 'iconstyle', words: 'icons 3d 2d color outline line weather' },
    { label: 'Animated Icons', view: 'theme', words: 'icons motion animations' },
    on.appIcon && { label: 'App Icon', view: 'theme', words: 'launcher home screen logo' },
    { label: 'Color Coding', view: 'colorcoding', words: 'colors colours severity' },
    color('Hourly Forecast', 'color coding temperature'),
    color('Daily Forecast', 'color coding temperature'),
    { ...color('Glow', 'color coding temperature hot cold'), ...(on.coloring && !on.colorTemps && { row: 'Hourly Forecast' }) },
    color('Hourly Blocks', 'color coding weather sky rain snow sunny'),
    color('Hazards', 'color coding conditions briefing'),
    color('Details', 'color coding conditions tiles'),
    on.sources && { label: 'Sources', view: 'sources', words: 'forecast model european gfs ecmwf accuracy data automatic' },
    { label: 'Enhanced Accuracy', view: 'sources', words: 'radar current conditions' },
    { label: 'Sensitivity', view: 'sources', words: 'radar light balanced strong', ...(!on.enhanced && { row: 'Enhanced Accuracy' }) },
    { label: 'Precipitation', view: null, words: 'rain snow card nowcast graph' },
    on.storm && { label: 'Storm Center', view: 'storm', words: 'show hide always background scene scenery city coast beach mountains lighthouse wind farm preview weather event' },
    on.storm && { label: 'School Closures', view: 'storm', words: 'storm center snow day', ...(on.stormOff && { row: 'Show Storm Center' }) },
    on.tiles && { label: 'Detail Tiles', view: 'detailtiles', words: 'details order hide humidity wind uv pressure visibility air quality clothing activities' },
    on.updates && { label: 'App Updates', view: null, words: 'version upgrade automatic check' },
    on.whatsNew && { label: 'What’s New', view: 'whatsnew', words: 'changes release notes version' },
    on.help && { label: 'Help', view: null, words: 'support guide faq questions', action: 'help' },
    { label: 'About', view: null, words: 'data sources credits' },
    { label: 'Refresh App', view: null, words: 'reload clear cache', fold: 'About' },
    { label: 'Delete Data', view: null, words: 'clear reset erase remove saved places', fold: 'About' },
  ].filter(Boolean)
}

/** The same for the Web style: `view` is the section it's in. */
export function webSettingsIndex(on) {
  const color = (label, words) => ({ label, view: 'colors', words: `color coding ${words}`, ...(!on.coloring && { row: 'Color coding' }) })
  return [
    { label: 'Color scheme', view: 'appearance', words: 'theme dark light mode night system' },
    on.styles && { label: 'App style', view: 'appearance', words: 'design ios android web default theme' },
    { label: 'Home layout', view: 'appearance', words: 'map radar forecast' },
    { label: 'Icon style', view: 'appearance', words: 'icons 3d 2d color outline line weather' },
    { label: 'Weather effects', view: 'appearance', words: 'animations animated sky rain background motion' },
    { label: 'Radar effects', view: 'appearance', words: 'animations animated rain snow particles map motion', ...(!on.effects && { row: 'Weather effects' }) },
    { label: 'Animated icons', view: 'appearance', words: 'icons motion animations' },
    { label: 'Color coding', view: 'colors', words: 'colors colours severity' },
    color('Hourly Forecast', 'temperature'),
    color('Daily Forecast', 'temperature'),
    { ...color('Glow', 'temperature hot cold'), ...(on.coloring && !on.colorTemps && { row: 'Hourly Forecast' }) },
    color('Briefing', 'conditions hazards'),
    color('Details', 'conditions tiles'),
    { label: 'Units', view: 'forecast', words: 'imperial metric measurement', row: 'All units' },
    { label: 'Temperature', view: 'forecast', words: 'units fahrenheit celsius degrees f c' },
    ...unitEntries('forecast'),
    { label: 'Precipitation chart', view: 'forecast', words: 'rain snow card nowcast graph' },
    { label: 'Storm Center', view: 'storm', words: 'show hide always background scene scenery city coast beach mountains lighthouse wind farm preview weather event' },
    { label: 'School closures', view: 'storm', words: 'storm center snow day', ...(on.stormOff && { row: 'Show Storm Center' }) },
    on.nearby && { label: 'Open to nearby place', view: 'forecast', words: 'location gps start home launch current' },
    { label: 'Sources', view: 'sources', words: 'forecast model european gfs ecmwf accuracy data automatic' },
    { label: 'Enhanced accuracy', view: 'sources', words: 'radar current conditions' },
    { label: 'Sensitivity', view: 'sources', words: 'radar light balanced strong', ...(!on.enhanced && { row: 'Enhanced accuracy' }) },
    ...(on.app ? [{ label: 'Notifications', view: 'notifications', words: 'alerts push' }, ...notifyEntries(on.notifying)] : []),
    on.updates && { label: 'App Updates', view: 'about', words: 'version upgrade automatic check' },
    { label: 'Version', view: 'about', words: 'app number' },
    { label: 'Build', view: 'about', words: 'version number date commit' },
    on.widgetsHeld && { label: 'Keep widgets updated', view: 'about', words: 'widget battery background refresh sleeping' },
    on.help && { label: 'Help', view: 'about', words: 'support faq questions' },
    { label: 'Refresh app', view: 'about', words: 'reload clear cache' },
    { label: 'Delete data', view: 'about', words: 'clear reset erase remove saved places' },
    ...(on.guides ? HELP_TOPICS.map(({ title }) => ({ label: title, view: 'about', words: 'quick guides help how' })) : []),
    { label: 'Credits', view: 'about', words: 'about data sources' },
    { label: 'What’s new', view: 'whatsnew', words: 'changes release notes version' },
  ].filter(Boolean)
}

const wordsOf = (text) => text.toLowerCase().replace(/[’']/g, '').split(/[^\p{L}\p{N}°/]+/u).filter(Boolean)

/** The settings that have every word typed, by the start of a word: those named so come first. */
export function searchSettings(index, query) {
  const typed = wordsOf(query)
  if (!typed.length) return []
  return index
    .map((entry, i) => {
      const name = wordsOf(entry.label)
      const all = [...name, ...wordsOf(entry.words)]
      if (!typed.every((t) => all.some((w) => w.startsWith(t)))) return null
      const named = typed.every((t) => name.some((w) => w.startsWith(t)))
      return { entry, rank: named ? (name[0].startsWith(typed[0]) ? 0 : 1) : 2, i }
    })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(({ entry }) => entry)
}
