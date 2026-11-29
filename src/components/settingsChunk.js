export const loadSettingsPage = () => import('./SettingsPage')

export function preloadSettings() {
  loadSettingsPage()
}
