# CLAUDE.md

## Git branches

Always pull before making changes: run `git fetch origin` and start from the latest `origin/main` before the first edit.

- On a branch whose PR is open, bring it up to date with `origin/main` first
- On `main`, or on a branch whose PR is already merged, create a new branch from `origin/main` instead

Always name the branch after the feature or fix it contains, never a random or generated name.

- Format: `<type>/<feature-name>` in lowercase kebab-case
- Types: `feat`, `fix`, `chore`, `docs`, `refactor`
- Examples: `feat/photo-captions`, `fix/departure-times`, `docs/claude-md`
- If the session assigns a generic branch (for example `claude/<random-words>`), create a feature-named branch instead and push there

## Pull requests

- Never push to `main`. Every change goes in through a pull request.
- Open the PR and stop there: never merge it, not even when CI is green. Irma reviews and clicks merge.
- Deploys run on merge to `main`. Re-run a deploy only when Irma asks.

## The context graph and the notes

Irma's notes on every irmahs.dev app are in her Obsidian notes, the repo irmahs/my-obsidian-notes (checked out at `~/Dev/my-obsidian-notes`), under `Self Hosted/`.

- Before starting work, read `Self Hosted/Context Graph.md` from that repo's `origin/main`: how irmahs.dev and every subdomain fit together (the proxy, the account service, which app talks to which, where each keeps its data). Without a checkout, read it with `gh api repos/irmahs/my-obsidian-notes/contents/Self%20Hosted/Context%20Graph.md -H "Accept: application/vnd.github.raw"`.
- When a change alters what the app is or does, update the notes too:
  - `Apps.md`, the app's section;
  - `Technologies.md`, if it adds, removes or changes a technology;
  - `Context Graph.md`, if it changes a subdomain, a redirect, a link between apps, who asks whom (sign-in, admin checks, internal calls), or where data lives. Update both the graph and the table.
- The notes go in through their own pull request, like any other change: a branch from the notes repo's `origin/main`, never their `main`. The local checkout is often left on an old branch, so work in a `git worktree` of `origin/main` rather than touching it. Link the app's PR in the notes PR.

## Checks before pushing

```sh
npm run check      # Ultracite (oxlint + oxfmt); CI fails on it
npm run typecheck
npm test           # vitest
npm run build      # the site and the bundled server
```

`server/places.test.ts` runs only with `TEST_DATABASE_URL` set (after `npm run db:up`, `postgres://irma_in_paris@localhost:5435/irma_in_paris`); the Database workflow runs it in CI.

The PostToolUse hook in `.claude/hooks/ultracite.sh` runs Ultracite and the typecheck on every file you edit.

## What this is

Irma in Paris, at paris.irmahs.dev: Paris right now, in six sections behind a side menu (on a phone, a row of tabs), in English or French. **Weather** (`/`): now, the next hours, the sun's arc and the week, from Open-Meteo. **Île-de-France** (`/region`): pollen, air pollution, humidity, temperature or wind at 29 towns (`src/data/towns.ts`) on a map of the region, from Open-Meteo (`server/region.ts`, two requests for all the towns, kept 15 minutes); the scales are in `src/lib/region-scales.ts`, each value a swatch with the dark outline beside its number in the text colour, with a legend and a table view. **Rail** (`/transport`): the next trains on every metro, RER, tram and Transilien line, from Île-de-France Mobilités' PRIM. The rider goes one step at a time under a step bar (`Stepper` in `src/components/transit.tsx`): on the metro and the tram, the line (the colourful grid of every line's badge), its direction, then the stop, in the order the line runs; on the RER and Transilien, the line, the destination, then the departure ("near me" on that step), and only the trains that call at both show, with when they arrive (PRIM's journeys, one line, no change), since not every train calls everywhere on the branches. Only the open step's choices show; a step done shows what was picked in the bar and opens again when pressed; the trains show once every step is done. Buses use the same bar without the line step. The browser remembers the line picked last and, on each RER and Transilien line, the last trip's stops by id (`src/lib/rail-memory.ts`, localStorage only). Below, only the lines with a disruption or works; picking a line narrows them to that line, and a switch there (that line / all lines) shows every one again. **Buses** (`/buses`): any bus line by its number, then direction and stop as on the metro, and the bus stops nearest the rider with what leaves each soonest. **Vélib'** (`/velib`): bikes and docks around the centre, or at the stations nearest the rider, from Paris Data, the City's copy of Vélib's feed (Vélib's own GBFS feed answers the server 403). A "near me" button asks the browser for the rider's position only when pressed; the server rounds it to about 100 m (`pointOf`) before asking PRIM or Paris Data. **Places I've been** (`/places`): the restaurants Irma has eaten at, on a map of Paris, with photos.

A Vite + React site served by a small Hono server (`server/`), which also answers `/api`:

- The browser never calls an outside API. The server asks Open-Meteo, PRIM, Vélib' and Google, parses each answer with zod as it arrives (`server/weather.ts`, `prim.ts`, `velib.ts`, `google-places.ts`), and keeps it a while (`server/cache.ts`): PRIM's lines, stops and directions a day, the weather 10 minutes, the line status 2, Vélib' 1, departures, trips and the buses near a point 30 seconds. The keys stay on the server; without the PRIM key the transport routes answer `503 no-prim-key`, without the Google key adding a place answers `503 no-google-key`.
- PRIM is reached through its Navitia API. The lines come from PRIM by physical mode (Metro, RapidTransit for RER, Tramway, LocalTrain for Transilien), keyed `metro:1`, `rer:A`, `tram:T3a`, `transilien:H`; `src/data/lines.ts` lists them in order with the network's colours, for when PRIM does not answer. A bus line is asked for by PRIM's own id (`line:IDFM:C01107`), once PRIM says it is a bus; there are too many to list. A line's two directions are PRIM's `inbound` and `outbound` routes, named by their termini, short runs left out; one way's stops in order come from its routes' vehicle journeys, branches merged (`mergeCalls`). Departures are grouped by terminus, so lines with branches need nothing special. On the RER and Transilien, each train found also says its platform when SNCF gives one (SIRI's "unknown" counts as none, `platformOf`): the server asks PRIM's SIRI Lite stop monitoring for the station too (`toPlatforms`, a stop area `stop_area:IDFM:71370` asked as `STIF:StopArea:SP:71370:`), matches trains by line and departure time (a minute either way), and shows nothing when SIRI has no platform or doesn't answer. On the RER and Transilien, each train also has its mission code ("POPI", "NICE"), in trips and in `/api/transport/departures` alike: PRIM's `headsign`, kept only when it reads as a code (`missionOf`), since on other lines the headsign is a stop's name; the train number (`trip_short_name`, "135088") is never sent. `/api/transport/departures` on an RER or Transilien line also gives each train its platform and its stops after the station, by name (`toStopsAfter`): one more request, the line's vehicle journeys through the station from an hour before the first train shown to the last, matched by journey id; a train not found simply has no `stops`. The site doesn't show them yet: they are for Irma's iPhone widget. Each disruption is summed up in English and French from PRIM's structured fields (effect, section, start); the server sends both (`Localized`), as it does the weather's labels. Below the summary, the traffic feed shows PRIM's own message for every disruption on the line, title and whole text, in French as PRIM writes it (`notices`, `noticeOf`): the server turns its HTML into plain text (`plainText`), so the browser never renders PRIM's markup.
- The maps are MapLibre (`src/components/paris-map.tsx`, loaded only on the screens with a map) drawing Protomaps' OpenStreetMap basemap in Light or Dark Matcha (`src/lib/map-style.ts`) from PMTiles files the server serves in byte ranges at `/tiles/paris.pmtiles` (Paris, to its streets) and `/tiles/idf.pmtiles` (Île-de-France, to its towns and main roads) (`server/map-file.ts`). `scripts/map-fetch.sh` cuts them from Protomaps' daily build; the label fonts are in `public/map/fonts`. Nothing is asked of another map server. Pins are React buttons that MapLibre places.
- Places and photo records are in Postgres (`places`, `place_photos`); the photos themselves are in **Garage**, an S3-compatible store in its own container (`server/storage.ts`, keys `photos/<id>/large.jpg` and `thumb.jpg`). Garage is only on the internal network: photos reach browsers through `GET /api/photos/:id/:size`, cached for a year since an id never changes.
- **A place is always a restaurant Google Maps knows.** The admin searches by name (`/api/places/search`, Places Autocomplete) and picks one (`/api/places/pick`, Place Details); the server stores Google's name, address, position and link, and its place id, unique, so a restaurant goes on the map once (places added before, from an address, have no id or link). The cuisine is one of `CUISINES` in `src/data/cuisines.ts`, started from Google's type. Each place is rated out of five for its food, service, price for the food and toilets (`RATED` in `src/lib/api.ts`, each may stay unrated), and admins can change the stars later (`PUT /api/places/:id/ratings`); a photo carries notes.
- **Only admins add or remove places and photos.** Who is an admin comes only from the account service (irmahs-labs/auth), asked with the visitor's own cookie by `server/session.ts`: `GET /api/access/alma-housila` answering 204, reusing Alma Housila's `APP_ACCESS` list as Mini Games and the landing page do. Never decide who is an admin in this repo. Every change also needs this site's own `Origin`, since the cookie is shared by every `*.irmahs.dev` page.
- Photos are shrunk in the admin's browser before they are sent (`src/lib/resize.ts`: a 1600px JPEG and a 480px thumbnail). Redrawing them drops the camera's EXIF data, GPS position included; the server only takes JPEGs whose header it can read, within those sizes (`jpegSize`).
- The schema is the dbmate migrations in `db/migrations/`. Never edit a migration that is already merged: add a new one with `npm run db:new -- <name>`, with a matching `-- migrate:down`.

## Languages

The site reads in English or French. The choice is `src/lib/language.ts`: kept in localStorage and in a `lang` cookie on `irmahs.dev` that every irmahs.dev app reads and writes, so one pick carries across the apps; the header's EN/FR pill (`src/components/language-toggle.tsx`) switches it. Every string a visitor sees has both versions, in a `COPY = { en, fr }` object beside the component that shows it (`useCopy(COPY)`), and dates go through `LOCALES`. Words the server writes come as `{ en, fr }` (`Localized` in `src/lib/api.ts`). Cuisines are stored in English and shown with `cuisineName`.

## Names

The name people see is `APP_NAME` in `src/lib/brand.ts`: **Irma in Paris**. Its address is **paris.irmahs.dev**; the old one, irma-in-paris.irmahs.dev, still answers through the proxy, but places can only be added or edited from the new one (`APP_URL`). The repo, the image, the network alias and the server folder are all `irma-in-paris` (`/srv/irma-in-paris`); the database and its user are `irma_in_paris`; the Garage bucket is `photos`.

## Design

The site is styled in Cute Matcha's app look (the _Apps_ section of Irma's Cute Matcha design system), in Light Matcha and Dark Matcha, the same as pantry-spinner and Mini Games. Colours are the system's role tokens at the top of `src/styles.css` (Light Matcha on `:root`, Dark Matcha on `:root[data-theme="dark"]`), picked by job, never by hex: page `ground`, panels `panel`, boxes inset in a panel `ground` with a 1.5px outline, controls `raised`, anything chosen or on (the menu entry, a stop, a filter, a restaurant, the next train) `selected` with `on-selected` text, legends `strong`. Only the one action to press next (`.btn--primary`) is `pop`, the yellow accent, 48px tall on the hard shadow it sinks into when pressed. Corners are concentric: panels are `--radius-panel` (20px) with 16px of padding on top and 12px elsewhere, and the boxes and fields inside take `--radius-field` (8px). Screen icons are a 24 grid at 2px. `moss`, `gold`, `terracotta`, `danger`, `cream` and `ink` are fixed drawing colours: the UV and air scales, the sky icons, the restaurant pins. Line colours are each line's own, with the ink that reads on them, from PRIM or `src/data/lines.ts`; the map's colours are in `src/lib/map-style.ts`.

Every page opens with the **Header** (`src/components/header.tsx`): the app's icon (`src/components/app-icon.tsx`: `public/favicon.png`, also the favicon, a map with a pin on dark green, the same picture as its icon on irmahs.dev's desktop (`public/icons/irma-in-paris.webp` in irmahs-labs/landing-page), so change both together), the name in Fredoka with "by Irma HS" under it, Paris's date and time, the theme toggle and the account pill. On a phone (600px and under, `usePhone`) it is one line, the short date and time under the name and the controls as small buttons, with the sections as a row of six tabs under it (`Tabs` in `src/app.tsx`; `tab` is a section's short name). First in the header is `HomeLink` (`src/components/home-link.tsx`), the landing page's gecko (`public/gecko.webp`), the way back to irmahs.dev in the same tab. On a phone it takes the place of the app's icon. Content sits in **panels** (`src/components/app-window.tsx`): flat, a 2px outline and a file name on a `strong` legend pill, with an extension that exists (`weather.app`, `next_train.exe`, `velib.map`). Every page closes with the sources line and the **Footer**: "more apps at irmahs.dev", the one thing the Header doesn't say.

The December 2026 craft rules (19 to 28) apply too: every colour token is in OKLCH, with `outline-soft` for an edge inside an outlined parent (the place photos) and `overlay` plus a lit top edge (`edge-highlight`) for anything that floats (the photo viewer); gradients mix `in oklch`; full-height screens use `dvh`; an icon that changes, like the theme toggle's sun and moon, swaps inside `.icon-swap`.

## Deploy

Merging to `main` runs `.github/workflows/deploy.yml`, which SSHes to the server as `deploy`, resets `/srv/irma-in-paris` to `main`, writes `.env` from the secrets, and with `compose.prod.yaml` starts Postgres and Garage, runs `scripts/garage-init.sh` (layout, bucket and key, each only once) and `scripts/map-fetch.sh` (the map, once a month), builds the app, runs pending migrations and swaps the app's container. The shared Caddy in irmahs-labs/proxy routes `paris.irmahs.dev` to it. `compose.yaml` is for local development only. The secrets are listed in README.md.

## Footer and privacy

Every page's footer links the legal pages (legal notice, privacy, terms of use, cookies), which live on irmahs.dev (`src/components/site-links.tsx`). The privacy policy there (`src/lib/legal.ts`) describes what the apps collect by kind, not app by app, with every cookie and outside service named: a change that brings a new kind of personal data, a new cookie, or a new outside service updates it in the same change (a PR in irmahs-labs/landing-page); a new game or setting that keeps the same kinds of data does not. Nothing may need a consent banner: no analytics, ads or tracking cookies.
