import { useState } from 'react'
import { runSearch } from './engine/search'
import { geocode } from './engine/geocode'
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

function ResultCard({ r }: { r: SearchResult }) {
  return (
    <li className="card">
      <div className="card-head">
        <span className="place">{r.name}</span>
        <span className="dist">{Math.round(r.distanceKm)} km away</span>
      </div>
      <div className="card-sub">
        <span className="avg">avg high {r.avgDaytimeHigh.toFixed(1)}°C</span>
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
  const [dryOnly, setDryOnly] = useState(false)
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

  async function useManualOrigin() {
    if (!manualQuery.trim()) return
    setStatus('locating')
    setError('')
    try {
      const hit = await geocode(manualQuery.trim())
      if (!hit) {
        setError(`No place found for "${manualQuery}".`)
      } else {
        setOrigin({ lat: hit.lat, lon: hit.lon })
        setOriginLabel(hit.label)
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
      const res = await runSearch({ origin, radiusKm: radius, tempMin, tempMax, dryOnly })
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

        <label className="dry-toggle">
          <input
            type="checkbox"
            checked={dryOnly}
            onChange={(e) => setDryOnly(e.target.checked)}
          />
          Dry only (no significant rain)
        </label>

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
          {response.matches.length > 0 ? (
            <>
              <h2>{response.matches.length} matches</h2>
              <ul className="cards">
                {response.matches.map((r) => (
                  <ResultCard key={`${r.location.lat},${r.location.lon}`} r={r} />
                ))}
              </ul>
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
          <p className="diag">{response.cellsEvaluated} grid cells evaluated</p>
        </section>
      )}
    </main>
  )
}

export default App
