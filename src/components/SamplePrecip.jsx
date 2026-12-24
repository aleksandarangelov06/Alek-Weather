import { useState } from 'react'
import { rainSoon } from '../utils/rainSoon'
import { sampleShower, sampleSpell } from '../utils/samplePrecip'
import { PrecipTotals } from './PrecipTotals'
import { RainSoonCard } from './RainSoon'
import { localNow } from './web/webData'

// The two rain cards with made-up weather in them, for editing the layout on a dry day.

export function SampleRain({ timezone }) {
  const [info] = useState(() => rainSoon(sampleShower(localNow(timezone))))
  return <RainSoonCard info={info} timezone={timezone} />
}

const RAIN_CODE = 63

export function SampleTotals({ timezone, units }) {
  const [hourly] = useState(() => sampleSpell(localNow(timezone)))
  return <PrecipTotals hourly={hourly} timezone={timezone} units={units} liveCode={RAIN_CODE} current={{}} minutely={null} radarClear={null} />
}
