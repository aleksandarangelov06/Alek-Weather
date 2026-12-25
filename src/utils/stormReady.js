// What to do before a serious storm gets here, as [step, why]. Once it's here there's
// nothing left to get ready, and a warning has steps of its own (stormSteps.js).
const POWER = ['Charge your phone', 'And find a flashlight, in case the power goes out.']
const LOOSE = ['Bring in anything loose', 'Chairs, bins and umbrellas can blow away.']

const STEPS = {
  hurricane: [
    ['Look up your evacuation zone', 'Leave early if officials tell you to.'],
    ['Store water and food', 'Enough for three days.'],
    ['Charge phones and fill the tank', 'Power and gas can be out for days.'],
  ],
  snow: [['Run errands before it starts', 'Roads get worse from the first hour.'], ['Get the shovel and salt out', 'Keep them where you can reach them.']],
  ice: [['Run errands before it starts', 'Even a thin coat makes roads slick.'], ['Salt the steps and driveway', 'It works best before the ice does.']],
  wind: [LOOSE, ['Park away from trees', 'Branches come down first.']],
  thunder: [LOOSE, ['Plan to be inside', 'If you can hear thunder, lightning can reach you.']],
  rain: [['Clear drains and gutters', 'So the water has somewhere to go.'], ['Move things off the basement floor', 'Low spots flood first.']],
}

const SERIOUS = 60

/** { by, steps }: up to three, and the time to have them done by. Null when there's no call for it. */
export function stormReady(b, outage, nowIso) {
  const by = b.phase === 'ahead' ? b.onset : b.phase === 'alert' ? b.alertFrom : null
  if (!(by > nowIso)) return null
  const power = (outage?.level ?? 0) >= 1
  if (!power && b.severity < SERIOUS && !b.event) return null
  if (/hurricane|tropical|typhoon|storm surge/i.test(b.event)) return { by, steps: STEPS.hurricane }
  const steps = STEPS[b.kind] ?? STEPS.wind
  return { by, steps: power ? [POWER, ...steps] : steps }
}
