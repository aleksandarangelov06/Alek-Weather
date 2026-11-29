import { useEffect, useState } from 'react'
import { WeatherCanvas } from './WeatherCanvas'
import { sceneFor } from '../utils/weatherScene'

const FADE_MS = 700

export function SkyStage({ sky, gyro, hold, animate, bgRef }) {
  const key = sky ? `${sky.c}|${sceneFor(sky.code) ?? ''}` : null
  const [stage, setStage] = useState(() => ({
    current: sky ? { id: 0, key, sky } : null,
    leaving: [],
    nextId: 1,
  }))

  const lastLeaving = stage.leaving[stage.leaving.length - 1]?.id
  useEffect(() => {
    if (lastLeaving == null) return
    const t = setTimeout(() => setStage(s => ({ ...s, leaving: [] })), FADE_MS)
    return () => clearTimeout(t)
  }, [lastLeaving])

  if ((stage.current?.key ?? null) !== key) {
    setStage(s => ({
      current: sky ? { id: s.nextId, key, sky } : null,
      leaving: animate && s.current ? [...s.leaving, s.current] : [],
      nextId: s.nextId + 1,
    }))
    return null
  }

  const layers = stage.current ? [...stage.leaving, stage.current] : stage.leaving
  return layers.map(layer => {
    const current = layer === stage.current
    return (
      <div key={layer.id} className={`sky-layer${current ? '' : ' sky-layer--leaving'}`} aria-hidden="true">
        <div ref={current ? bgRef : undefined} className={`sky-bg ${(current ? sky : layer.sky).c}`} />
        <WeatherCanvas code={(current ? sky : layer.sky).code} gyro={gyro} hold={current && hold} />
      </div>
    )
  })
}
