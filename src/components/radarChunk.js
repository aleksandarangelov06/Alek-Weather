let promise = null
let component = null

export function loadWeatherRadar() {
  promise ??= import('./WeatherRadar')
    .then((m) => (component = m.WeatherRadar))
    .catch((e) => { promise = null; throw e })
  return promise
}

export function loadedWeatherRadar() {
  return component
}
