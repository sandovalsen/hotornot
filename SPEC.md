# Hotornot — v1 Spec

A mobile-first PWA for campers on holiday. The user sets a desired temperature
range and receives a distance-sorted list of nearby areas whose forecast falls
into that range, so they can drive somewhere with the weather they want.

## Core decisions

| Area | Decision |
|---|---|
| **Time window** | Now + next 3 days (not a future-trip planner). |
| **Origin** | Geolocation-first; manual place-search fallback via Open-Meteo forward geocoding. User can override GPS origin. |
| **Distance metric** | Straight-line (haversine), computed locally. |
| **Search radius** | Adjustable control, default ~250 km, hard cap 500 km. |
| **Candidate universe** | A 0.5° (~50 km) geographic grid over the radius — uniform spatial coverage, no city bias. |
| **Match rule** | A grid cell matches if its **average daytime high** over the window is within `[min, max]`. |
| **Result count** | Sorted by distance, capped to top 10–20. |
| **Empty-result fallback** | (1) in-range sorted by distance → (2) manual "expand radius" up to cap → (3) permanent safety net: near-misses ranked by **temperature closeness** to the band. |
| **Naming (no backend)** | Bundled European GeoNames extract (populated places ≥1,000 pop + park/natural features); client-side nearest-neighbor on the top results only; always display the label's distance from the actual hit for honesty. |
| **Result card** | Place + distance-from-user; label-distance when loose; day-high & night-low per day (now + 3); "open in maps" deep link (`geo:`/Apple/Google Maps URL). Near-misses also show °C delta from the desired range. |
| **Data source** | Open-Meteo, called directly from the client. Request `temperature_2m_max` / `temperature_2m_min`, daily, 4 days. Coordinates batched into a few multi-coordinate requests. Client-side cell cache keyed by cell + forecast issue-time (reused by radius expansion and repeat searches). |
| **Stack** | React + Vite + TypeScript + `vite-plugin-pwa`, static-hosted (Vercel/Netlify/GitHub Pages). No state-management library. |
| **Units / view** | °C only. Ranked list, no in-app map. |

## Architecture notes

- **No backend.** Static site + direct Open-Meteo calls + a bundled dataset.
  Each user's searches are independent; nothing is shared server-side.
- **Why a grid, not a city list:** temperature is a continuous spatial field.
  Matching over a uniform grid avoids population bias and surfaces rural spots;
  city/feature names are attached only as a *display label* afterward.
- **Cost control levers** (instead of coarsening further): client-side cell
  cache, bounded default radius, *manual* (not automatic) radius expansion,
  and minimal min/max-only payloads.

## Deferred to v2+

- Trip-date targeting (pick future dates → forecast over that window).
- Real driving distance / time (routing API on the top-N straight-line matches).
- Adaptive grid refinement toward 0.25° around promising in-range zones.
- Camping-specific POIs (campgrounds/parks via OSM).
- Separate day/night target ranges.
- °F toggle.
- In-app interactive map.
- Native iOS/Android app.

## Flags to verify before / at implementation

- Open-Meteo's exact **per-request coordinate limit** and **rate quotas**
  (affects batch size, not the architecture).
- Open-Meteo free tier is **non-commercial** — monetizing needs a paid plan or
  a different/self-hosted source.
- Confirm a suitable **European GeoNames extract** and its license/attribution
  before bundling.
