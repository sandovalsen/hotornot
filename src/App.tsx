import { useState } from 'react'
import { runSearch } from './engine/search'
import { geocode, type GeocodeResult } from './engine/geocode'
import { loadPlaces } from './data/places'
import { nearestPlace } from './engine/places'
import type { LatLon, SearchResponse, SearchResult } from './engine/types'
import './App.css'

const DEFAULT_RADIUS_KM = 250
const MAX_RADIUS_KM = 500
const RADIUS_STEP_KM = 100

type Status = 'idle' | 'locating' | 'loading' | 'done' | 'error'

function mapsUrl(loc: LatLon): string {
  return `https://www.google.com/maps?q=${loc.lat.toFixed(4)},${loc.lon.toFixed(4)}`
}

// Forecasts start at the location's local "today" (timezone=auto), so the first
// two days are Today/Tomorrow and the rest are named by weekday.
function formatDay(dateStr: string, index: number): string {
  if (index === 0) return 'Today'
  if (index === 1) return 'Tomorrow'
  // Pinned to English so weekdays match the hardcoded Today/Tomorrow labels.
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
  })
}

// Daytime-high range label, e.g. "21–24°C" (or "22°C" when flat).
function highLabel(r: SearchResult): string {
  const lo = Math.round(r.highMin)
  const hi = Math.round(r.highMax)
  return lo === hi ? `${lo}°C` : `${lo}–${hi}°C`
}

function ResultCard({ r }: { r: SearchResult }) {
  return (
    <li className="card">
      <div className="card-head">
        <span className="place">{r.name}</span>
        <span className="dist">{Math.round(r.distanceKm)} km away</span>
      </div>
      <div className="card-sub">
        <span className="avg">highs {highLabel(r)}</span>
        {!r.inRange && (
          <span className="delta">
            {r.bandDelta > 0 ? '+' : ''}
            {r.bandDelta.toFixed(1)}°C from your range
          </span>
        )}
      </div>
      <div className="days">
        {r.days.map((d, i) => (
          <div className="day" key={d.date}>
            <span className="day-date">{formatDay(d.date, i)}</span>
            <span className="day-high">{Math.round(d.high)}°</span>
            <span className="day-low">{Math.round(d.low)}°</span>
            <span className="day-precip">{d.precip.toFixed(1)}mm</span>
          </div>
        ))}
      </div>
      <a className="maps" href={mapsUrl(r.location)} target="_blank" rel="noreferrer">
        Open in maps →
      </a>
    </li>
  )
}

function App() {
  const [origin, setOrigin] = useState<LatLon | null>(null)
  const [originLabel, setOriginLabel] = useState('')
  const [manualQuery, setManualQuery] = useState('')
  const [radiusKm, setRadiusKm] = useState(DEFAULT_RADIUS_KM)
  const [tempMin, setTempMin] = useState<number | ''>(15)
  const [tempMax, setTempMax] = useState<number | ''>(22)
  const [dryOnly, setDryOnly] = useState(true)
  const [sunnyOnly, setSunnyOnly] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const [showAbout, setShowAbout] = useState(false)
  const [geoOptions, setGeoOptions] = useState<GeocodeResult[]>([])
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')
  const [response, setResponse] = useState<SearchResponse | null>(null)

  function useGeolocation() {
    setStatus('locating')
    setError('')
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude }
        setOrigin(coords)
        try {
          const places = await loadPlaces()
          setOriginLabel(nearestPlace(coords, places).name)
        } catch {
          setOriginLabel('Current location')
        }
        setStatus('idle')
      },
      (err) => {
        setError(`Couldn't get your location (${err.message}). Enter a place instead.`)
        setStatus('idle')
      },
    )
  }

  function chooseOrigin(hit: GeocodeResult) {
    setOrigin({ lat: hit.lat, lon: hit.lon })
    setOriginLabel(hit.label)
    setGeoOptions([])
    setManualQuery('')
  }

  async function useManualOrigin() {
    if (!manualQuery.trim()) return
    setStatus('locating')
    setError('')
    setGeoOptions([])
    try {
      const hits = await geocode(manualQuery.trim())
      if (hits.length === 0) {
        setError(`No place found for "${manualQuery}".`)
      } else if (hits.length === 1) {
        chooseOrigin(hits[0])
      } else {
        // Ambiguous name — let the user pick.
        setGeoOptions(hits)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Geocoding failed.')
    } finally {
      setStatus('idle')
    }
  }

  async function search(radius: number) {
    if (!origin || tempMin === '' || tempMax === '') return
    setStatus('loading')
    setError('')
    try {
      const res = await runSearch({ origin, radiusKm: radius, tempMin, tempMax, dryOnly, sunnyOnly })
      setResponse(res)
      setStatus('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed.')
      setStatus('error')
    }
  }

  const canExpand =
    status === 'done' &&
    response !== null &&
    response.matches.length === 0 &&
    radiusKm < MAX_RADIUS_KM

  function expandRadius() {
    const next = Math.min(radiusKm + RADIUS_STEP_KM, MAX_RADIUS_KM)
    setRadiusKm(next)
    void search(next)
  }

  const rangeReady = tempMin !== '' && tempMax !== '' && tempMin <= tempMax
  const rangeInverted = tempMin !== '' && tempMax !== '' && tempMin > tempMax

  return (
    <main className="app">
      <header>
        <h1>Hotornot</h1>
        <p className="tagline">Find a place to drive to with the weather you want.</p>
      </header>

      <section className="controls">
        <div className="origin">
          {origin ? (
            <span className="origin-set">📍 {originLabel}</span>
          ) : (
            <span className="origin-unset">No location set</span>
          )}
          <button type="button" onClick={useGeolocation}>
            Use my location
          </button>
          <div className="manual">
            <input
              type="text"
              placeholder="or type a place…"
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void useManualOrigin()}
            />
            <button type="button" onClick={() => void useManualOrigin()}>
              Set
            </button>
          </div>
          {geoOptions.length > 1 && (
            <ul className="geo-options">
              {geoOptions.map((opt) => (
                <li key={`${opt.lat},${opt.lon}`}>
                  <button type="button" onClick={() => chooseOrigin(opt)}>
                    {opt.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="range">
          <label>
            Min °C
            <input
              type="number"
              value={tempMin}
              onChange={(e) =>
                setTempMin(e.target.value === '' ? '' : Number(e.target.value))
              }
            />
          </label>
          <label>
            Max °C
            <input
              type="number"
              value={tempMax}
              onChange={(e) =>
                setTempMax(e.target.value === '' ? '' : Number(e.target.value))
              }
            />
          </label>
        </div>

        <button
          type="button"
          className="options-toggle"
          aria-expanded={showOptions}
          onClick={() => setShowOptions((v) => !v)}
        >
          {showOptions ? '▾' : '▸'} Options
        </button>

        {showOptions && (
          <div className="options-panel">
            <div className="radius">
              <label>
                Radius: {radiusKm} km
                <input
                  type="range"
                  min={RADIUS_STEP_KM}
                  max={MAX_RADIUS_KM}
                  step={RADIUS_STEP_KM}
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                />
              </label>
            </div>

            <label className="check-toggle">
              <input
                type="checkbox"
                checked={dryOnly}
                onChange={(e) => setDryOnly(e.target.checked)}
              />
              Dry only (no significant rain)
            </label>

            <label className="check-toggle">
              <input
                type="checkbox"
                checked={sunnyOnly}
                onChange={(e) => setSunnyOnly(e.target.checked)}
              />
              Sunny only (not overcast)
            </label>
          </div>
        )}

        {(dryOnly || sunnyOnly) && (
          <div className="active-filters">
            <span className="active-filters-label">Only showing:</span>
            {dryOnly && <span className="chip">☔ Dry</span>}
            {sunnyOnly && <span className="chip">☀ Sunny</span>}
          </div>
        )}

        <button
          type="button"
          className="go"
          disabled={!origin || status === 'loading' || !rangeReady}
          onClick={() => void search(radiusKm)}
        >
          {status === 'loading' ? 'Searching…' : 'Find matches'}
        </button>
        {rangeInverted && <p className="warn">Min must be ≤ max.</p>}
      </section>

      {error && <p className="error">{error}</p>}

      {status === 'done' && response && (
        <section className="results">
          {response.originMatches && response.originResult && (
            <div className="here-banner">
              <strong>You're already there. ☀️</strong>
              <span>
                {originLabel || 'Where you are'} matches your weather right now
                (daytime highs {highLabel(response.originResult)}) — no need to
                travel. Other options below if you'd like a change of scene.
              </span>
            </div>
          )}
          {response.cellsEvaluated === 0 ? (
            <>
              <h2>No towns within {radiusKm} km</h2>
              <p className="empty-note">
                Hotornot covers mainland Europe. There are no towns to drive to
                within range of here — try a location in Europe{' '}
                {radiusKm < MAX_RADIUS_KM ? 'or a larger radius' : ''}.
              </p>
              {canExpand && (
                <button type="button" className="expand" onClick={expandRadius}>
                  Expand to {Math.min(radiusKm + RADIUS_STEP_KM, MAX_RADIUS_KM)} km
                </button>
              )}
            </>
          ) : response.matches.length > 0 ? (
            <>
              <h2>{response.matches.length} matches</h2>
              <ul className="cards">
                {response.matches.map((r) => (
                  <ResultCard key={`${r.location.lat},${r.location.lon}`} r={r} />
                ))}
              </ul>
            </>
          ) : response.nearMisses.length === 0 ? (
            <>
              <h2>No {[dryOnly && 'dry', sunnyOnly && 'sunny'].filter(Boolean).join(' & ')} spots within {radiusKm} km</h2>
              <p className="empty-note">
                Nothing here matches your weather filters. Loosen them in Options,
                or widen the search.
              </p>
              <div className="empty-actions">
                <button type="button" onClick={() => setShowOptions(true)}>
                  Adjust filters
                </button>
                {canExpand && (
                  <button type="button" className="expand" onClick={expandRadius}>
                    Expand to {Math.min(radiusKm + RADIUS_STEP_KM, MAX_RADIUS_KM)} km
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <h2>No spots in range within {radiusKm} km</h2>
              {canExpand && (
                <button type="button" className="expand" onClick={expandRadius}>
                  Expand to {Math.min(radiusKm + RADIUS_STEP_KM, MAX_RADIUS_KM)} km
                </button>
              )}
              <p className="near-miss-intro">Closest to your range:</p>
              <ul className="cards">
                {response.nearMisses.map((r) => (
                  <ResultCard key={`${r.location.lat},${r.location.lon}`} r={r} />
                ))}
              </ul>
            </>
          )}
          <p className="diag">{response.cellsEvaluated} towns checked</p>
        </section>
      )}

      <section className="about-wrap">
        <button
          type="button"
          className="about-toggle"
          aria-expanded={showAbout}
          onClick={() => setShowAbout((v) => !v)}
        >
          {showAbout ? '▾' : '▸'} How the search works
        </button>
        {showAbout && (
          <div className="about">
            <p>
              Hotornot finds towns within driving distance whose weather matches
              what you want, and sorts them by how close they are to you.
            </p>
            <h3>Where it looks</h3>
            <p>
              It divides your search radius into roughly 30&nbsp;km cells and picks
              the most populous town in each. So every result is a real town you
              can drive to — never an empty point in a field or out at sea — spread
              evenly across the whole radius. Coverage is mainland Europe.
            </p>
            <h3>How each filter works</h3>
            <ul>
              <li>
                <strong>Temperature</strong> — a town matches only if its daytime
                high stays within your Min–Max range on <strong>both today and
                tomorrow</strong>. (Not an average, so a too-hot or too-cold day
                won't sneak through.)
              </li>
              <li>
                <strong>Dry</strong> (optional) — today and tomorrow must each stay
                under about 2&nbsp;mm of rain.
              </li>
              <li>
                <strong>Sunny</strong> (optional) — on today and tomorrow, at
                least about 40% of the daylight hours must be sunshine (so it
                won't be entirely overcast).
              </li>
            </ul>
            <h3>Why today and tomorrow?</h3>
            <p>
              Near-term forecasts are the reliable ones, and they're what you act
              on for a short trip. The next couple of days are still shown on each
              card for context, but they don't affect matching.
            </p>
            <h3>The results</h3>
            <p>
              Closest matches come first. If nothing matches, you'll see the
              closest near-misses instead (with how far off they are), and you can
              widen the radius. If your own location already matches, it says so up
              top — no need to travel.
            </p>
          </div>
        )}
      </section>

      <footer className="attribution">
        Weather by{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>{' '}
        (CC BY 4.0). Place data ©{' '}
        <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames
        </a>{' '}
        (CC BY 4.0).
      </footer>
    </main>
  )
}

export default App
