import { GripVertical, Minus } from 'lucide-react'
import { blockMeta } from './blockMeta'

// `meta` names a row and gives its icon: the forecast's cards by default.
// `variant` 'tile' draws it as a square for a grid of them (Settings > Tiles > Details),
// with the remove button on its corner.
export function ReorderRowView({ id, onRemove, rowRef, handleRef, handleProps, style, dragging = false, meta = blockMeta, variant = 'row' }) {
  const { label, Icon } = meta(id)
  if (variant === 'tile') {
    return (
      <div
        ref={rowRef}
        className={`card reorder-tile${dragging ? ' reorder-tile--dragging' : ''}`}
        style={style}
      >
        <div className="reorder-tile-handle" ref={handleRef} {...handleProps}>
          <Icon size={22} className="reorder-row-icon" aria-hidden="true" />
          <span className="reorder-tile-label">{label}</span>
        </div>
        {/* Outside the handle, so tapping it can never start a drag. */}
        {onRemove && (
          <button
            type="button"
            className="reorder-row-action reorder-row-action--remove reorder-tile-badge"
            onClick={() => onRemove(id)}
            aria-label={`Hide ${label}`}
          >
            <Minus size={14} strokeWidth={3} aria-hidden="true" />
          </button>
        )}
      </div>
    )
  }
  return (
    <div
      ref={rowRef}
      className={`card reorder-row${dragging ? ' reorder-row--dragging' : ''}`}
      style={style}
    >
      {/* Outside the handle, so tapping it can never start a drag. */}
      {onRemove ? (
        <button
          type="button"
          className="reorder-row-action reorder-row-action--remove"
          onClick={() => onRemove(id)}
          aria-label={`Remove ${label}`}
        >
          <Minus size={16} strokeWidth={3} aria-hidden="true" />
        </button>
      ) : (
        <span className="reorder-row-action reorder-row-action--none" aria-hidden="true" />
      )}
      <div className="reorder-row-handle" ref={handleRef} {...handleProps}>
        <Icon size={19} className="reorder-row-icon" aria-hidden="true" />
        <span className="reorder-row-label">{label}</span>
        <GripVertical size={19} className="reorder-row-grip" aria-hidden="true" />
      </div>
    </div>
  )
}
