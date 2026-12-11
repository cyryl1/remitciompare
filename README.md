# RemitCompare 💱

RemitCompare is a full-stack platform that helps users find the best exchange rates and lowest fees for international money transfers. It compares quotes from remittance providers, allowing users to compare quotes, set up price alerts, and save their favorite currency corridors. 

The platform also includes a comprehensive Admin Dashboard for managing providers, tracking affiliate conversions, and monitoring system health.

## 🚀 Key Features

### For Users
- **Comparisons:** Compare exchange rates, fees, and delivery times across multiple providers (e.g., Wise, Sendwave, LemFi, WorldRemit).
- **Price Alerts:** Set a target recipient amount for a currency pair. A background worker checks live quotes every 15 minutes and emails the user when the target is reached.
- **Saved Routes:** Quickly save frequent transfer routes (e.g., GBP to NGN) for easy access.
- **Authentication:** Secure signup and login powered by Firebase Authentication.

### For Administrators
- **Dashboard Analytics:** Live database aggregations of active users, popular currency corridors, and quote volumes.
- **Provider & Route Management:** Enable or disable supported providers and specific currency routes on the fly.
- **Referral Tracking:** Configure affiliate/referral links for providers with UTM parameters. The backend intercepts user clicks, tracks conversions, and safely redirects to the affiliate destination.
- **Activity & Health Monitoring:** View comprehensive logs of user actions, API timeout errors, and backend quote fetch failures.

## 🛠 Tech Stack

### Frontend
- **Framework:** React 18 with Vite
- **Styling:** Tailwind CSS (with custom utility classes and design tokens)
- **State Management:** Zustand
- **Routing:** React Router v6
- **Icons:** Lucide React

### Backend
- **Framework:** NestJS (Node.js)
- **Database ORM:** Prisma
- **Database Engine:** PostgreSQL
- **Authentication:** Firebase Admin SDK & JWTs
- **Background Tasks:** NestJS Schedule (Cron Jobs) for Alert Processing
- **Integrations:** Adapter pattern (one adapter per provider, identified by its slug) using Axios to fetch quotes.

### Provider data status
Only the **Wise** adapter fetches live quotes today. The other adapters (LemFi, Remitly, WorldRemit, Western Union, Revolut, Sendwave, Ria) return **sample figures**: the API marks them `dataType: "SAMPLE"`, the UI labels them "Sample rate", and they never trigger rate alerts.

## 📁 Project Structure

This repository is structured as a monorepo containing two main directories:

- `/frontend` - The React web application.
- `/backend` - The NestJS API server and background workers.

## 🏃‍♂️ Getting Started

### Prerequisites
- Node.js 20 or later
- Docker (for the local Postgres and Redis)
- A Firebase project (for Google sign-in)

### 1. Start Postgres and Redis

```bash
docker compose up -d   # Postgres on localhost:5433, Redis on localhost:6380
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env          # then fill in the values (see below)

npx prisma generate
npx prisma migrate deploy     # create the tables
npx prisma db seed            # add the providers; comparisons are empty without this

npm run start:dev             # http://localhost:3000
```

- Health check: `GET http://localhost:3000/api/health`
- API docs (Swagger): http://localhost:3000/api/docs

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev                   # http://localhost:5173
```

## 🔒 Environment Variables

See [`backend/.env.example`](backend/.env.example) and [`frontend/.env.example`](frontend/.env.example) for the full list. The ones that matter most:

| Variable | Where | Notes |
|---|---|---|
| `DATABASE_URL`, `REDIS_URL` | backend | Defaults in the example match `docker-compose.yml` |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | backend | Long random values; different from each other |
| `FRONTEND_URL` | backend | Allowed CORS origins, comma-separated, no trailing slash. **Required in production** (the production frontend URL is no longer hardcoded) |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | backend | Or put `firebase-service-account.json` in `backend/` (gitignored) |
| `SMTP_*`, `EMAIL_FROM` | backend | Needed for alert, digest, and password-reset emails |
| `WISE_API_KEY` | backend | Live Wise quotes |
| `VITE_API_URL` | frontend | Backend URL including `/api` |
| `VITE_FIREBASE_*` | frontend | Firebase web app config |

In production the frontend and API run on different sites, so auth cookies are sent as `SameSite=None; Secure`. Serve both over HTTPS and set `NODE_ENV=production`.

## 🧪 Testing and CI

```bash
cd backend && npx jest          # unit tests
cd frontend && npm run build    # type-check and build
```

GitHub Actions (`.github/workflows/ci.yml`) runs the backend type-check, unit tests and build, and the frontend lint and build, on every pull request and push to `main`.

`backend/dist/` is build output and is not committed; the Dockerfile builds it.

## 📜 License
All rights reserved.
