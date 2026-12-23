# AEROLINK · Every Flight, One Place

Interactive aviation and flight operations portal built around a 118-frame scroll-animated commercial aircraft sequence (`frames/ezgif-frame-001.jpg` – `ezgif-frame-118.jpg`), theme-reactive light/dark UI, custom jet cursor, fleet showcase, and full passenger & operations workflows.

## Project Structure

- `index.html` — Application shell, auth portal, booking flows, live tracking, baggage timeline, boarding pass, and operations consoles
- `styles.css` — Light and luxury-carbon dark theme styles, animations, custom cursor styling, and custom dropdown UI
- `script.js` — Scroll-synchronized 118-frame `<canvas>` flight engine, atmospheric particle effects, and theme management
- `auth-portal.js` — Client-side demo account authentication, sign-up/profile workflows, and role-based dashboard routing
- `aerolink-app.js` — Interactive trip cards, flight search/booking, seat selector, live flight progress, baggage scan simulation, and airport navigation
- `images/airlines/` — Real commercial aircraft imagery
- `frames/` — 118 sequential JPEG frames (`1920x1080`)
- `vercel.json` — Edge CDN cache headers (`immutable` caching for `/frames/*`) and clean static routing for Vercel
- `Main.java` — Zero-dependency Java 8+ local HTTP server for running locally

## Deploy on Vercel

1. Import this repository (`ArhamAli-90/aerolink-`) in the [Vercel Dashboard](https://vercel.com/new).
2. Keep **Framework Preset** as **Other** and **Root Directory** as `./` (no build command required — static assets are served directly from root).
3. Click **Deploy**.

Or deploy via Vercel CLI:

```bash
npx vercel --prod
```

## Run Locally (Java)

```bash
javac Main.java
java Main
```

Then open `http://localhost:8080`.
