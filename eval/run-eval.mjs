// eval/run-eval.mjs - asks every test question through POST /api/ai/ask (the same route the app uses),
// scores the answers, saves the run to the server's database, and writes a sheet for judging hallucinations.
//
//   export EVAL_TOKEN=<same value as the server>
//   node eval/run-eval.mjs                                     (eval/testset.json against http://localhost:3000)
//   node eval/run-eval.mjs --base http://<ec2-ip>:3000 --price-in 0.10 --price-out 0.50
//   node eval/run-eval.mjs --file eval/devset.json --no-save   (while tuning the prompt)
//
// --price-in / --price-out: US$ per million tokens for your model, from the provider's pricing page.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { score, summarize } = require("./score.js");

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith("--no-")) args[a.slice(5)] = false;
  else if (a.startsWith("--")) args[a.slice(2)] = process.argv[++i];
}
const base = (args.base ?? "http://localhost:3000").replace(/\/$/, "");
const file = args.file ?? fileURLToPath(new URL("./testset.json", import.meta.url));   // .pathname breaks on Windows
const token = process.env.EVAL_TOKEN;
if (!token) { console.error("Set EVAL_TOKEN in this terminal to the same value as the server's .env"); process.exit(1); }
const prices = { priceIn: args["price-in"] === undefined ? undefined : Number(args["price-in"]), priceOut: args["price-out"] === undefined ? undefined : Number(args["price-out"]) };

const questions = JSON.parse(readFileSync(file, "utf8"));
console.log(`${questions.length} questions from ${basename(file)} → ${base}`);

const rows = [];
let model = "unknown";
for (const [i, q] of questions.entries()) {
  const t0 = performance.now();
  const res = await fetch(`${base}/api/ai/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Eval-Token": token },
    body: JSON.stringify({ question: q.question, username: q.username, asOf: q.asOf ?? null }),
  });
  const reply = await res.json().catch(() => ({}));
  const latencyMs = Math.round(performance.now() - t0);         // full round trip, as a user would feel it
  if (res.ok) model = reply.ai.model;
  const s = res.ok ? score(q, reply) : { correct: q.category === "advice" ? null : false, expected: score(q, { kg: null }).expected };
  rows.push({
    caseId: q.id, category: q.category, question: q.question, username: q.username,
    expected: s.expected, correct: s.correct, error: s.error,
    answer: res.ok ? reply.answer : `FAILED (HTTP ${res.status}): ${reply.error ?? ""}`,
    failed: !res.ok,
    flags: res.ok && reply.flags.length ? reply.flags.join(" ") : null,
    latencyMs, inputTokens: reply.ai?.inputTokens ?? 0, outputTokens: reply.ai?.outputTokens ?? 0,
  });
  process.stdout.write(`\r${i + 1}/${questions.length}`);
  if (res.status === 401 || res.status === 503) { console.error(`\n${res.status}: ${reply.error}`); process.exit(1); }
}
process.stdout.write("\n");

const metrics = summarize(rows, prices);
console.table([{ model, ...metrics }]);

const wrong = rows.filter((r) => r.correct === false).slice(0, 5);
if (wrong.length) {
  console.log("\nWrong answers to discuss in the report:");
  for (const w of wrong) console.log(`  ${w.caseId}: expected ${w.expected}\n     "${w.answer}"`);
}

let runId = "unsaved";
if (args.save !== false) {
  const res = await fetch(`${base}/api/eval/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Eval-Token": token },
    body: JSON.stringify({ model, testSet: basename(file), metrics, cases: rows.map(({ failed, username, ...r }) => r) }),
  });
  const out = await res.json();
  if (!res.ok) console.error(`could not save: ${out.error}`);
  else { runId = out.id; console.log(`\nsaved as run #${runId}: it now appears on the Evaluation page`); }
}

// a sheet for two group members to judge hallucinations by hand (see eval/README.md)
const cell = (v) => { const s = v == null ? "" : String(v).replace(/\r?\n/g, " "); return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const header = ["caseId", "username", "category", "question", "answer", "autoFlags", "judge1", "judge2", "notes"];
mkdirSync(new URL("./judging/", import.meta.url), { recursive: true });
const sheet = new URL(`./judging/run-${runId}.csv`, import.meta.url);
writeFileSync(sheet, [header.join(","), ...rows.map((r) => [r.caseId, r.username, r.category, r.question, r.answer, r.flags ?? "", "", "", ""].map(cell).join(","))].join("\n") + "\n");
console.log(`judging sheet: eval/judging/run-${runId}.csv`);
