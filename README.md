# StrengthGrid

ITEC 4020 Fall 2026 · Group G01 · Akshay Khera, Diego Gomez Ruiz, Nainanjot Singh Randhawa

A social and competitive strength-training app. Lifters log workouts, see personal records and a Strength Score, compete on
leaderboards and in challenges, and ask an AI coach about their own training.

**Stack:** HTML/CSS/JavaScript · Node.js 22 + Express 5 · PostgreSQL (PGlite, embedded) · OpenAI API (`gpt-6-luna`) ·
AWS EC2 · Jest + Postman · GitHub

## Run it locally

```bash
npm install
cp .env.example .env        # AI_PROVIDER=mock works with no key; set openai + OPENAI_API_KEY for the real AI
npm run dev                 # first start loads 60 sample lifters (~10 s) → http://localhost:3000
npm test                    # Jest: 16 tests against an in-memory database, no API key needed
```

## Connect to EC2 instance

push your local commits to Github first (server pulls from Github)

```bash
ssh -i ~/.ssh/strengthgrid-key.pem ec2-user@18.221.126.43 #ssh in

Pull, install and restart (on the server):
cd ~/strengthgrid && git pull && npm ci --omit=dev && sudo systemctl restart strengthgrid

```

Sample accounts: any lifter's username (shown on their profile) with the password in `SEED_PASSWORD` (default
`lift-demo-2026`). Create your own account for demos so the test lifters' data stays unchanged. To start over, stop the server
and delete `pgdata/`.

## Features

- **Accounts:** register and log in; passwords hashed with scrypt; sessions in an HttpOnly cookie; login rate-limited
- **Workouts:** log, edit, delete (owner only); new personal records detected on save
- **Strength Score:** average of (best e1RM ÷ bodyweight ÷ standard) across your lifts × 100; 100 = intermediate
- **Exercises:** back squat, bench press, deadlift, overhead press, weighted pull-up, weighted dip
  (pull-ups and dips count bodyweight + added weight)
- **Leaderboards:** Strength Score or any lift; public profiles
- **Challenges:** one lift + a date range; join, leave, standings from lifts logged inside the dates
- **AI coach:** answers questions grounded in your own records (progress and plateaus, forecasts, weakest lift, bests, advice)
- **Evaluation page:** accuracy, hallucination rate, latency and cost from the labelled test set

## How the AI feature works

1. `POST /api/ai/ask { question }` (logged in).
2. The server reads the lifter's records from PostgreSQL: personal bests, the last 8 weeks of best e1RM per lift, the 6-week
   trend, and each lift against the intermediate standard (`services/ai.service.js → buildData`).
3. It sends that DATA and the question to the model, asking for JSON only, with rules: use only DATA, never invent numbers.
4. It checks the reply: the answer text plus structured fields (topic, exercise, kg, status, weakest) that the evaluation
   scores, and flags any kg value in the answer that isn't in DATA.

The model sees nothing that isn't in the database, so this is a connected feature, not a generic chatbot.

## Dataset

`data/fixtures.json`: 60 synthetic lifters, 1,920 workouts, 11,520 sets over 16 weeks (Aug 10 – Nov 29, 2026), 3 challenges.
Made by `data/generate-fixtures.js` (fixed seed). No real people's data. Each lift progresses at its own rate and about half
get a 5–9 week plateau; the generator records which weeks, which gives objective labels for the AI test set.

## Project structure

```
server.js                    Express app, error handler
routes/                      HTTP only: auth, workouts, challenges, ai, eval, public (exercises, profiles, leaderboard)
services/                    rules and validation: auth, users, workouts, leaderboard, challenges, ai, eval
repositories/                ALL SQL ($1 parameters): users, exercises, workouts, challenges, evals
db/client.js, schema.sql     connection, tables, constraints, the e1rm() SQL function
db/seed.js                   loads data/fixtures.json into an empty database
lib/                         strength maths, passwords, sessions, rate limit, LLM client, hallucination check, mock rules
data/                        the dataset and its generator
eval/                        test set, dev set, runner, scoring, judging (see eval/README.md)
public/                      the browser app
tests/api.test.js            Jest + supertest
postman/                     Postman collection (31 requests, normal and invalid inputs)
deploy/strengthgrid.service  systemd unit for EC2
```

## REST API

| Method | Route | Auth | Success | Errors |
|---|---|---|---|---|
| POST | `/api/auth/register` `{username, displayName, password, bodyweightKg}` | – | 201 + cookie | 400, 409, 429 |
| POST | `/api/auth/login` `{username, password}` | – | 200 + cookie | 401, 429 |
| POST | `/api/auth/logout` | – | 204 | |
| GET / PATCH | `/api/auth/me` (PATCH `{bodyweightKg}`) | ✓ | 200 | 400, 401 |
| GET | `/api/workouts` | ✓ | 200 | 401 |
| POST | `/api/workouts` `{date, notes?, sets:[{exerciseId, weightKg, reps}]}` | ✓ | 201 + new PRs | 400, 401 |
| PUT / DELETE | `/api/workouts/:id` | ✓ owner | 200 / 204 | 400, 401, 403, 404 |
| GET | `/api/exercises`, `/api/users/:id`, `/api/leaderboard?exercise=&limit=` | – | 200 | 400, 404 |
| GET | `/api/challenges`, `/api/challenges/:id` | – | 200 | 404 |
| POST | `/api/challenges` `{title, exerciseId, startsOn, endsOn}` | ✓ | 201 | 400, 401 |
| POST / DELETE | `/api/challenges/:id/join` | ✓ | 201 / 204 | 401, 404, 409 |
| POST | `/api/ai/ask` `{question}` | ✓ | 200 | 400, 401, 422, 429, 502, 503, 504 |
| GET | `/api/eval/runs`, `/api/eval/runs/:id` | – | 200 | 404 |
| POST | `/api/eval/runs`, PATCH `/api/eval/runs/:id/metrics` | eval token | 201 / 204 | 400, 401 |

## Testing

- `npm test`: Jest + supertest, 16 tests (maths, accounts, workouts incl. 403/404, leaderboard, challenges, AI, eval)
- Postman: import `postman/StrengthGrid.postman_collection.json`, set `baseUrl`, Run collection (31 requests, 41 checks)

## Secrets

`OPENAI_API_KEY`, `EVAL_TOKEN` and `SEED_PASSWORD` live only in `.env` (git-ignored) and on EC2. Never commit them.

## Changes from the original idea

- Front end in plain HTML/CSS/JS instead of React (the Week 1 form allowed either).
- PostgreSQL runs embedded (PGlite) on the EC2 instance; Amazon RDS would need only a change in `db/client.js`.
- Calisthenics: weighted pull-ups and dips are included; push-ups (reps only) are not.
- The AI feature is used for question answering, and plateau detection, progress prediction and training recommendations.
