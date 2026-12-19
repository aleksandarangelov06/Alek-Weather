import {
  Bookmark, ChevronDown, History, House, MapPin, Play, RefreshCw, TriangleAlert, RadioTower, Zap,
} from 'lucide-react'
import './HelpArt.css'

const BASE = import.meta.env.BASE_URL

// Small animated pictures for the help cards. Decorative: the card's text says it all.

export function RadarArt() {
  return (
    <div className="wa wa-radar">
      <div className="wa-map">
        <MapLines />
        <div className="wa-storm">
          <i className="wa-cell wa-cell--1" />
          <i className="wa-cell wa-cell--2" />
          <i className="wa-cell wa-cell--3" />
          <i className="wa-cell wa-cell--4" />
        </div>
        <span className="wa-pin"><MapPin size={20} /></span>
      </div>
      <div className="wa-timeline">
        <span className="wa-play"><Play size={12} /></span>
        <span className="wa-track"><i /></span>
        <span className="wa-time">Now</span>
      </div>
    </div>
  )
}

export function LayersArt() {
  return (
    <div className="wa wa-layers">
      <div className="wa-map wa-map--short">
        <MapLines />
        <svg className="wa-areas" viewBox="0 0 300 160" preserveAspectRatio="none">
          <path className="wa-outlook" d="M-10 120 C 60 80, 140 70, 210 40 S 300 20, 320 30 L 320 170 L -10 170 Z" />
          <path className="wa-warn" d="M120 70 L 175 58 L 190 96 L 140 112 Z" />
        </svg>
        <span className="wa-site wa-site--on" style={{ left: '44%', top: '20%' }}>KLWX</span>
        <span className="wa-site" style={{ left: '12%', top: '58%' }}>KAKQ</span>
        <span className="wa-site" style={{ left: '74%', top: '64%' }}>KDOX</span>
        <span className="wa-pin" style={{ left: '52%', top: '60%' }}><MapPin size={18} /></span>
      </div>
      <div className="wa-panel">
        <span className="wa-row"><TriangleAlert size={14} /> Alerts<i className="wa-sw is-on" /></span>
        <span className="wa-row"><RadioTower size={14} /> Radar sites<i className="wa-sw is-on" /></span>
        <span className="wa-row wa-row--seg">
          <Zap size={14} /> Storm outlook
          <span className="wa-seg"><span>Off</span><b>Day 1</b><span>Day 2</span></span>
        </span>
      </div>
    </div>
  )
}

export function LogoArt() {
  return (
    <div className="wa wa-logo">
      <div className="wa-brand">
        <span className="wa-glow" />
        <span className="wa-brand-pill">
          <img src={`${BASE}logo-transparent.svg`} alt="" />
          <span><b>Alek</b> Weather</span>
        </span>
      </div>
      <div className="wa-levels">
        <span className="wa-level wa-level--warn"><i />Warning</span>
        <span className="wa-level wa-level--watch"><i />Watch</span>
        <span className="wa-level wa-level--adv"><i />Advisory</span>
      </div>
    </div>
  )
}

export function PlaceArt() {
  return (
    <div className="wa wa-place-art">
      <div className="wa-place">
        <span className="wa-place-pin"><MapPin size={15} /></span>
        <span className="wa-place-text"><b>Baltimore, Maryland</b><small>Today · Updated just now</small></span>
        <b className="wa-place-temp">72°</b>
        <ChevronDown size={14} className="wa-place-chev" />
      </div>
      <div className="wa-menu">
        <span className="wa-kicker">This place</span>
        <span className="wa-toggle wa-toggle--a"><House size={15} /> Home location<i /></span>
        <span className="wa-toggle wa-toggle--b"><Bookmark size={15} /> Saved<i /></span>
        <span className="wa-toggle"><RefreshCw size={15} /> Refresh</span>
        <span className="wa-kicker">Your places</span>
        <span className="wa-toggle"><History size={15} /> Annapolis, Maryland</span>
      </div>
    </div>
  )
}

function MapLines() {
  return (
    <svg className="wa-roads" viewBox="0 0 300 200" preserveAspectRatio="none">
      <path d="M-10 150 C 60 120, 110 160, 170 110 S 260 60, 320 70" />
      <path d="M40 -10 C 60 60, 90 110, 80 210" />
      <path d="M200 -10 C 190 70, 230 130, 260 210" />
    </svg>
  )
}
