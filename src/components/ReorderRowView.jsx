import { GripVertical, Minus } from 'lucide-react'
import { blockMeta } from './blockMeta'

export function ReorderRowView({ id, onRemove, rowRef, handleRef, handleProps, style, dragging = false }) {
  const { label, Icon } = blockMeta(id)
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
