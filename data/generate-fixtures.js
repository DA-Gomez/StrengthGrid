// data/generate-fixtures.js - builds StrengthGrid's dataset: data/fixtures.json
// Run once: node data/generate-fixtures.js   (same seed → same file every time)
//
// 60 synthetic lifters (no real people), 16 weeks of training each (Aug 10 – Nov 29, 2026), 6 exercises.
// Each lift improves at its own weekly rate; about half the lifts also get a plateau of 5–9 weeks.
// The generator records which weeks were a plateau ("truth"), which is what makes the AI test labels objective.
const fs = require("fs");
const path = require("path");
const { e1rm, loadOf } = require("../lib/strength");

const EXERCISES = {               // slug → [standard ratio, uses bodyweight]
  "squat": [1.5, false], "bench-press": [1.0, false], "deadlift": [1.75, false],
  "overhead-press": [0.65, false], "pull-up": [1.45, true], "dip": [1.5, true],
};
const DAY_A = ["squat", "bench-press", "pull-up"];          // Mondays
const DAY_B = ["deadlift", "overhead-press", "dip"];        // Thursdays
const WEEKS = 16;
const START = "2026-08-10";                                 // a Monday

function rng(seed) {                                        // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(4020);
const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rand(), 1e-12))) * Math.cos(2 * Math.PI * rand());
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

// weekly true e1RM for one lift + which weeks are a plateau
function liftCurve(start) {
  const gain = 0.004 + rand() * 0.011;                      // +0.4% … +1.5% a week while progressing
  const hasPlateau = rand() < 0.55;
  const pStart = hasPlateau ? 3 + Math.floor(rand() * (WEEKS - 7)) : -1;
  const pLen = hasPlateau ? 5 + Math.floor(rand() * 5) : 0;
  let level = start;
  const weeks = [];
  for (let w = 0; w < WEEKS; w++) {
    const plateau = hasPlateau && w >= pStart && w < pStart + pLen;
    if (w > 0 && !plateau) level *= 1 + gain;
    weeks.push({ target: level * (1 + gauss() * 0.015), plateau });   // ±1.5% day-to-day variation
  }
  return weeks;
}

// a set (weight on the bar, or added weight for bodyweight lifts) whose e1RM is close to, and not above, the target
function setFor(targetE1rm, reps, usesBodyweight, bw) {
  const load = targetE1rm / (1 + Math.min(reps, 10) / 30);
  if (!usesBodyweight) return { weightKg: Math.max(20, Math.floor(load / 2.5) * 2.5), reps };
  return { weightKg: Math.max(0, Math.floor((load - bw) / 2.5) * 2.5), reps };
}

const FIRST = ["Maya", "Omar", "Priya", "Lin", "Diego", "Akshay", "Nain", "Sara", "Jonah", "Amara", "Kenji", "Leila", "Mateo",
  "Zoe", "Ravi", "Hana", "Tomas", "Ines", "Yusuf", "Chloe", "Arjun", "Mei", "Felix", "Nadia", "Kofi", "Elena", "Sam", "Aisha", "Luca", "Noor"];
const users = [];
const taken = new Set();
while (users.length < 60) {
  const first = pick(FIRST), initial = String.fromCharCode(65 + Math.floor(rand() * 26));
  const username = `${first.toLowerCase()}_${initial.toLowerCase()}${10 + Math.floor(rand() * 90)}`;
  if (taken.has(username)) continue;
  taken.add(username);
  const bodyweightKg = Math.round((55 + rand() * 65) * 10) / 10;
  const level = 0.55 + rand() * 0.7;                        // 0.55 novice … 1.25 advanced
  const curves = {};
  for (const [slug, [ratio, bwLift]] of Object.entries(EXERCISES)) {
    curves[slug] = liftCurve(bodyweightKg * ratio * (bwLift ? Math.max(level, 0.8) : level));
  }
  const workouts = [];
  for (let w = 0; w < WEEKS; w++) {
    for (const [offset, slugs] of [[0, DAY_A], [3, DAY_B]]) {
      workouts.push({
        date: addDays(START, w * 7 + offset),
        sets: slugs.flatMap((slug) => {
          const bwLift = EXERCISES[slug][1];
          const top = setFor(curves[slug][w].target, pick([3, 5, 5, 6, 8]), bwLift, bodyweightKg);
          const back = { weightKg: bwLift ? Math.max(0, Math.round(top.weightKg * 0.6 / 2.5) * 2.5) : Math.max(20, Math.round(top.weightKg * 0.85 / 2.5) * 2.5), reps: top.reps + 3 };
          return [{ exercise: slug, ...top }, { exercise: slug, ...back }];
        }),
      });
    }
  }
  const truth = Object.fromEntries(Object.entries(curves).map(([slug, c]) => [slug, c.map((x) => x.plateau)]));
  users.push({ username, displayName: `${first} ${initial}.`, bodyweightKg, workouts, truth });
}

const challenges = [
  { title: "Fall Bench Battle", exercise: "bench-press", startsOn: "2026-09-01", endsOn: "2026-10-31" },
  { title: "November Squat-Off", exercise: "squat", startsOn: "2026-11-01", endsOn: "2026-11-30" },
  { title: "December Deadlift Push", exercise: "deadlift", startsOn: "2026-12-01", endsOn: "2026-12-31" },
].map((c) => ({ ...c, participants: users.filter(() => rand() < 0.3).map((u) => u.username) }));

const out = { description: "StrengthGrid synthetic dataset (ITEC 4020). Generated by data/generate-fixtures.js, seed 4020.", startMonday: START, weeks: WEEKS, users, challenges };
fs.writeFileSync(path.join(__dirname, "fixtures.json"), JSON.stringify(out));
const sets = users.reduce((s, u) => s + u.workouts.reduce((t, w) => t + w.sets.length, 0), 0);
console.log(`data/fixtures.json: ${users.length} users, ${users.length * WEEKS * 2} workouts, ${sets} sets, ${challenges.length} challenges`);
