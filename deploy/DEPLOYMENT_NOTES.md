# StrengthGrid deployment notes

No secrets live in this file. The SSH key and AWS access keys stay on Diego's computer only.

## Live app

**http://18.221.126.43:3000**

This is plain HTTP on port 3000. The IP address **changes if the instance is stopped and started again** (we use no Elastic IP). A reboot keeps the same IP.

## What runs where

| Item | Value |
|---|---|
| AWS account | StrengthGrid project, Free plan ($120 credits, ends May 28 2027) |
| Region | `us-east-2` (Ohio). The project only allows EC2 here, so we could not use `ca-central-1` |
| Instance | `i-023e52b459a4a766b`, `t3.micro` (free-tier eligible), 8 GiB gp3 disk |
| AMI | `al2023-ami-2023.12.20261127.0-kernel-6.12-x86_64` (`ami-0c73c62eb5457f044`), Amazon Linux 2023 |
| Security group | `strengthgrid-sg` (`sg-0dc93dd5496c9b101`) |
| Key pair | `strengthgrid-key` (private key at `~/.ssh/strengthgrid-key.pem` on Diego's PC) |
| Runtime | Node.js 22 (`/usr/bin/node`), app in `/home/ec2-user/strengthgrid` |
| Database | PGlite (embedded Postgres); data files sit on the instance disk at the path set by `PGLITE_DIR` in `.env` (`./pgdata`) |
| Deployed version | `7a2b8f6` (Week 3, commit 16), deployed 2026-11-30 |
| AI coach | `AI_PROVIDER=mock` (keyword rules, no model). See "Switching the AI coach to OpenAI" below |
| Tags | Every resource is tagged `Project=strengthgrid` |

## How it fits together

1. **Key pair.** AWS keeps the public half and puts it on the server. We keep the private `.pem` file. SSH logins are only possible with that file, and there are no passwords.
2. **Security group** (the server's firewall):
   - port **22 (SSH)** is open only to Diego's home IP (`99.247.241.152/32`)
   - port **3000 (the app)** is open to everyone (`0.0.0.0/0`)
   - Everything else is blocked. If SSH stops working from a new network, add that network's IP to the port 22 rule (EC2 → Security groups → `strengthgrid-sg` → Edit inbound rules).
3. **systemd** (`deploy/strengthgrid.service`) runs `node server.js` as `ec2-user`. It starts the app at boot and restarts it if it crashes (`Restart=always`).
4. **`.env`** is copied from `.env.example` on the server (`chmod 600`, git-ignored). Secrets such as API keys go here, never in Git. Since Week 3 it holds:

   | Variable | Value on the server | What it does |
   |---|---|---|
   | `PORT` | `3000` | Port the app listens on |
   | `PGLITE_DIR` | `./pgdata` | Where the database files live |
   | `SEED` | `true` | Loads `data/fixtures.json` (60 sample lifters) **only when the users table is empty** |
   | `SEED_PASSWORD` | `lift-demo-2026` | Password for every sample account (e.g. log in as `diego_d26` to demo) |
   | `AI_PROVIDER` | `mock` | `mock` = free keyword rules; `openai` = the real coach |
   | `OPENAI_API_KEY` | empty | Needed only when `AI_PROVIDER=openai` |
   | `OPENAI_MODEL` | `gpt-6-luna` | Model used when `AI_PROVIDER=openai` |
   | `AI_TIMEOUT_MS` | `30000` | How long to wait for the model |
   | `EVAL_TOKEN` | random 64-character hex string | The eval scripts send it to save results and ask as sample lifters. It also skips rate limiting |

   `.env` must have Unix (LF) line endings. systemd keeps a Windows `\r` as part of the value, which would break paths and tokens. If you edit it from Windows, run `sed -i 's/\r$//' .env` on the server afterwards.

## Common commands

SSH in:

```bash
ssh -i ~/.ssh/strengthgrid-key.pem ec2-user@18.221.126.43
```

Deploy the latest `master` from GitHub (run on the server):

```bash
cd ~/strengthgrid && git pull && npm ci --omit=dev && sudo systemctl restart strengthgrid
```

Check status and logs:

```bash
sudo systemctl status strengthgrid --no-pager
journalctl -u strengthgrid -n 50 --no-pager
```

See the `EVAL_TOKEN` (to put in your local `.env` when running the eval scripts against the live site):

```bash
grep '^EVAL_TOKEN=' ~/strengthgrid/.env
```

## Switching the AI coach to OpenAI

On the server, edit `~/strengthgrid/.env` (`nano .env`): set `AI_PROVIDER=openai` and paste the group's key into
`OPENAI_API_KEY=`. Then `sudo systemctl restart strengthgrid`. `GET /api/health` shows which AI is active
(`"ai":"mock (rules, no model)"` or the model name).

## Week 3 deploy (2026-11-30)

What changed on the server:

- `git pull` to `7a2b8f6` and `npm ci --omit=dev`. The systemd unit did not change.
- New `.env` variables added (table above). The `EVAL_TOKEN` was generated on the server with `openssl rand -hex 32` and has never left it.
- Database migration happens automatically: `db/schema.sql` runs at startup, drops the Week 2 `lifts` table and creates `users`, `sessions`, `exercises`, `workouts`, `workout_sets`, `challenges`, `challenge_entries`, `eval_runs` and `eval_cases`. The first start loaded the 60 sample lifters (about 8 s).
- Backups taken before the deploy, in `/home/ec2-user/`: `pgdata-week2-backup-2026-11-30/` (the Week 2 database) and `env-week2-backup` (the old `.env`). They can be deleted once Week 3 is graded.

Verified from outside on 2026-11-30 (`http://18.221.126.43:3000`):

- `GET /` and `GET /eval.js` → **200** (browser app and Evaluation page load)
- `GET /api/health` → `{"ok":true,"ai":"mock (rules, no model)"}`
- `GET /api/leaderboard?exercise=squat` → **200** with 20 ranked lifters; `exercise=curls` → **400**
- `GET /api/workouts` without logging in → **401**
- `POST /api/auth/login` as `diego_d26`: wrong password → **401**, `lift-demo-2026` → **200**; `GET /api/auth/me` → **200**
- `GET /api/workouts` when logged in → **200** (30 workouts)
- `POST /api/ai/ask` "Which of my lifts is weakest relative to my bodyweight?" → **200**, "Bench press is your weakest lift", which matches the test set's expected answer
- `POST /api/eval/runs` without the token → **401**
- `GET /api/nope` → **404**; `POST /api/auth/logout` → **204**
- After `sudo systemctl restart strengthgrid`, the app did not seed again and logins and the leaderboard still worked, so the database persists
- Server resources after the deploy: disk 2.1 of 8 GB used, about 360 MB RAM free

Not deployed yet: commit 17 (the Week 3 README). It doesn't change the app, so a plain `git pull` on the server once it's pushed is enough (no restart needed).

## Verified on 2026-11-28 (Week 2, historical)

The `/api/lifts` endpoints below were removed in Week 3.

- `GET /api/health` returned `{"ok":true}`
- `POST /api/lifts` with a valid lift returned **201**; with `reps: 0` it returned **400**
- `GET /api/nope` returned **404**
- After `sudo systemctl restart strengthgrid`, the test lift ("Deploy Test", squat 100 kg × 5) was still returned, so the database persists

## Billing

- The Free plan credits cover this instance. To see what's left: account menu (top right) → Free plan status, or Billing and Cost Management → Credits.
- The console says: "Your access to AWS services will end when credits are depleted or free period ends." Don't click **Upgrade plan** unless the group decides to pay.
- The Zero spend budget (if it was set up) is the billing alarm the spec asks for. Check it under Billing and Cost Management → Budgets.

## Teardown (after the Dec 8 presentation)

Run these with the `strengthgrid` profile. First check the account is `030171611555`:

```bash
aws sts get-caller-identity --profile strengthgrid
aws ec2 terminate-instances --profile strengthgrid --region us-east-2 --instance-ids i-023e52b459a4a766b
aws ec2 wait instance-terminated --profile strengthgrid --region us-east-2 --instance-ids i-023e52b459a4a766b
aws ec2 delete-security-group --profile strengthgrid --region us-east-2 --group-id sg-0dc93dd5496c9b101
aws ec2 delete-key-pair --profile strengthgrid --region us-east-2 --key-name strengthgrid-key
```

Then:

- delete `~/.ssh/strengthgrid-key.pem`
- in IAM, delete the access key for user `diego` (or delete the user)
- remove only the `[strengthgrid]` sections from `~/.aws/credentials` and `~/.aws/config`, and delete `~/.aws/strengthgrid-ca-bundle.pem`
