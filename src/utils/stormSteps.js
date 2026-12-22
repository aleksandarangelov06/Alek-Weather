// What to do in a warning for right here, right now: most urgent first, as [step, why].
const LISTEN = ['Keep alerts on', 'Stay put until the warning ends.']
const INSIDE = [
  ['Stay inside', 'Until 30 minutes after the last thunder.'],
  ['Keep away from windows', 'Hail and flying debris break glass.'],
  ['Keep alerts on', 'A tornado can form with little warning.'],
]

const STEPS = [
  [/tornado/i, [
    ['Go to an inside room on the lowest floor', 'A basement is best. Put walls between you and outside.'],
    ['Cover your head', 'A mattress, blankets or a helmet.'],
    ['Leave a mobile home or car', 'Get to the nearest sturdy building.'],
    LISTEN,
  ]],
  [/flood/i, [
    ['Move to higher ground', 'Leave low spots and basements.'],
    ['Stay off flooded roads', 'A foot of moving water can carry a car away.'],
    ['Keep alerts on', 'Water can rise again after the rain stops.'],
  ]],
  [/squall|dust/i, [
    ['Wait to drive', 'You could lose sight of the road in seconds.'],
    ['If you’re already out, slow down', 'Pull well off the road if you can’t see.'],
  ]],
  [/hurricane|tropical|typhoon|storm surge/i, [
    ['Leave if officials have told you to', 'Go early, while roads are open.'],
    ['Otherwise, stay in an inside room', 'Keep away from windows, even if it goes calm.'],
    ['Never drive through flood water', 'A foot of moving water can carry a car away.'],
    LISTEN,
  ]],
]

export const stormSteps = (event) => STEPS.find(([re]) => re.test(event))?.[1] ?? INSIDE
