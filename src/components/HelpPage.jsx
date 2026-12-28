import { useRef } from 'react'
import { ArrowLeft, X, ChevronRight, LifeBuoy } from 'lucide-react'
import { useGrow } from '../hooks/useGrow'
import { openMeteoBlockedUntil } from '../utils/openMeteoQuota'

const NARROW = '(max-width: 899px)'

function QuotaStatus() {
  const until = openMeteoBlockedUntil()
  if (!until) {
    return <p className="help-status help-status--ok">Forecasts are loading normally right now.</p>
  }
  const at = new Date(until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return (
    <p className="help-status help-status--paused">
      The app has paused forecast requests and will try again at about {at}.
    </p>
  )
}

function RequestLimits() {
  return (
    <>
      <QuotaStatus />

      <h3>Where forecasts come from</h3>
      <p>
        Alek Weather gets its forecasts from Open-Meteo, a free, open-source
        weather service. In the US, details from the National Weather Service
        are added on top, but the forecast itself always starts at Open-Meteo.
      </p>

      <h3>Free, but not unlimited</h3>
      <p>
        Open-Meteo is free for personal use, but it limits how much each
        internet connection can ask for:
      </p>
      <ul>
        <li>about <strong>600</strong> requests a minute</li>
        <li>about <strong>5,000</strong> requests an hour</li>
        <li>about <strong>10,000</strong> requests a day</li>
      </ul>
      <p>
        Past a limit, it turns every request away until that limit resets, and
        the app can't load any forecast in the meantime.
      </p>

      <h3>Why it can happen when you've barely used the app</h3>
      <p>
        The limit belongs to your internet connection, not to you. On a shared
        network (a school, an office, public Wi-Fi, some mobile carriers), many
        people can share one connection, and every app on it that uses
        Open-Meteo counts toward the same allowance.
      </p>

      <h3>What the app does about it</h3>
      <ul>
        <li>Stops sending requests until the limit resets, so it doesn't use up the allowance again the moment it comes back.</li>
        <li>Keeps showing the last readings it has for your locations, up to six hours old.</li>
        <li>Tries again by itself: after a minute for the per-minute limit, at the top of the hour for the hourly one, and once an hour for the daily one.</li>
      </ul>

      <h3>What you can do</h3>
      <ul>
        <li><strong>Wait.</strong> The minute limit clears in a minute and the hourly one at the top of the hour. The daily one can take until the next day.</li>
        <li><strong>Switch networks, then tap Try again.</strong> Moving between Wi-Fi and mobile data gives you a different connection, with its own allowance. Try again always sends one fresh request, even while the app has paused.</li>
      </ul>
    </>
  )
}

function OutsideUs() {
  return (
    <>
      <p>
        Every forecast in the app starts with Open-Meteo, a free service that
        covers the whole world. In the US, the app also uses data from the
        National Weather Service (NWS) and NOAA. Both are run by the US
        government and mostly stick to the US, so in other countries you get
        Open-Meteo with a lot less added to it.
      </p>

      <h3>What&apos;s missing</h3>
      <p>
        In the US, the NWS forecast is blended in for things like temperature,
        wind gusts, cloud cover and rain amounts, and current conditions are
        checked against the nearest weather station. Neither happens anywhere
        else.
      </p>
      <p>
        Most countries don&apos;t have weather alerts in the app either. Canada,
        Norway and Germany do, from their own weather services. Germany&apos;s
        are written in German, and the app shows them as they are.
      </p>
      <p>
        The Storm Center still works, but its snow, ice and wind amounts come
        only from the forecast model. In the US it leads with the numbers from
        the official alert when there are any.
      </p>
      <p>
        Radar is more basic too, with no forecast frames. &quot;Where does the
        radar come from?&quot; explains why. The Alek Weather Engine uses that
        same radar, so it can tell that something is falling but not how hard.
      </p>

      <h3>Is the forecast still any good?</h3>
      <p>
        Usually, yes. Open-Meteo picks the best weather model it has for each
        place, and much of Europe, Canada and Japan have detailed ones of their
        own. Other places rely on global models, which can miss what mountains
        and coastlines do to the weather, or a summer storm that pops up in an
        hour.
      </p>
      <p>
        Current conditions are where you&apos;re most likely to notice. With no
        weather station to check against, the app will sometimes say it&apos;s
        raining when it isn&apos;t, or miss rain that&apos;s falling.
      </p>

      <h3>Why not add more countries?</h3>
      <p>
        Each country&apos;s weather service works differently, so each one has to
        be added separately. Some charge for their data or don&apos;t share it in
        a form the app can use. Open-Meteo already covers everywhere, and
        it&apos;s free.
      </p>
    </>
  )
}

function WeatherEngine() {
  return (
    <>
      <p>
        Forecasts get the current weather wrong sometimes. They&apos;ll say
        it&apos;s raining when it&apos;s dry out, or miss a shower that&apos;s
        right over you. The Alek Weather Engine checks the forecast against live
        radar and corrects the current conditions when the two don&apos;t match.
      </p>

      <h3>What it checks</h3>
      <p>
        When a forecast loads, and every 3 minutes while the app is open, the
        engine looks at the radar over your location and at four points about a
        mile around it. The extra points help it tell a storm that&apos;s on top
        of you from one that&apos;s just clipping the area.
      </p>
      <p>
        In the US it uses NOAA&apos;s national radar, which also shows how hard
        the rain is coming down. Snow looks weaker than rain on radar, so when
        it&apos;s snowing the engine counts fainter echoes too.
      </p>

      <h3>When it changes what you see</h3>
      <p>
        If the forecast says rain and the radar has nothing over you, the app
        shows the sky without it. If the radar only picks up something faint,
        you&apos;ll see light rain at most. And if it&apos;s raining when the
        forecast said it wouldn&apos;t be, the app shows the rain.
      </p>
      <p>
        It usually waits for two radar scans in a row to agree, so the screen
        doesn&apos;t keep flipping between rain and sun. That means it can be a
        few minutes late. Strong storms show up right away.
      </p>

      <h3>When it stays out of the way</h3>
      <p>
        If the National Weather Service has a warning out for your area, the
        warning wins, even if the radar looks clear for a moment. The engine
        also never adds thunder on its own, because radar can&apos;t see
        lightning.
      </p>

      <h3>Outside the US</h3>
      <p>
        The engine uses RainViewer&apos;s radar there. It can tell that something
        is falling, but not how hard, and it goes by a single scan instead of
        waiting for two.
      </p>

      <h3>Changing it or turning it off</h3>
      <p>
        Look for Enhanced accuracy in Settings, under Sources. It&apos;s on by
        default. With it off, the app shows whatever the forecast says. You can
        also see what the forecast and the radar each say right now, and which
        one the app is using.
      </p>
      <p>
        Sensitivity is how easily the radar can overrule the forecast. Light
        only steps in for steady rain or snow, or when there&apos;s nothing
        nearby at all. Strong also adds drizzle the forecast missed, and is
        quicker to clear rain the radar can&apos;t see. Balanced is in between,
        and it&apos;s the default. Sensitivity doesn&apos;t do anything outside
        the US.
      </p>
    </>
  )
}

function RadarMap() {
  return (
    <>
      <p>
        Radar works by sending out pulses of radio waves and listening for what
        bounces back off rain, snow and hail. The colors on the map show how
        strong that echo is. Stronger usually means heavier.
      </p>

      <h3>In the US</h3>
      <p>
        The National Weather Service and its partners run about 160 radar
        stations, a network called NEXRAD. Each one sees rain well out to about
        140 miles. Up close, a single station gives the sharpest picture you
        can get.
      </p>
      <p>
        NOAA also stitches the stations together into one map of the country,
        called MRMS. It&apos;s a little softer and usually runs several minutes
        behind, but it doesn&apos;t stop at the edge of one station&apos;s range.
      </p>
      <p>
        On Automatic you get both: the national map when you&apos;re
        zoomed out, and the nearest station once you zoom in. To stick with one,
        open the radar on your phone and tap the tower button, or on the website
        open Layers on the radar map and click the radar at the top. If you choose the nearest station (NEXRAD),
        anything beyond that one station&apos;s range looks empty, even when it&apos;s raining there.
      </p>

      <h3>The arrows</h3>
      <p>
        In the Web layout, an arrow on a strong storm shows where it&apos;s
        heading, going by how radar has seen it move. Arrows only show on the
        newest scan, while the radar is paused, and only in the US. To turn them
        off, open the layers menu on the radar map and switch off Storm arrows.
      </p>

      <h3>The forecast part</h3>
      <p>
        Frames marked Forecast haven&apos;t happened yet. They come from HRRR, a
        NOAA weather model, and run up to three hours ahead. Rain can jump a bit
        where the real radar ends and the forecast starts, because the model
        doesn&apos;t always put a storm exactly where it is. Go by it for roughly
        when rain will arrive, not for which street gets wet.
      </p>

      <h3>Outside the US</h3>
      <p>
        Everywhere else the map uses RainViewer, which collects radar from many
        countries. You get about the last two hours and no forecast, and it
        turns blocky when you zoom in. Places with no radar nearby show nothing
        at all.
      </p>
      <p>
        The difference comes down to who shares their data. NOAA puts radar for
        the whole US online for free, and anyone can use it. Plenty of other
        countries have good radar too, but many charge for it or limit who can
        use it. Some do share it for free, Germany for one, but each covers
        mostly its own country and publishes it in its own way. The app
        doesn&apos;t use any of those yet.
      </p>
    </>
  )
}

const HELP_ARTICLES = [
  {
    id: 'request-limits',
    title: 'Why does it say the forecast service hit its request limit?',
    summary: 'What the limit is, why it can happen, and what to do.',
    Body: RequestLimits,
  },
  {
    id: 'outside-us',
    title: 'Why are forecasts outside the US less detailed?',
    summary: 'What you miss in other countries, and why.',
    Body: OutsideUs,
  },
  {
    id: 'radar',
    title: 'Where does the radar come from?',
    summary: 'What the map shows, and why the US gets more of it.',
    Body: RadarMap,
  },
  {
    id: 'weather-engine',
    title: 'How does the Alek Weather Engine work?',
    summary: 'How the app uses radar to fix the current conditions.',
    Body: WeatherEngine,
  },
]

export function HelpPage({ article, closing = false, onSelect, onBack, onClose }) {
  const ref = useRef(null)
  useGrow(ref, closing)
  const open = HELP_ARTICLES.find(a => a.id === article) ?? null
  // Wide screens always have an article showing beside the list.
  const shown = open ?? HELP_ARTICLES[0]
  const Body = shown.Body

  // On a narrow screen an article takes the list's place, so Back has a step to return to it.
  const select = (id) => {
    if (window.matchMedia(NARROW).matches) history.pushState({ overlay: 'help-article', article: id }, '')
    onSelect(id)
  }

  return (
    <div ref={ref} className={`help-page${open ? ' help-page--article' : ''}${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-label="Help">
      <header className="help-page-header">
        <button className="back-btn help-back" onClick={onBack} aria-label="Back">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
        <span className="help-page-title">
          <LifeBuoy size={18} aria-hidden="true" />
          Help
        </span>
        <button className="header-icon-btn help-close" onClick={onClose} aria-label="Close help">
          <X size={20} />
        </button>
      </header>

      <div className="help-layout">
        <nav className="help-list" aria-label="Help articles">
          {HELP_ARTICLES.map(a => (
            <button
              key={a.id}
              className={`help-list-item${a.id === shown.id ? ' help-list-item--active' : ''}`}
              aria-current={a.id === shown.id ? 'page' : undefined}
              onClick={() => select(a.id)}
            >
              <span className="help-list-text">
                <span className="help-list-title">{a.title}</span>
                <span className="help-list-summary">{a.summary}</span>
              </span>
              <ChevronRight size={16} aria-hidden="true" className="help-list-chevron" />
            </button>
          ))}
        </nav>

        <article className="help-article" key={shown.id}>
          <h2 className="help-title">{shown.title}</h2>
          <Body />
        </article>
      </div>
    </div>
  )
}
