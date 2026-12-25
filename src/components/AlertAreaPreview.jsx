import { useAlertAreaMap } from '../hooks/useAlertAreaMap'

/** The alert's ground as a small picture. */
export function AlertAreaPreview({ alert, location }) {
  const { ref, area } = useAlertAreaMap({ alert, location, still: true })
  const missing = area.status === 'empty' || area.status === 'failed'
  return (
    <>
      <span ref={ref} className="alert-page-map-view" hidden={missing} />
      {missing && <span className="alert-page-map-none">{area.status === 'failed' ? 'The map couldn’t load' : 'No mapped area'}</span>}
    </>
  )
}
