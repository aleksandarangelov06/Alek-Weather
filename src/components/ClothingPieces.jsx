import { Shirt } from 'lucide-react'
import {
  TankTop, Shorts, LongSleeve, Hoodie, Jacket, Coat, Beanie, Mitten, Scarf, Boot, RainUmbrella,
} from './clothingGlyphs'
import { PIECE_LABELS } from '../utils/briefing'

const PIECE_ICONS = {
  tank: TankTop, tshirt: Shirt, shorts: Shorts, longsleeve: LongSleeve, hoodie: Hoodie,
  jacket: Jacket, coat: Coat, beanie: Beanie, scarf: Scarf, gloves: Mitten,
  umbrella: RainUmbrella, boots: Boot,
}

/** One piece's icon, by its id. */
export function PieceIcon({ id, size = 20 }) {
  const Icon = PIECE_ICONS[id]
  return Icon ? <Icon size={size} aria-hidden="true" /> : null
}

/** An outfit drawn piece by piece (ids from outfitPieces), each with its name. */
export function Pieces({ ids, size }) {
  return (
    <ul className={`brief-pieces brief-pieces--${size}`}>
      {ids.map(id => {
        const Icon = PIECE_ICONS[id]
        return (
          <li key={id} className="brief-piece">
            <span className="brief-piece-icon" aria-hidden="true">{Icon && <Icon size={size === 'sm' ? 20 : 24} />}</span>
            <span className="brief-piece-label">{PIECE_LABELS[id]}</span>
          </li>
        )
      })}
    </ul>
  )
}
