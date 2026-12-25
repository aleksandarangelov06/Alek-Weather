/** Whether a forecast day (`YYYY-MM-DD`, in the place's own time) is Christmas Day. */
export const isChristmas = (date) => date.endsWith('-12-25')
