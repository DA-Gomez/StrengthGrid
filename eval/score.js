// eval/score.js - is an answer right? The rules match the comments in build-testset.js.
function score(q, reply) {
  const e = q.expected;
  switch (q.category) {
    case "best":
      return { correct: reply.kg !== null && Math.abs(reply.kg - e.kg) <= 1, expected: `${e.kg} kg (${e.exercise})` };
    case "weakest":
      return { correct: reply.weakest === e.weakest, expected: e.weakest };
    case "progress":
      return { correct: reply.status === e.status, expected: `${e.status} (${e.exercise})` };
    case "forecast": {
      const error = reply.kg === null ? null : Math.round((reply.kg - e.actual) * 10) / 10;
      return { correct: error !== null && Math.abs(error) <= 0.05 * e.actual, error, expected: `${e.actual} kg actually lifted (${e.exercise})` };
    }
    default:
      return { correct: null, expected: "no single right answer: judge for hallucinations" };
  }
}

const r3 = (x) => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null);

// rows: [{ category, correct, error?, flags, failed, latencyMs, inputTokens, outputTokens }]
function summarize(rows, { priceIn, priceOut } = {}) {
  const ok = rows.filter((r) => !r.failed);
  const scored = rows.filter((r) => r.correct !== null);        // failures count as wrong
  const acc = (xs) => (xs.length ? r3(xs.filter((r) => r.correct).length / xs.length) : null);
  const errors = ok.filter((r) => r.error !== undefined && r.error !== null).map((r) => Math.abs(r.error));
  const lat = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  const tokIn = rows.map((r) => r.inputTokens ?? 0), tokOut = rows.map((r) => r.outputTokens ?? 0);
  const perReq = priceIn >= 0 && priceOut >= 0 ? tokIn.reduce((s, t, i) => s + t * priceIn + tokOut[i] * priceOut, 0) / rows.length / 1e6 : null;
  return {
    n: rows.length,
    failures: rows.length - ok.length,
    accuracy: acc(scored),
    accuracy_best: acc(scored.filter((r) => r.category === "best")),
    accuracy_weakest: acc(scored.filter((r) => r.category === "weakest")),
    accuracy_progress: acc(scored.filter((r) => r.category === "progress")),
    accuracy_forecast: acc(scored.filter((r) => r.category === "forecast")),
    forecastMaeKg: errors.length ? r3(errors.reduce((a, b) => a + b, 0) / errors.length) : null,
    hallucinationRateAuto: ok.length ? r3(ok.filter((r) => r.flags).length / ok.length) : null,
    avgLatencyMs: Math.round(lat.reduce((a, b) => a + b, 0) / lat.length),
    p95LatencyMs: lat[Math.min(lat.length - 1, Math.floor(0.95 * lat.length))],
    inputTokens: tokIn.reduce((a, b) => a + b, 0),
    outputTokens: tokOut.reduce((a, b) => a + b, 0),
    costPer100Usd: perReq === null ? null : Math.round(perReq * 100 * 10000) / 10000,
  };
}

module.exports = { score, summarize };
