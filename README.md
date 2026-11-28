# StrengthGrid — walking skeleton

ITEC 4020 Fall 2026 · Group G01 · Akshay Khera, Diego Gomez Ruiz, Nainanjot Singh Randhawa


## Run locally (Node 22+)

```bash
npm install
cp .env.example .env
npm run dev
```

## Structure

```
server.js                     Express app, 404 and error handler
routes/lifts.routes.js        HTTP only
services/lifts.service.js     validation, no HTTP or SQL
repositories/lifts.repo.js    all SQL ($1 parameters)
db/client.js, db/schema.sql   database connection and table
public/                       browser app (fetch)
deploy/strengthgrid.service   systemd unit for EC2
```

## API

| Method | Route | Success | Errors |
|---|---|---|---|
| GET | `/api/health` | 200 | |
| GET | `/api/lifts` | 200, newest first | |
| POST | `/api/lifts` `{ lifterName, exercise, weightKg, reps, date? }` | 201 | 400 invalid input or JSON |

Any other `/api` route returns 404.
