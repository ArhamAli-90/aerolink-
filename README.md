# AEROLINK · Every Flight, One Place

Interactive aviation and flight operations portal built around a 118-frame scroll-animated commercial aircraft sequence (`frames/ezgif-frame-001.jpg` – `ezgif-frame-118.jpg`), theme-reactive light/dark UI, custom jet cursor, fleet showcase, and full passenger & operations workflows.

## Project Structure

- `index.html` — Public website, login/signup and the passenger app
- `admin.html`, `security.html` — Staff consoles, opened from the same login
- `public-site.js`, `public-site.css` — Public website
- `booking-core.js` — Fares, flights, seats and trip rules (`node --test tests/booking-core.test.js`)
- `docs/` — Requirements, architecture and QA report
- `styles.css` — Light and luxury-carbon dark theme styles, animations, custom cursor styling, and custom dropdown UI
- `script.js` — Scroll-synchronized 118-frame `<canvas>` flight engine, atmospheric particle effects, and theme management
- `auth-portal.js` — Login, signup and staff screens; the server checks every permission
- `aerolink-app.js`, `app-screens.css` — Signed-in screens: trip plan, booking, seat, bag, gate, boarding pass and flight
- `images/airlines/` — Real commercial aircraft imagery
- `frames/` — 118 sequential JPEG frames (`1920x1080`)
- `vercel.json` — Edge CDN cache headers (`immutable` caching for `/frames/*`) and clean static routing for Vercel
- `api.js`, `boot.js` — Calls to the server, and the first paint
- `world-clock.js`, `world-clock.css` — World time dial
- `backend/` — Java server and SQL database (H2 file, or PostgreSQL online)
- `start-server.bat` — Builds and starts everything
- `Dockerfile`, `vercel.json`, `fly.toml` — Deploy files for Vercel and Fly.io

## Android app

Open the `AeroLinkAndroid` folder in Android Studio and follow `AeroLinkAndroid/README-ANDROID-STUDIO.md`.
The app's look is in `app-mobile.css`. Preview it in a browser with `http://localhost:8080/?app=1`.

## Deploy on Vercel

Vercel hosts only the website files. Login and booking need the Java server, which Vercel cannot run.

1. Import this repository (`ArhamAli-90/aerolink-`) in the [Vercel Dashboard](https://vercel.com/new).
2. Keep **Framework Preset** as **Other** and **Root Directory** as `./` (no build command required — static assets are served directly from root).
3. Click **Deploy**.

Or deploy via Vercel CLI:

```bash
npx vercel --prod
```

## Run Locally (Java)

Double-click `start-server.bat`. It needs Java 21 (free from https://adoptium.net), builds the backend and
opens the site at `http://localhost:8080`. The database is created in `backend/data/` on the first start.

The first local start creates an administrator (`Config.java`) and demo data (`Seed.java`).

## Run on a public server

The Java server delivers both the website and the API. Set these environment variables:

| Variable | Meaning |
| --- | --- |
| `AEROLINK_ORIGIN` | The site's address, for example `https://aerolink.example`. Turns on public mode |
| `AEROLINK_ADMIN_PASSWORD` | Password for the first administrator, 12+ characters. Required in public mode |
| `AEROLINK_TRUST_PROXY` | `true` when an HTTPS proxy sits in front of the server |
| `AEROLINK_CLIENT_IP_HEADER` | Header in which the host sends the visitor's address. `Fly-Client-IP` on Fly.io |
| `AEROLINK_DB` | Database file. Must be on a disk that survives restarts |
| `AEROLINK_DATABASE_URL` | PostgreSQL address, `postgresql://user:password@host/database`. Used instead of `AEROLINK_DB` |
| `PORT` | Port, 8080 by default |

## Deploy on Vercel and Neon (free, no card)

Vercel builds the `Dockerfile` and runs the Java server. Neon keeps the data, because files on Vercel are lost at
every restart. The server stops after 5 minutes without visitors, so the next visit takes a few seconds longer.

1. On https://neon.com create a project in **AWS Europe (Frankfurt)** and copy its connection string.
2. On https://vercel.com choose **Add New > Project**, pick this repository and the framework preset **Container**.
3. Add these environment variables for Production, then deploy. Never put the first two in this repository.
   - `AEROLINK_DATABASE_URL`: the connection string
   - `AEROLINK_ADMIN_PASSWORD`: 12+ characters, an uppercase letter and a number
   - `PORT`: `8080`

The tables and the first administrator are created on the first start.

## Deploy on Fly.io

`Dockerfile` and `fly.toml` are ready. The free plan needs a card and covers $5 of usage a month. Above $5 the
whole month is billed, so check the Billing page now and then.

1. Install `flyctl` (https://fly.io/docs/flyctl/install) and run `fly auth login`.
2. In `fly.toml`, put your own name in `app` and in `AEROLINK_ORIGIN`. The name must be free on Fly.io.
3. Create the app: `fly apps create your-app-name`
4. Choose the administrator password (12+ characters, an uppercase letter and a number):
   `fly secrets set AEROLINK_ADMIN_PASSWORD="..."`
5. Deploy one server: `fly deploy --ha=false`. Never run two: each would have its own database.

The first administrator is created on the first start. Fly.io keeps daily copies of the disk for 5 days.

## Tests

```bash
node --test tests/booking-core.test.js
node --test backend/test/rules-parity.test.js
node --test backend/test/api.test.js
```
