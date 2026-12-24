import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { releasesFor } from '../../utils/patchNotes'
import { SHOW_APP_SETTINGS } from '../../utils/devShell'
import './WhatsNewView.css'

const day = (date) => new Date(`${date}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

function Notes({ notes }) {
  return <ul className="whats-new-notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
}

function Earlier({ release }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="settings-row about-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <div className="settings-row-label">Version {release.version}</div>
        <span className="settings-row-value">{day(release.date)}</span>
        <ChevronRight size={16} className={`about-chevron${open ? ' open' : ''}`} aria-hidden="true" />
      </button>
      {open && <div className="about-content"><Notes notes={release.notes} /></div>}
    </>
  )
}

/** The notes for this version, with earlier ones folded under it. */
export function WhatsNewView() {
  const [latest, ...earlier] = releasesFor(SHOW_APP_SETTINGS ? 'android' : 'web')
  return (
    <>
      <section className="card settings-card whats-new">
        <div className="whats-new-head">
          <h3>Version {latest.version}</h3>
          <span>{day(latest.date)}</span>
        </div>
        <Notes notes={latest.notes} />
      </section>
      {earlier.length > 0 && (
        <>
          <div className="settings-group-label">Earlier versions</div>
          <div className="card settings-card">
            {earlier.map((r) => <Earlier key={r.version} release={r} />)}
          </div>
        </>
      )}
    </>
  )
}
