// lib/strength.js - the training maths in one place: no HTTP, no SQL.

// Estimated one-rep max (Epley) from the total load. Reps above 10 are capped. MUST match e1rm() in db/schema.sql.
function e1rm(loadKg, reps) {
  if (reps === 1) return loadKg;
  return loadKg * (1 + Math.min(reps, 10) / 30);
}

// Total load of a set: the bar for barbell lifts, bodyweight + added weight for pull-ups and dips.
const loadOf = (weightKg, usesBodyweight, bodyweightKg) => weightKg + (usesBodyweight ? bodyweightKg : 0);

// How strong a lift is against the intermediate standard: 1.0 = exactly at the standard.
const vsStandard = (bestE1rm, bodyweightKg, standardRatio) => bestE1rm / bodyweightKg / standardRatio;

// Strength Score = average of vsStandard over the lifter's lifts × 100. bests: [{ best, standardRatio }]
function strengthScore(bodyweightKg, bests) {
  if (!bests.length || !(bodyweightKg > 0)) return null;
  const sum = bests.reduce((s, b) => s + vsStandard(b.best, bodyweightKg, b.standardRatio), 0);
  return Math.round((100 * sum) / bests.length);
}

const round1 = (x) => Math.round(x * 10) / 10;
const DAY = 86400000;
const daysOf = (iso) => Date.parse(iso + "T00:00:00Z") / DAY;
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);

function weekStart(iso) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// sessions [{ date, e1rm }] → one point per week (Monday's date), the best e1RM that week, oldest first
function weeklySeries(sessions) {
  const best = new Map();
  for (const s of sessions) {
    const w = weekStart(s.date);
    if (!best.has(w) || s.e1rm > best.get(w)) best.set(w, s.e1rm);
  }
  return [...best.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([weekOf, v]) => ({ weekOf, e1rm: round1(v) }));
}

// least-squares line through the last `n` weekly points; returns % change per week and a projection function
function trend(series, n = 6) {
  const pts = series.slice(-n);
  if (pts.length < 3) return null;
  const xs = pts.map((p) => daysOf(p.weekOf)), ys = pts.map((p) => p.e1rm);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0, sxx = 0;
  xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  const slope = sxx ? sxy / sxx : 0;
  return {
    pctPerWeek: Math.round(((slope * 7) / my) * 10000) / 100,
    at: (iso) => round1(my + slope * (daysOf(iso) - mx)),
  };
}

module.exports = { e1rm, loadOf, vsStandard, strengthScore, round1, addDays, weekStart, weeklySeries, trend };
