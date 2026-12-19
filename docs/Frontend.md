# ExoLens Frontend — Backend Integration Guide

This document explains how the React frontend in `expolens/Frontend` is structured, what currently uses simulated data, and the exact API contracts the backend should provide to replace the mocks.

---

## 1. Tech Stack & Local Setup

- **Framework:** React 19 (JavaScript, no TypeScript)
- **Bundler:** Webpack 5 + Babel (not Vite)
- **Routing:** Built-in History API router in `src/App.jsx` (`historyApiFallback: true` is already enabled in `webpack.config.js`)
- **Charts / Icons:** Custom inline SVGs (no external chart or icon packages)
- **Current Data Mode:** 100% frontend-only simulated data + `localStorage` session

### Run Locally
```bash
cd expolens/Frontend
npm install
npm start       # Dev server at http://localhost:3000 with HMR
npm run build   # Production static output in dist/
```

### Connecting to a Local Backend (Proxy Setup)
To avoid CORS issues during local development, add a `proxy` entry inside `devServer` in `Frontend/webpack.config.js` (example assuming your backend runs on port `8000`):

```js
devServer: {
  static: {
    directory: path.resolve(__dirname, 'public'),
  },
  port: 3000,
  hot: true,
  open: true,
  historyApiFallback: true,
  proxy: [
    {
      context: ['/api'],
      target: 'http://localhost:8000',
      changeOrigin: true,
    },
  ],
},
```

In production, configure the server/reverse proxy to serve `dist/index.html` for all non-API routes (`/`, `/login`, `/signup`, `/dashboard`) so page refreshes work.

---

## 2. Folder Structure (What Matters to Backend)

```text
expolens/Frontend/
├── public/
│   └── index.html                  # HTML shell (<div id="root"></div>)
├── webpack.config.js               # Dev server port (3000), build rules, add API proxy here
├── package.json                    # Dependencies and start/build scripts
└── src/
    ├── index.js                    # React entry point
    ├── index.css                   # Global theme tokens & shared styles
    ├── App.jsx                     # Client-side routes + session state (localStorage stub)
    ├── data/
    │   └── targets.js              # Mock catalog, light curve & periodogram generators ← REPLACE WITH API
    ├── components/
    │   ├── AuthLayout.jsx          # Shared layout for Login / Signup
    │   ├── BrandMark.jsx           # Logo mark
    │   ├── Icons.jsx               # Inline SVG icons
    │   ├── LightCurveChart.jsx     # Phase-folded flux SVG plot
    │   └── PeriodogramChart.jsx    # BLS power spectrum SVG plot
    └── pages/
        ├── IndexPage.jsx           # Landing page (/)
        ├── LoginPage.jsx           # Sign in (/login) ← WIRE AUTH API
        ├── SignupPage.jsx          # Registration (/signup) ← WIRE AUTH API
        └── DashboardPage.jsx       # Workspace (/dashboard) ← WIRE DATA / ML APIs
```

---

## 3. Routes & Dashboard Views

| Route | Component | Notes |
| --- | --- | --- |
| `/` (also `/index`, `/home`) | `IndexPage.jsx` | Public landing page with `Kepler-10` preview and target quick-links |
| `/login` | `LoginPage.jsx` | Currently validates locally & saves demo user to `localStorage` |
| `/signup` | `SignupPage.jsx` | Currently validates locally & saves demo user to `localStorage` |
| `/dashboard` | `DashboardPage.jsx` | Main workspace (currently accessible without auth for easy demo preview) |

Inside `/dashboard`, the sidebar switches between 6 tabs (state-controlled in `DashboardPage.jsx`):
1. `overview` — Target search, Mission/Quarter selector, `Run analysis`, phase-folded light curve with live `TRIAL PERIOD` stepper, classification score bar, and derived parameters.
2. `diagnostics` — SNR/period/depth/duration summary cards + BLS power spectrum (`PeriodogramChart`).
3. `vetting` — 6 automated astrophysical false-positive checks (`PASS`, `REVIEW`, `WARN`, `FAIL`).
4. `stellar` — Host star telemetry and habitable zone indicator strip.
5. `catalog` — Searchable/filterable target table; clicking a row loads that target into `overview`.
6. `copilot` — Chat UI currently backed by `buildCopilotReply()` (local rule-based stub).

---

## 4. Suggested API Endpoints

All paths below are suggested conventions (no API client exists in the frontend yet).

### Authentication
| Action | Method & Path | Frontend File | Request Body | Expected Response |
| --- | --- | --- | --- | --- |
| Sign up | `POST /api/auth/signup` | `SignupPage.jsx` | `{ name, email, role, password }` | `{ user: { name, email, role }, token? }` |
| Log in | `POST /api/auth/login` | `LoginPage.jsx` | `{ email, password, remember }` | `{ user: { name, email, role }, token? }` |
| Log out | `POST /api/auth/logout` | `DashboardPage.jsx` | — | `200 OK` |
| Restore session | `GET /api/auth/me` | `App.jsx` | Auth cookie / bearer header | `{ user: { name, email, role } }` |

> Current stub: `App.jsx` reads/writes `{ name, email, role }` under `localStorage` key `exolens_demo_user`.  
> Allowed `role` values in `SignupPage.jsx`: `"Researcher"`, `"Student"`, `"Citizen scientist"`, `"Educator"`.  
> `LoginPage.jsx` also has a client-side `"Forgot password?"` notice and `"Continue with demo account"` button that should be adjusted or removed once real auth is live.

### Targets, Analysis & Catalog
| Action | Method & Path | Replaces | Notes |
| --- | --- | --- | --- |
| List / filter catalog | `GET /api/targets?q=&status=&mission=` | `TARGETS` in `targets.js` | Used by search autocomplete and `Candidate catalog` tab |
| Get full target record | `GET /api/targets/:id` | `TARGETS.find(...)` | Loads Overview, Vetting, Stellar Context |
| Run transit analysis | `POST /api/analysis/run` | `handleRunAnalysis()` | Accepts `{ query, mission, quarter }`; returns target + curve + periodogram |
| Re-fold light curve | `GET /api/targets/:id/light-curve?period=&mission=&quarter=` | `generateLightCurve()` | Called when user adjusts the `TRIAL PERIOD` stepper/input |
| BLS periodogram | `GET /api/targets/:id/periodogram?mission=&quarter=` | `generatePeriodogram()` | Used in `Signal diagnostics` tab |
| Copilot Q&A | `POST /api/copilot` | `buildCopilotReply()` | Accepts `{ targetId, message }`; returns `{ reply }` |
| Export dossier *(optional)* | `GET /api/targets/:id/dossier` | `handleExportDossier()` | Currently generated client-side as a `.json` download |

---

## 5. Exact JSON Contracts Used by the UI

Returning these field names lets the frontend swap out `src/data/targets.js` with minimal changes.

### A. Target Object (`GET /api/targets/:id`)

```json
{
  "id": "kepler-10",
  "name": "Kepler-10",
  "catalogId": "KIC 11904151",
  "mission": "Kepler",
  "quarter": "Quarter 3",
  "quarterShort": "Q3",
  "status": "review",
  "statusLabel": "NEEDS REVIEW",
  "classification": "Planet candidate",
  "confidence": 97,
  "ebProb": 1.4,
  "otherProb": 1.6,
  "period": 0.83749,
  "periodErr": 0.00002,
  "depthPpm": 152,
  "depthErr": 11,
  "durationHours": 1.81,
  "durationErr": 0.08,
  "radiusEarth": 1.43,
  "radiusErr": 0.08,
  "eqTempK": 2165,
  "eqTempErr": 90,
  "snr": 18.4,
  "coords": "RA 19h 02m 43.1s · DEC +50° 14′ 28.7″",
  "summary": "Ultra-short-period rocky candidate orbiting a G-type main-sequence star.",
  "stellar": {
    "spectralType": "G-type",
    "teffK": 5708,
    "radiusSolar": 1.06,
    "massSolar": 0.91,
    "logG": 4.34,
    "metallicity": -0.15,
    "distanceLy": 608,
    "magnitude": 10.96,
    "hzInnerAu": 0.88,
    "hzOuterAu": 1.56,
    "semiMajorAu": 0.017
  },
  "vetting": [
    {
      "name": "Secondary eclipse test",
      "detail": "No significant occultation detected at φ = 0.50 (σ = 0.6).",
      "status": "pass",
      "label": "PASS"
    }
  ]
}
```

#### Allowed Enum Values
- `mission`: `"Kepler"` | `"TESS"` | `"K2"`
  - `Kepler` uses `Quarter *` (`Q3`, `Q6`, ...)
  - `TESS` uses `Sector *` (`S14`, `S26`, ...)
  - `K2` uses `Campaign *` (`C5`, `C10`, ...)
- Target `status`: `"confirmed"` | `"review"` | `"warn"` (controls badge colors and catalog filters)
- Vetting item `status`: `"pass"` | `"review"` | `"warn"` | `"fail"`

> Note on classification bar: `confidence` is shown as a percentage (`0–100`). For `"warn"` targets (e.g., likely eclipsing binary), the green segment width is computed as `100 - ebProb - otherProb`.

### B. Phase-Folded Light Curve (`GET /api/targets/:id/light-curve`)

```json
{
  "cadences": [
    { "phase": -0.4921, "flux": 4.2 },
    { "phase": 0.0014, "flux": -154.8 }
  ],
  "bins": [
    { "phase": -0.48, "flux": 1.3, "inTransit": false },
    { "phase": 0.0, "flux": -151.6, "inTransit": true }
  ]
}
```

- `phase`: Normalized orbital phase centered on the transit, range **`-0.5` to `+0.5`**.
- `flux`: Relative flux in **`ppm`** (negative values = transit dip).
- Current chart (`LightCurveChart.jsx`) uses a fixed Y-axis from **`-240` to `+80` ppm** and highlights the transit window around `φ = ±0.068`. If real targets have much deeper transits (e.g., hot Jupiters at thousands of ppm), the frontend team will make the Y-axis dynamic.

### C. BLS Periodogram (`GET /api/targets/:id/periodogram`)

```json
[
  { "period": 0.4215, "power": 0.092, "isPeak": false },
  { "period": 0.83749, "power": 0.985, "isPeak": true }
]
```

- `period`: Trial period in **days** (sorted ascending).
- `power`: Normalized BLS power in **`0.0` to `1.0`**.
- `isPeak`: Boolean flag marking the dominant detected period.

### D. Dossier Export Format (Already Implemented Client-Side)

`DashboardPage.jsx` currently exports `<target-id>-dossier.json` directly in the browser with:
```json
{
  "generatedAt": "ISO-8601 timestamp",
  "source": "ExoLens Frontend Demo (Simulated Data)",
  "target": "Kepler-10",
  "catalogId": "KIC 11904151",
  "mission": "Kepler",
  "quarter": "Quarter 3",
  "classification": {
    "label": "Planet candidate",
    "confidencePercent": 97,
    "ebProbabilityPercent": 1.4,
    "otherProbabilityPercent": 1.6
  },
  "parameters": {
    "orbitalPeriodDays": 0.83749,
    "trialPeriodDays": 0.83749,
    "transitDepthPpm": 152,
    "transitDurationHours": 1.81,
    "estimatedRadiusEarth": 1.43,
    "equilibriumTempK": 2165
  },
  "vettingChecks": [],
  "stellarContext": {}
}
```

---

## 6. Units & Important Integration Notes

- **Units expected by the UI:** period (`days`), depth (`ppm`), duration (`hours`), planet radius (`R⊕`), temperature (`K`), stellar radius/mass (`R☉`/`M☉`), distances (`ly`), orbital bounds (`AU`).
- **Default target:** `App.jsx` initializes `selectedTargetId` to `'kepler-10'`. When the catalog comes from an API, keep the IDs URL-safe slugs or update the default accordingly.
- **No error boundaries / API loading states yet:** Only `handleRunAnalysis` has a simulated loading spinner (`500 ms` timeout). Real API wiring will need loading/error states for initial target fetches, period re-folds, auth requests, and copilot calls.
- **Auth protection:** `/dashboard` is currently open without forcing login so reviewers can preview the UI immediately. Confirm with the team whether `/dashboard` should redirect unauthenticated users to `/login`.
- **Simulated Data badges:** Update or hide the `"SIMULATED DATA"` / `"DEMO MODEL"` pills in `DashboardPage.jsx`, `IndexPage.jsx`, and `AuthLayout.jsx` once live model predictions are connected.
- **Error format recommendation:** Return `{ "error": "Human-readable message" }` with proper HTTP status codes (`400`, `401`, `404`, `500`) so forms (`LoginPage`, `SignupPage`) can display messages directly in the existing `.auth-alert` box.
