import { whenWords } from '../../utils/stormBrief'
import { OUTAGE_WORDS, outageWhy } from '../../utils/outageRisk'
import { RiskMeter } from './RiskMeter'

/** The chance of losing power, and what's behind it. */
export function StormPower({ risk, units, nowIso }) {
  const peak = risk.peak ? `, strongest around ${whenWords(risk.peak, nowIso)}` : ''
  return <RiskMeter label="Power outage risk" words={OUTAGE_WORDS} level={risk.level} why={`${outageWhy(risk, units)}${peak}`} />
}
