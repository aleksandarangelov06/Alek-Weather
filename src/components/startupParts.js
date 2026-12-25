// What the first screen doesn't show, split out of the startup code (see lazyPart.jsx).
// The daily forecast and Details sit below the first screen of the stack; the others
// open on request. App preloads them all on idle once the boot screen is gone.
import { lazyPart } from './lazyPart'

export const DailyForecast = lazyPart(() => import('./DailyForecast'), 'DailyForecast', { placeholder: 480, label: 'The daily forecast' })
export const WeatherDetails = lazyPart(() => import('./WeatherDetails'), 'WeatherDetails', { placeholder: 640, label: 'Details' })
export const ChipDetails = lazyPart(() => import('./ChipDetails'), 'ChipDetails', { label: 'This page' })
export const RainPage = lazyPart(() => import('./RainPage'), 'RainPage', { label: 'This page' })
export const HelpPage = lazyPart(() => import('./HelpPage'), 'HelpPage', { label: 'Help' })
export const SearchSheet = lazyPart(() => import('./SearchSheet'), 'SearchSheet', { label: 'Search' })
export const SavedCitiesPage = lazyPart(() => import('./SavedCitiesPage'), 'SavedCitiesPage', { label: 'Your places' })
