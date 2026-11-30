// eval.js - the Evaluation page: a metrics table, charts, wrong answers, and the peer test. Uses api(), el(), $() from app.js.
const COLS = [
  ["n", "Questions"], ["accuracy", "Accuracy"], ["accuracy_best", "Best"], ["accuracy_weakest", "Weakest"],
  ["accuracy_progress", "Progress"], ["accuracy_forecast", "Forecast"], ["forecastMaeKg", "Forecast MAE (kg)"],
  ["hallucinationRateAuto", "Hallucination (auto)"], ["hallucinationRateHuman", "Hallucination (judged)"],
  ["judgeAgreement", "Judge agreement"], ["failures", "Failed"], ["avgLatencyMs", "Avg ms"], ["p95LatencyMs", "p95 ms"],
  ["costPer100Usd", "US$ / 100"],
];
const pct = (v) => (v === null || v === undefined ? "–" : typeof v === "number" && v <= 1 && v >= 0 ? `${Math.round(v * 100)}%` : String(v));
const fmt = (key, v) => (v === null || v === undefined ? "–" : /^(accuracy|hallucination|judge)/.test(key) ? pct(v) : String(v));
const isMock = (m) => m.startsWith("mock");

function latestPerModel(runs) {
  const seen = new Map();
  for (const r of runs) if (!seen.has(`${r.model}|${r.testSet}`)) seen.set(`${r.model}|${r.testSet}`, r);   // newest first
  return [...seen.values()];
}

// grouped bars as SVG: categories down the side, one bar per model
function barChart(title, categories, series, { max = 1, format = pct, caption = "" } = {}) {
  const ns = "http://www.w3.org/2000/svg", rowH = 16 * series.length + 12, left = 120, w = 380, h = categories.length * rowH + 8;
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${title}. ` + categories.map((c, i) => `${c}: ${series.map((s) => `${s.name} ${format(s.values[i])}`).join(", ")}`).join("; "));
  const add = (tag, attrs, text) => { const n = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text !== undefined) n.textContent = text; svg.append(n); };
  const colours = ["var(--bench-press)", "#9ea29b", "var(--deadlift)", "var(--overhead-press)"];
  categories.forEach((c, i) => {
    const y0 = i * rowH + 4;
    add("text", { x: left - 8, y: y0 + rowH / 2 + 2, "text-anchor": "end", class: "lbl" }, c);
    series.forEach((s, j) => {
      const v = s.values[i] ?? 0, bw = Math.max(2, ((w - left - 46) * v) / max), y = y0 + j * 16;
      add("rect", { x: left, y, width: bw, height: 12, fill: colours[j % colours.length] });
      add("text", { x: left + bw + 5, y: y + 10 }, format(s.values[i]));
    });
  });
  const legend = el("p", { className: "meta" }, series.map((s, j) => el("span", { style: { "margin-right": "1rem" } }, el("span", { style: { display: "inline-block", width: ".8rem", height: ".8rem", background: colours[j % colours.length], "margin-right": ".3rem" } }), s.name)));
  return el("figure", { className: "chart" }, el("h3", {}, title), svg, legend, caption ? el("figcaption", { className: "meta" }, caption) : null);
}

async function loadEval() {
  try {
    const runs = await api("/eval/runs");
    const current = latestPerModel(runs);
    if (!current.length) {
      $("evalTable").replaceChildren(el("caption", { className: "hint" }, "No results yet: run node eval/run-eval.mjs (see eval/README.md)."));
      $("evalCharts").replaceChildren();
    } else {
      $("evalTable").replaceChildren(
        el("thead", {}, el("tr", {}, el("th", {}, "Model"), el("th", {}, "Test set"), COLS.map(([, l]) => el("th", {}, l)))),
        el("tbody", {}, current.map((r) => el("tr", {}, el("td", {}, isMock(r.model) ? `${r.model} (baseline)` : r.model), el("td", {}, r.testSet), COLS.map(([k]) => el("td", {}, fmt(k, r.metrics[k])))))));
      const cats = ["Overall", "Best", "Weakest", "Progress", "Forecast"];
      const keys = ["accuracy", "accuracy_best", "accuracy_weakest", "accuracy_progress", "accuracy_forecast"];
      $("evalCharts").replaceChildren(
        barChart("Answer accuracy by question type", cats, current.map((r) => ({ name: r.model, values: keys.map((k) => r.metrics[k]) })), { caption: "Higher is better. The mock row is keyword rules with no model: the AI should beat it." }),
        barChart("Hallucination rate (share of answers)", ["Automatic check", "Judged by us"], current.map((r) => ({ name: r.model, values: [r.metrics.hallucinationRateAuto, r.metrics.hallucinationRateHuman] })), { caption: "Lower is better." }),
        barChart("Average latency per question", ["ms"], current.map((r) => ({ name: r.model, values: [r.metrics.avgLatencyMs] })), { max: Math.max(1, ...current.map((r) => r.metrics.avgLatencyMs)), format: (v) => `${v ?? "–"} ms` }));
    }
    $("evalRun").replaceChildren(...runs.map((r) => el("option", { value: r.id }, `#${r.id} · ${r.model} · ${r.testSet} · ${r.createdAt}`)));
    if (runs.length) loadRun(runs.find((r) => !isMock(r.model))?.id ?? runs[0].id);
  } catch (err) { say(err.message, "bad"); }
}

async function loadRun(id) {
  $("evalRun").value = String(id);
  try {
    const run = await api(`/eval/runs/${id}`);
    const wrong = run.cases.filter((c) => c.correct === false);
    const flagged = run.cases.filter((c) => c.flags);
    const item = (c, extra) => el("li", {}, el("strong", {}, `${c.caseId} · ${c.question}`), el("br"), `“${c.answer}”`, el("br"), el("span", { className: "meta" }, extra));
    $("evalDetail").replaceChildren(
      el("p", { className: "hint" }, `${run.cases.length} questions from ${run.testSet}, ${run.createdAt}. ${wrong.length} wrong, ${flagged.length} flagged.`),
      el("h3", {}, wrong.length ? "Wrong answers" : "No wrong answers"),
      el("ul", { className: "wrong" }, wrong.slice(0, 5).map((c) => item(c, `expected: ${c.expected}`))),
      el("h3", {}, flagged.length ? "Answers with numbers not in the data" : "No answers flagged by the automatic check"),
      el("ul", { className: "wrong" }, flagged.slice(0, 5).map((c) => item(c, `numbers not in data: ${c.flags}`))));
  } catch (err) { say(err.message, "bad"); }
}
$("evalRun").addEventListener("change", () => loadRun($("evalRun").value));

async function loadPeer() {
  try {
    const qs = await api("/eval/peer");
    $("peerList").replaceChildren(...qs.map((q) => {
      const out = el("div");
      const btn = el("button", { type: "button", className: "quiet small", onclick: async () => {
        btn.disabled = true;
        try {
          const r = await api(`/eval/peer/${q.id}/ask`, { method: "POST" });
          out.replaceChildren(el("div", { className: "answer" }, el("p", {}, r.answer), el("p", { className: "meta" }, `${r.ai.model} · ${r.ai.latencyMs} ms`)));
        } catch (err) { say(err.message, "bad"); } finally { btn.disabled = false; }
      } }, "Ask");
      return el("li", {}, el("strong", {}, `${q.id}`), ` · asked as ${q.displayName}: “${q.question}” `, btn, out);
    }));
  } catch (err) { say(err.message, "bad"); }
}

document.querySelector('.tab[data-tab="evaluation"]').addEventListener("click", () => { loadEval(); loadPeer(); });
