# Hotornot

A mobile-first PWA for campers: set a desired temperature range and get a
distance-sorted list of nearby areas to drive to that match it. See
[SPEC.md](./SPEC.md) for the full v1 design and rationale.

## Stack

React + Vite + TypeScript, `vite-plugin-pwa`, no backend. Forecasts come from
[Open-Meteo](https://open-meteo.com/) (free for non-commercial use), called
directly from the client.

## How it works

1. **Grid** — a 0.5° lattice of points within the search radius (`engine/geo.ts`).
2. **Forecast** — batched multi-coordinate Open-Meteo requests, cached per cell
   (`engine/openMeteo.ts`).
3. **Match** — a cell qualifies if its average daytime high over now+3 days is
   within the desired band; results sort by distance, with a
   temperature-closeness near-miss fallback (`engine/search.ts`).
4. **Name** — the top results are labelled by nearest place from a bundled
   dataset (`engine/places.ts`, `data/places.ts`).

## Develop

```sh
npm install
npm run dev      # local dev server
npm run build    # typecheck + production build
node scripts/smoke.mjs   # verify Open-Meteo contract + grid counts
```

## Places dataset

`public/places-eu.json` (~74k European populated places) is generated from the
GeoNames `cities1000` dump:

```sh
curl -sSL -o /tmp/cities1000.zip https://download.geonames.org/export/dump/cities1000.zip
cd /tmp && unzip -o cities1000.zip cities1000.txt
node scripts/build-places.mjs /tmp/cities1000.txt
```

GeoNames data is licensed **CC BY 4.0** — the app must show attribution.

## Land/sea mask

`public/land.json` filters out grid cells over water (you can't camp on the
sea) before any forecast is fetched. Generated from Natural Earth's 50m land
polygons (public domain), clipped to Europe. The 50m resolution matters near
coasts: the coarser 110m coastline bulges offshore and lets near-shore sea
cells (e.g. ~9km off Dieppe) leak through as "land".

```sh
curl -sSL -o /tmp/ne_50m_land.geojson \
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson
node scripts/build-landmask.mjs /tmp/ne_50m_land.geojson
```

## Known v1 flags

- **Parks/natural features** are not yet in the dataset (cities1000 is populated
  places only); rural hits are labelled with the nearest town and its distance.
  Adding parks/peaks/lakes needs the larger GeoNames `allCountries` dump.
- **GeoNames attribution** still needs to be surfaced in the UI.
- The land mask is 50m resolution: reliable along coasts at the 0.5° grid scale,
  but very small islands / very narrow inlets may still be misclassified. A 10m
  mask is a drop-in swap if needed (larger asset).
- Open-Meteo's exact per-request coordinate limit / rate quotas should be
  confirmed (affects `BATCH_SIZE`, not architecture).
- Open-Meteo free tier is non-commercial.
