# Hotornot

A mobile-first PWA for campers: set a desired temperature range and get a
distance-sorted list of nearby towns to drive to that match it. [SPEC.md](./SPEC.md)
captures the original v1 design and rationale; v2 (current) changes the search
to operate on real towns rather than a grid — see below.

## Stack

React + Vite + TypeScript, `vite-plugin-pwa`, no backend. Forecasts come from
[Open-Meteo](https://open-meteo.com/) (free for non-commercial use), called
directly from the client.

## How it works (v2)

1. **Candidates** — spatial binning: the search radius is divided into ~30km
   cells and the most-populous town in each cell is kept (`engine/binning.ts`).
   This gives even coverage of the whole radius, real named destinations, and
   bounded candidate counts in dense regions — and sea/empty areas drop out for
   free (no towns to bin).
2. **Forecast** — batched multi-coordinate Open-Meteo requests for daily temp
   max/min and precipitation, cached per town (`engine/openMeteo.ts`).
3. **Match** — a town qualifies if its average daytime high over now+3 days is
   within the desired band. An optional **Dry only** filter additionally
   requires every day to stay under 2mm. Results sort by distance, with a
   temperature-closeness near-miss fallback (`engine/search.ts`).

## Develop

```sh
npm install
npm run dev      # local dev server
npm run build    # typecheck + production build
node scripts/smoke.mjs   # verify the Open-Meteo contract
```

## Places dataset

`public/places-eu.json` (~74k European places, with population + country) is
generated from the GeoNames `cities1000` dump:

```sh
curl -sSL -o /tmp/cities1000.zip https://download.geonames.org/export/dump/cities1000.zip
cd /tmp && unzip -o cities1000.zip cities1000.txt
node scripts/build-places.mjs /tmp/cities1000.txt
```

GeoNames data is licensed **CC BY 4.0** — the app must show attribution. Note:
no population floor is applied (many real towns have population 0 in GeoNames).

## Known flags

- **GeoNames attribution** still needs to be surfaced in the UI.
- **Tourist-info link** (a "visit &lt;town&gt;, &lt;country&gt;" web-search link
  per result) is planned but not yet built.
- **No in-app map**: a self-drawn coastline map was tried and removed (too sparse
  to be useful); a real tiled map would need a tile provider + key.
- Open-Meteo's exact per-request coordinate limit / rate quotas should be
  confirmed (affects `BATCH_SIZE`, not architecture).
- Open-Meteo free tier is non-commercial.
