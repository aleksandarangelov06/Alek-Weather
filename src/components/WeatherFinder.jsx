import { useEffect, useState } from 'react'
import { ExploreLimitError } from '../utils/explore'
import { findWeather, WEATHER_TYPES } from '../utils/weatherFinder'
import { PlaceSection } from './PlaceRows'

const TIMES = [
  { id: 'any', label: 'Any time' },
  { id: 'day', label: 'Day' },
  { id: 'night', label: 'Night' },
]
const SHOWN = 12
const NO_READINGS = []

// Kept while the app is open: opening a place closes Explore, and coming back
// carries on with the same search.
let lastPick = { typeId: null, time: 'any' }

/** Explore's search by weather. `readings` are the world check's, once `ready`; `card` is the
    class its two blocks take on the web's page. */
export function WeatherFinder({ readings = NO_READINGS, ready, renderPlace, card = '' }) {
  const [pick, setPick] = useState(lastPick)
  const [ask, setAsk] = useState({ n: 0, more: false })
  const [state, setState] = useState({ key: null, data: null, error: null })
  const type = WEATHER_TYPES.find((t) => t.id === pick.typeId) ?? null
  const search = type ? `${type.id}|${pick.time}` : null
  const key = `${search}|${ask.n}`

  const choose = (patch) => {
    setPick((p) => ({ ...p, ...patch }))
    setAsk((a) => ({ n: a.n, more: false }))
  }

  useEffect(() => { lastPick = pick }, [pick])

  useEffect(() => {
    if (!type || !ready) return
    let live = true
    findWeather(type, pick.time, readings, { more: ask.more, isCancelled: () => !live }).then(
      (data) => { if (live) setState({ key, search, data, error: null }) },
      (error) => { if (live) setState((s) => ({ key, search, data: s.search === search ? s.data : null, error })) },
    )
    return () => { live = false }
  }, [type, pick.time, ready, readings, ask, key, search])

  const loading = !!type && state.key !== key
  // The last results stay up while the same search looks further.
  const data = state.search === search ? state.data : null
  const error = loading ? null : state.error
  const name = type?.label.toLowerCase()

  return (
    <>
      <section className={`ss-section${card}`} aria-labelledby="explore-find">
        <h2 id="explore-find" className="ss-section-title">Find weather</h2>
        <div className="explore-chips" role="group" aria-label="Weather to find">
          {WEATHER_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`ss-chip explore-chip${pick.typeId === t.id ? ' is-on' : ''}`}
              aria-pressed={pick.typeId === t.id}
              onClick={() => choose({ typeId: pick.typeId === t.id ? null : t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {type && (
        <div className={`explore-found${card}`} aria-live="polite">
          <div className="explore-times" role="group" aria-label="Time of day there">
            {TIMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`ss-chip${pick.time === t.id ? ' is-on' : ''}`}
                aria-pressed={pick.time === t.id}
                onClick={() => choose({ time: t.id })}
              >
                {t.label}
              </button>
            ))}
          </div>

          {data?.found.length > 0 && (
            <PlaceSection
              title={data.near ? `Closest to ${name}` : type.label}
              aside={!loading && `${data.checked} places checked`}
            >
              {data.found.slice(0, SHOWN).map((r) => renderPlace(r))}
            </PlaceSection>
          )}
          {data && !data.found.length && !loading && !error && (
            <p className="explore-line">Nowhere checked has that right now.</p>
          )}
          {loading && (
            <div className="ss-status explore-status">
              <span className="spinner ss-spinner" aria-hidden="true" />
              Checking places…
            </div>
          )}
          {error && (
            <div className="explore-line" role="alert">
              {error instanceof ExploreLimitError
                ? 'The free weather service’s request limit is used up for now. Try again in about half an hour.'
                : (
                  <>
                    <span>Couldn’t check more places.</span>
                    <button type="button" className="ss-chip explore-chip" onClick={() => setAsk((a) => ({ n: a.n + 1, more: a.more }))}>Try again</button>
                  </>
                )}
            </div>
          )}
          {data?.left > 0 && !loading && !error && (
            <button type="button" className="ss-chip explore-wide" onClick={() => setAsk((a) => ({ n: a.n + 1, more: true }))}>
              Check more places
            </button>
          )}
        </div>
      )}
    </>
  )
}
