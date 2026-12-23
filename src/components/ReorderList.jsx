import { DndContext, closestCenter, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, verticalListSortingStrategy, useSortable, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ReorderRowView } from './ReorderRowView'

// A list is one column, so a dragged row only ever moves up or down. A grid (`tile`
// rows, laid out by the caller) moves every way.
const lockToVertical = ({ transform }) => ({ ...transform, x: 0 })

function SortableRow({ id, onRemove, meta, variant, View = ReorderRowView, viewProps }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <View
      {...viewProps?.(id)}
      id={id}
      onRemove={onRemove}
      meta={meta}
      variant={variant}
      rowRef={setNodeRef}
      handleRef={setActivatorNodeRef}
      handleProps={{ ...attributes, ...listeners }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      dragging={isDragging}
    />
  )
}

/** `View` draws a row in place of ReorderRowView, with `viewProps(id)` besides its usual props. */
export function ReorderList({ blocks, removable = [], onRemove, onMove, meta, variant = 'row', View, viewProps }) {
  const grid = variant === 'tile'
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const handleDragEnd = ({ active, over }) => {
    if (over && active.id !== over.id) onMove(active.id, over.id)
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={grid ? [] : [lockToVertical]} onDragEnd={handleDragEnd}>
      <SortableContext items={blocks} strategy={grid ? rectSortingStrategy : verticalListSortingStrategy}>
        {blocks.map(id => (
          <SortableRow key={id} id={id} meta={meta} variant={variant} View={View} viewProps={viewProps} onRemove={removable.includes(id) ? onRemove : null} />
        ))}
      </SortableContext>
    </DndContext>
  )
}
