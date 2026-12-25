// Where a held card would land among the others. Everything is measured from where the cards
// were when it was picked up, so a finger resting on a border can't flip them back and forth.

// How far a card's leading edge goes into the next one before they trade places: half of a
// short card, and no more than this of a tall one.
const REACH = 100

const reach = (card) => Math.min(card.height / 2, REACH)

/** The place of `cards[from]` ({ top, height }, top to bottom) once moved `by` down (or up, below 0). */
export function slotAt(cards, from, by) {
  const top = cards[from].top + by
  const bottom = top + cards[from].height
  let to = from
  while (to < cards.length - 1 && bottom > cards[to + 1].top + reach(cards[to + 1])) to++
  if (to > from) return to
  while (to > 0 && top < cards[to - 1].top + cards[to - 1].height - reach(cards[to - 1])) to--
  return to
}

/** How far card `i` steps aside while `cards[from]` is over place `to`. */
export function stepAside(cards, from, to, i) {
  if (i === from || (i > from && i > to) || (i < from && i < to)) return 0
  const { top, height } = cards[from]
  return i > from
    ? top - cards[from + 1].top
    : top + height - (cards[from - 1].top + cards[from - 1].height)
}
