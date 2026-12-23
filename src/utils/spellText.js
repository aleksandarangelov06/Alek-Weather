// How long rain or snow has left, as coarse as the hourly forecast it comes from.
export function timeLeft(ms) {
  const min = Math.round(ms / 60000 / 5) * 5
  if (min < 10) return 'Ending soon'
  if (min < 60) return `${min} min left`
  return `${Math.round(min / 60)} hr left`
}
