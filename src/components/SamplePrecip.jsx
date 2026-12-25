import { useState } from 'react'
import { rainSoon } from '../utils/rainSoon'
import { sampleShower } from '../utils/samplePrecip'
import { RainSoonCard } from './RainSoon'
import { localNow } from './web/webData'

// The rain card with made-up weather in it, for editing the layout on a dry day.

export function SampleRain({ timezone }) {
  const [info] = useState(() => rainSoon(sampleShower(localNow(timezone))))
  return <RainSoonCard info={info} timezone={timezone} />
}
