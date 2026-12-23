import { lazy, Suspense } from 'react'
import { loadReorderList } from './reorderChunk'
import { ReorderRowView } from './ReorderRowView'
import { ChunkBoundary } from './ChunkBoundary'

const makeImpl = () => lazy(() => loadReorderList().then(m => ({ default: m.ReorderList })))
let ReorderListImpl = makeImpl()
const freshImpl = () => { ReorderListImpl = makeImpl() }

function StaticRows({ blocks, removable = [], onRemove, meta, variant, View = ReorderRowView, viewProps }) {
  return blocks.map(id => (
    <View key={id} {...viewProps?.(id)} id={id} meta={meta} variant={variant} onRemove={removable.includes(id) ? onRemove : null} />
  ))
}

export function ReorderList(props) {
  return (
    <ChunkBoundary fallback={() => <StaticRows {...props} />} onRetry={freshImpl}>
      <Suspense fallback={<StaticRows {...props} />}>
        <ReorderListImpl {...props} />
      </Suspense>
    </ChunkBoundary>
  )
}
