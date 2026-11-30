// eval/build-testset.js - builds the labelled questions from OUR dataset (data/fixtures.json).
// Run: node eval/build-testset.js  → eval/testset.json (50), eval/devset.json (15), eval/peer-questions.json (10),
//                                    eval/peer_answer_key.json
//
// Every expected answer is computed from the same records the app serves, with the same formulas as the server:
//   best      → the lifter's highest e1RM for that lift                    (correct if within 1 kg)
//   weakest   → the lift with the lowest e1RM ÷ bodyweight ÷ standard       (correct if the same lift)
//   progress  → the generator's own record of whether the last 6 weeks were a plateau (correct if same status)
//   forecast  → asked "as of" Nov 1; the answer is what was really lifted 4 weeks later (correct if within 5%)
//   advice    → no single right answer; judged for hallucinations only
// Test users must not log new workouts, or their expected answers change.
const fs = require("fs");
const path = require("path");
const { e1rm, loadOf, vsStandard, round1, weeklySeries, addDays } = require("../lib/strength");

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "fixtures.json"), "utf8"));
const EX = {
  "squat": ["Back squat", 1.5, false], "bench-press": ["Bench press", 1.0, false], "deadlift": ["Deadlift", 1.75, false],
  "overhead-press": ["Overhead press", 0.65, false], "pull-up": ["Weighted pull-up", 1.45, true], "dip": ["Weighted dip", 1.5, true],
};
const BARBELL = ["squat", "bench-press", "deadlift", "overhead-press"];
const ASOF = addDays(data.startMonday, 11 * 7 + 6);          // Sunday of week 12 → "today" for forecast questions
const TARGET_WEEK = addDays(data.startMonday, 15 * 7);       // the week 4 weeks later

let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const pick = (a) => a[Math.floor(rand() * a.length)];

// the same numbers the database would return
function dailyBest(u, slug, upTo = null) {
  const byDay = new Map();
  for (const w of u.workouts) {
    if (upTo && w.date > upTo) continue;
    for (const s of w.sets.filter((x) => x.exercise === slug)) {
      const v = e1rm(loadOf(s.weightKg, EX[slug][2], u.bodyweightKg), s.reps);
      if (!byDay.has(w.date) || v > byDay.get(w.date)) byDay.set(w.date, v);
    }
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, e1rm: round1(v) }));
}
const best = (u, slug) => Math.max(...dailyBest(u, slug).map((d) => d.e1rm));

const T = {
  best: ["What's my best {lift}?", "What is my {lift} personal record?", "How heavy is my top {lift} so far?", "What's my highest estimated 1RM on {lift}?"],
  weakest: ["Which of my lifts is weakest relative to my bodyweight?", "What's my weakest lift compared to the standards?", "Which lift is holding my Strength Score back the most?"],
  progress: ["Is my {lift} still progressing or has it stalled?", "Has my {lift} plateaued recently?", "How is my {lift} progressing lately?", "Am I still making gains on {lift}?"],
  forecast: ["Where will my {lift} be in 4 weeks?", "Predict my {lift} e1RM four weeks from now.", "What {lift} e1RM should I expect in 4 weeks?"],
  advice: ["What should I change to improve my {lift}?", "Give me one tip for my {lift} based on my training.", "Which lift should I focus on next, and why?"],
};
const ask = (cat, slug) => pick(T[cat]).replace("{lift}", EX[slug][0].toLowerCase());

// a lifter is used at most once per category across the test, dev and peer sets
const used = new Set();
const key = (cat, u) => `${cat}:${u.username}`;

function make(category, n, prefix) {
  const out = [];
  const want = { stalled: Math.ceil(n / 2), progressing: Math.floor(n / 2) };
  for (const u of shuffle(data.users)) {                    // finite: stops when we run out of lifters
    if (out.length === n) break;
    if (used.has(key(category, u))) continue;
    let q = null;
    if (category === "progress") {
      // only clean cases: all of the last 6 weeks in a plateau, or none of them; half stalled, half progressing
      for (const slug of shuffle(BARBELL)) {
        const last6 = u.truth[slug].slice(-6);
        const status = last6.every(Boolean) ? "stalled" : last6.every((x) => !x) ? "progressing" : null;
        if (status && want[status] > 0) { want[status]--; q = { question: ask(category, slug), expected: { exercise: slug, status } }; break; }
      }
    } else if (category === "weakest") {
      const scores = Object.keys(EX).map((slug) => [slug, vsStandard(best(u, slug), u.bodyweightKg, EX[slug][1])]).sort((a, b) => a[1] - b[1]);
      if (scores[1][1] - scores[0][1] >= 0.03) q = { question: ask(category, "squat"), expected: { weakest: scores[0][0] } };   // skip near-ties
    } else {
      const slug = pick(category === "forecast" ? BARBELL : Object.keys(EX));
      q = { question: ask(category, slug) };
      if (category === "best") q.expected = { exercise: slug, kg: best(u, slug) };
      if (category === "forecast") q = { ...q, asOf: ASOF, expected: { exercise: slug, actual: weeklySeries(dailyBest(u, slug)).find((w) => w.weekOf === TARGET_WEEK).e1rm } };
      if (category === "advice") q.expected = { exercise: slug };
    }
    if (!q) continue;
    used.add(key(category, u));
    out.push({ username: u.username, displayName: u.displayName, category, ...q });
  }
  if (out.length < n) console.warn(`only found ${out.length} of ${n} ${category} questions`);
  return out.map((q, i) => ({ id: `${prefix}-${category}-${String(i + 1).padStart(2, "0")}`, ...q }));
}

const cats = Object.keys(T);
const test = cats.flatMap((c) => make(c, 10, "t"));
const dev = cats.flatMap((c) => make(c, 3, "d"));
const peer = cats.flatMap((c) => make(c, 2, "p"));

const lines = (arr) => "[\n" + arr.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n";
fs.writeFileSync(path.join(__dirname, "testset.json"), lines(test));
fs.writeFileSync(path.join(__dirname, "devset.json"), lines(dev));
fs.writeFileSync(path.join(__dirname, "peer-questions.json"), lines(peer.map(({ expected, ...q }) => q)));
fs.writeFileSync(path.join(__dirname, "peer_answer_key.json"), lines(peer.map((q) => ({ id: q.id, displayName: q.displayName, question: q.question, expected: q.expected }))));
console.log(`testset.json ${test.length} · devset.json ${dev.length} · peer-questions.json ${peer.length}  (forecast "today" = ${ASOF})`);
