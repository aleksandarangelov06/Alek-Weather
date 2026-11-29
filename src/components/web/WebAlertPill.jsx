import { useState } from 'react'
import { createPortal } from 'react-dom'
import { TriangleAlert } from 'lucide-react'
import { AlertModal } from '../WeatherAlerts'
import { resolveStyle } from '../../utils/alertStyle'

const RANK = { Extreme: 0, Severe: 1 }

export function WebAlertPill({ alerts, tab, location }) {
  const [open, setOpen] = useState(false)

  const severe = (alerts ?? [])
    .filter((a) => RANK[a.properties?.severity] != null)
    .sort((a, b) => RANK[a.properties.severity] - RANK[b.properties.severity])

  if (tab === 'today' || !severe.length) return null

  const top = severe[0]
  const style = resolveStyle(top.properties)
  const critical = /warning$/i.test((top.properties.event ?? '').trim())

  return (
    <>
      <button
        className={`web-alert-pill${critical ? ' web-alert-pill--critical' : ''}`}
        style={{ '--alert-color': style.color, '--alert-bg': style.bg }}
        onClick={() => setOpen(true)}
        // The pill is an icon alone, so its whole meaning has to live here.
        aria-label={`${top.properties.event}. Open alert details`}
      >
        <TriangleAlert size={16} aria-hidden="true" />
      </button>

      {open && createPortal(
        <AlertModal alert={top} location={location} onClose={() => setOpen(false)} />,
        document.getElementById('alert-portal-root') ?? document.body
      )}
    </>
  )
}
