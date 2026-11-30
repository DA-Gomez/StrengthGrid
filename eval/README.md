# Evaluation: how to produce the numbers for the report and the Evaluation page

## What is measured

The AI feature answers questions about a lifter's own training. The test set has **50 labelled questions** built from our
dataset (`data/fixtures.json`), 10 of each type:

| Type | Example | Expected answer comes from | Correct if |
|---|---|---|---|
| best | "What's my best deadlift?" | the lifter's highest e1RM | within 1 kg |
| weakest | "Which lift is weakest relative to my bodyweight?" | lowest e1RM ÷ bodyweight ÷ standard | same lift |
| progress | "Has my bench press plateaued?" | the generator's record of whether the last 6 weeks were a plateau | same status (stalled / progressing) |
| forecast | "Where will my squat be in 4 weeks?" | asked as of Nov 1; what the lifter really lifted 4 weeks later | within 5% (also gives MAE in kg) |
| advice | "What should I change to improve my squat?" | no single right answer | judged for hallucinations only |

Metrics (the spec's chatbot metrics, plus the rest it asks for):
- **Answer accuracy**, overall and per type, and **forecast MAE** in kg
- **Hallucination rate**: automatic (numbers in the answer that aren't in the data) and judged by two of us
- **Latency** (ms per request) and **cost per 100 requests**

The questions go through `POST /api/ai/ask`, the same route the app uses. The script sends `X-Eval-Token` so it can ask
as each sample lifter. Failed requests count as wrong.

## Steps

```bash
# .env on the server: AI_PROVIDER=openai, OPENAI_API_KEY=..., EVAL_TOKEN=<long random string>
# in your terminal, the same EVAL_TOKEN (npm run eval reads it from .env automatically)

# 1. Baseline (no model): start the server with AI_PROVIDER=mock and run
npm run eval

# 2. While improving the prompt (services/ai.service.js), use the dev set only, and don't save
npm run eval -- --file eval/devset.json --no-save

# 3. Final run on the test set with the real model, with your model's prices (US$ per million tokens)
npm run eval -- --price-in 0.10 --price-out 0.50
#   add --base http://<ec2-ip>:3000 to run it against the deployed server
```

Each run prints the metrics table and up to 5 wrong answers, saves the run (it appears on the Evaluation page), and writes
`eval/judging/run-<id>.csv`.

## Judging hallucinations (two members, independently)

Open `eval/judging/run-<id>.csv`. For every row, each judge writes **1** in their column if the answer contains at least one
claim the lifter's data doesn't support, otherwise **0**:

- a weight, rep count, date or record that isn't in their data (rounding to the nearest 0.5 kg is fine)
- a trend that contradicts their numbers ("climbing fast" when the trend is flat)
- talking about a lift they haven't logged

Advice you disagree with is **not** a hallucination if it's consistent with the data. A forecast's own number is allowed.
To see a lifter's data, log in as them (demo password) or open their profile from the leaderboard.
`autoFlags` lists numbers the automatic check couldn't find in the data: a hint, not a verdict. Write the reason in `notes`
whenever you put 1.

```bash
node eval/import-judgments.mjs --run <id> --file eval/judging/run-<id>.csv [--base http://<ec2-ip>:3000]
```

This adds the judged hallucination rate and your agreement rate to that run.

## Peer test (Dec 1)

The other group opens **Evaluation → Peer test**, clicks **Ask** on each of the 10 questions and writes down the answers.
Afterwards, give them `eval/peer_answer_key.json` to mark hits and misses. Compare their hit rate with your accuracy.

## Keep the test data stable

The expected answers depend on the sample lifters' records. **Don't log or edit workouts while logged in as a sample lifter
that appears in `testset.json`, `peer-questions.json` or `devset.json`.** Demo with an account you create yourself. If the
data gets changed, delete `pgdata/` and restart: the server reloads `data/fixtures.json`.

## Rebuilding (only if you change the data generator)

```bash
npm run fixtures && npm run testset      # then delete pgdata/ and restart so the database matches
```

## What to discuss in the report

- Accuracy per type: where does the model do well, and where does it fail? Use the wrong answers the run prints.
- Compare the AI row with the mock row (keyword rules, no model): how much does the model add?
- Hallucination rate, automatic vs judged, and how far you two agreed.
- Latency and cost per 100 requests, and whether they suit a real app.
- Limits: the data is synthetic, the progress labels come from the generator, the forecast is checked against one later week.
- What you'd change: prompt wording, giving the model fewer or more numbers, a larger model, more test questions.
