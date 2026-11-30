// eval/import-judgments.mjs - reads the judging sheet after two of you filled judge1/judge2 (1 = hallucination, 0 = none)
// and adds the human hallucination rate and your agreement to that run on the Evaluation page.
//
//   node eval/import-judgments.mjs --run 3 --file eval/judging/run-3.csv [--base http://<ec2-ip>:3000]
import { readFileSync } from "node:fs";

const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1]] : null)).filter(Boolean));
const base = (args.base ?? "http://localhost:3000").replace(/\/$/, "");
if (!args.run || !args.file || !process.env.EVAL_TOKEN) { console.error("usage: EVAL_TOKEN=… node eval/import-judgments.mjs --run <id> --file <csv>"); process.exit(1); }

function parseLine(line) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur);
  return out;
}
const [head, ...lines] = readFileSync(args.file, "utf8").split(/\r?\n/).filter((l) => l.trim());
const cols = parseLine(head);
const rows = lines.map((l) => Object.fromEntries(parseLine(l).map((v, i) => [cols[i], v.trim()])));
const yes = (v) => ["1", "y", "yes", "true"].includes(String(v).toLowerCase());
const judged = rows.filter((r) => r.judge1 !== "");
const both = judged.filter((r) => r.judge2 !== "");
if (judged.length < 30) console.warn(`only ${judged.length} answers judged; aim for 30 or more`);

const metrics = {
  judgedAnswers: judged.length,
  hallucinationRateHuman: Math.round((judged.filter((r) => yes(r.judge1)).length / judged.length) * 1000) / 1000,
  judgeAgreement: both.length ? Math.round((both.filter((r) => yes(r.judge1) === yes(r.judge2)).length / both.length) * 1000) / 1000 : null,
};
console.table([metrics]);
const res = await fetch(`${base}/api/eval/runs/${args.run}/metrics`, {
  method: "PATCH", headers: { "Content-Type": "application/json", "X-Eval-Token": process.env.EVAL_TOKEN }, body: JSON.stringify(metrics),
});
console.log(res.ok ? `added to run #${args.run}` : `failed: ${res.status} ${(await res.json()).error}`);
