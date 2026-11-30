// app.js - the StrengthGrid browser app. All data comes from fetch(); the page never reloads.
// The session cookie is HttpOnly, so this script never sees it: the browser sends it with each request.
let exercises = [];
let me = null;                 // the logged-in user, or null
let editingId = null;          // workout being edited, or null

// ---------- helpers ----------
async function api(path, options = {}) {
  const res = await fetch("/api" + path, {
    method: options.method ?? "GET",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error ?? `request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// textContent only: user-entered names can never inject HTML
function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "style") for (const [p, val] of Object.entries(v)) n.style.setProperty(p, val);
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k in n) n[k] = v;
    else n.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const $ = (id) => document.getElementById(id);
const colour = (slug) => ({ "--c": `var(--${slug})` });
const exName = (slugOrId) => exercises.find((e) => e.slug === slugOrId || e.id === slugOrId)?.name ?? slugOrId;
const today = () => new Date().toLocaleDateString("en-CA");
function say(text, kind = "good") { $("msg").textContent = text; $("msg").className = `msg ${kind}`; }

// ---------- tabs ----------
function showTab(name) {
  for (const t of document.querySelectorAll(".tab")) t.dataset.tab === name ? t.setAttribute("aria-current", "page") : t.removeAttribute("aria-current");
  for (const s of document.querySelectorAll("main > section")) s.hidden = s.id !== name;
  say("");
  if (name === "challenges") loadChallenges();
  if (name === "training" && me) loadTraining();
}
for (const t of document.querySelectorAll(".tab")) t.addEventListener("click", () => showTab(t.dataset.tab));

// ---------- account ----------
function renderAccount() {
  $("account").replaceChildren(...(me
    ? [el("span", {}, `${me.displayName}`), el("button", { type: "button", onclick: logout }, "Log out")]
    : [el("button", { type: "button", onclick: () => showTab("login") }, "Log in")]));
  $("trainingLocked").hidden = !!me; $("trainingBody").hidden = !me;
  $("coachLocked").hidden = !!me; $("coachForm").hidden = !me;
  $("challengeForm").hidden = !me;
}

async function afterLogin(user) {
  me = user;
  renderAccount();
  say(`Logged in as ${user.displayName}.`);
  showTab("training");
}

$("loginForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  try { await afterLogin(await api("/auth/login", { method: "POST", body: { username: $("loginUser").value, password: $("loginPass").value } })); $("loginForm").reset(); }
  catch (err) { say(err.message, "bad"); }
});

$("registerForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  try {
    await afterLogin(await api("/auth/register", { method: "POST", body: { username: $("regUser").value, displayName: $("regName").value, bodyweightKg: Number($("regBw").value), password: $("regPass").value } }));
    $("registerForm").reset();
  } catch (err) { say(err.message, "bad"); }
});

async function logout() {
  await api("/auth/logout", { method: "POST" }).catch(() => {});
  me = null;
  renderAccount();
  showTab("board");
  say("Logged out.");
}

// ---------- leaderboard ----------
let board = "";
async function loadBoard(slug = board) {
  board = slug;
  const boards = [{ slug: "strength-score", name: "Strength Score" }, ...exercises];
  $("boardPicker").replaceChildren(...boards.map((b) => el("button", {
    className: "plate", type: "button", style: colour(b.slug), "aria-pressed": String((board || "strength-score") === b.slug),
    onclick: () => loadBoard(b.slug === "strength-score" ? "" : b.slug),
  }, b.name)));
  try {
    const d = await api(`/leaderboard?limit=25${slug ? `&exercise=${encodeURIComponent(slug)}` : ""}`);
    const ex = exercises.find((e) => e.slug === slug);
    $("boardTitle").textContent = d.title;
    $("boardHint").textContent = !slug
      ? "100 = at the intermediate standard on average across your lifts, relative to bodyweight."
      : ex?.usesBodyweight ? "Best estimated one-rep max, including bodyweight (bodyweight + added weight)." : "Best estimated one-rep max (Epley) from any logged set.";
    $("boardList").replaceChildren(...d.entries.map((e) => el("li", { style: colour(d.board) },
      el("span", { className: "rank" }, String(e.rank)),
      el("button", { className: "who", type: "button", onclick: () => showProfile(e.userId) }, e.displayName),
      el("span", { className: "value" }, String(e.value), el("small", {}, d.unit)))));
  } catch (err) { say(err.message, "bad"); }
}

function prCards(prs) {
  return el("div", { className: "prs" }, prs.map((p) => el("div", { className: "pr", style: colour(p.slug) },
    el("span", {}, p.name), el("b", {}, `${p.e1rm} kg`),
    el("span", {}, `${exercises.find((e) => e.slug === p.slug)?.usesBodyweight ? `+${p.weightKg}` : p.weightKg} kg × ${p.reps} · ${p.date}`))));
}

async function showProfile(id) {
  try {
    const p = await api(`/users/${id}`);
    $("publicProfile").replaceChildren(el("div", { className: "detail" },
      el("h2", {}, p.user.displayName),
      el("p", { className: "hint" }, `@${p.user.username} · bodyweight ${p.user.bodyweightKg} kg`),
      el("div", { className: "score" }, el("strong", {}, p.strengthScore ?? "–"), el("span", {}, "Strength Score")),
      prCards(p.personalRecords)));
    $("publicProfile").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) { say(err.message, "bad"); }
}

// ---------- challenges ----------
async function loadChallenges() {
  try {
    const list = await api("/challenges");
    $("challengeList").replaceChildren(...list.map((c) => el("button", { className: "card", type: "button", style: colour(c.exercise), onclick: () => openChallenge(c.id) },
      el("strong", {}, c.title), el("span", {}, `${c.exerciseName} · ${c.startsOn} to ${c.endsOn}`),
      el("span", {}, `${c.participants} taking part`), el("span", { className: `status ${c.status}` }, c.status))));
  } catch (err) { say(err.message, "bad"); }
}

async function openChallenge(id) {
  try {
    const c = await api(`/challenges/${id}`);
    const action = !me ? el("p", { className: "hint" }, "Log in to join.")
      : c.joined ? el("button", { type: "button", className: "quiet", onclick: async () => { await api(`/challenges/${id}/join`, { method: "DELETE" }).catch((e) => say(e.message, "bad")); openChallenge(id); loadChallenges(); } }, "Leave")
      : c.status === "finished" ? null
      : el("button", { type: "button", onclick: async () => { try { await api(`/challenges/${id}/join`, { method: "POST" }); say("Joined."); } catch (e) { say(e.message, "bad"); } openChallenge(id); loadChallenges(); } }, "Join");
    $("challengeDetail").replaceChildren(el("div", { className: "detail" },
      el("h2", {}, c.title),
      el("p", { className: "hint" }, `${c.exerciseName} · ${c.startsOn} to ${c.endsOn} · ${c.status}`),
      action,
      c.standings.length
        ? el("ol", { className: "board" }, c.standings.map((e) => el("li", { style: colour(c.exercise) },
            el("span", { className: "rank" }, String(e.rank)), el("span", {}, e.displayName), el("span", { className: "value" }, String(e.value), el("small", {}, "kg")))))
        : el("p", { className: "hint" }, c.status === "upcoming" ? "Starts soon: standings appear once lifts are logged inside the dates." : "No lifts logged inside the dates yet.")));
  } catch (err) { say(err.message, "bad"); }
}

$("challengeForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  try {
    const c = await api("/challenges", { method: "POST", body: { title: $("chTitle").value, exerciseId: Number($("chLift").value), startsOn: $("chStart").value, endsOn: $("chEnd").value } });
    say(`Created “${c.title}”.`);
    $("challengeForm").reset();
    await loadChallenges();
    openChallenge(c.id);
  } catch (err) { say(err.message, "bad"); }
});

// ---------- my training ----------
function addSetRow(set = {}) {
  const row = $("setRow").content.firstElementChild.cloneNode(true);
  row.querySelector(".ex").replaceChildren(...exercises.map((e) => el("option", { value: e.id, selected: e.id === set.exerciseId }, e.usesBodyweight ? `${e.name} (added kg)` : e.name)));
  if (set.weightKg !== undefined) row.querySelector(".kg").value = set.weightKg;
  if (set.reps !== undefined) row.querySelector(".reps").value = set.reps;
  row.querySelector(".remove").addEventListener("click", () => { if ($("setRows").children.length > 1) row.remove(); });
  $("setRows").append(row);
}
$("addSet").addEventListener("click", () => {
  const last = $("setRows").lastElementChild;
  addSetRow({ exerciseId: last ? Number(last.querySelector(".ex").value) : exercises[0].id });
});

function resetLogForm() {
  editingId = null;
  $("logTitle").textContent = "Log a workout";
  $("logSubmit").textContent = "Save workout";
  $("cancelEdit").hidden = true;
  $("logDate").value = today();
  $("logNotes").value = "";
  $("setRows").replaceChildren();
  addSetRow({ exerciseId: exercises[0].id });
}
$("cancelEdit").addEventListener("click", resetLogForm);

$("logForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const body = {
    date: $("logDate").value,
    notes: $("logNotes").value || null,
    sets: [...$("setRows").children].map((r) => ({ exerciseId: Number(r.querySelector(".ex").value), weightKg: Number(r.querySelector(".kg").value), reps: Number(r.querySelector(".reps").value) })),
  };
  try {
    if (editingId) {
      await api(`/workouts/${editingId}`, { method: "PUT", body });
      say("Workout updated.");
      $("prResult").replaceChildren();
    } else {
      const r = await api("/workouts", { method: "POST", body });
      say("Workout saved.");
      $("prResult").replaceChildren(r.newPersonalRecords.length
        ? el("div", { className: "newpr" }, el("strong", {}, "New personal records"),
            el("ul", {}, r.newPersonalRecords.map((p) => el("li", {}, `${exName(p.exercise)}: e1RM ${p.e1rm} kg${p.previous ? ` (was ${p.previous})` : ""}`))))
        : el("p", { className: "hint" }, "Saved. No new personal records this time."));
    }
    resetLogForm();
    loadTraining();
    loadBoard();
  } catch (err) {
    if (err.status === 401) { me = null; renderAccount(); }
    say(err.message, "bad");
  }
});

function startEdit(w) {
  editingId = w.id;
  $("logTitle").textContent = `Edit workout of ${w.date}`;
  $("logSubmit").textContent = "Save changes";
  $("cancelEdit").hidden = false;
  $("logDate").value = w.date;
  $("logNotes").value = w.notes ?? "";
  $("setRows").replaceChildren();
  for (const s of w.sets) addSetRow(s);
  $("logForm").scrollIntoView({ behavior: "smooth" });
}

async function loadTraining() {
  try {
    const [p, history] = await Promise.all([api("/auth/me"), api("/workouts")]);
    $("mySummary").replaceChildren(
      el("h2", {}, p.user.displayName),
      el("div", { className: "row" },
        el("div", { className: "score" }, el("strong", {}, p.strengthScore ?? "–"), el("span", {}, "Strength Score")),
        el("form", { className: "row", onsubmit: async (ev) => {
          ev.preventDefault();
          try { await api("/auth/me", { method: "PATCH", body: { bodyweightKg: Number(ev.target.bw.value) } }); say("Bodyweight updated."); loadTraining(); }
          catch (err) { say(err.message, "bad"); }
        } }, el("label", {}, "Bodyweight (kg)", el("input", { name: "bw", type: "number", step: "0.1", min: "30", max: "300", value: p.user.bodyweightKg })), el("button", { type: "submit", className: "quiet" }, "Update"))),
      prCards(p.personalRecords));
    $("history").replaceChildren(history.length
      ? el("div", { className: "scroll" }, el("table", {},
          el("thead", {}, el("tr", {}, el("th", {}, "Date"), el("th", {}, "Sets"), el("th", {}, el("span", { className: "sr" }, "Actions")))),
          el("tbody", {}, history.slice(0, 15).map((w) => el("tr", {},
            el("td", {}, w.date),
            el("td", {}, w.sets.map((s) => `${exName(s.exercise)} ${exercises.find((e) => e.id === s.exerciseId)?.usesBodyweight ? "+" : ""}${s.weightKg}×${s.reps}`).join(", ")),
            el("td", { className: "row" },
              el("button", { type: "button", className: "quiet small", onclick: () => startEdit(w) }, "Edit"),
              el("button", { type: "button", className: "danger", onclick: async () => {
                if (!confirm(`Delete the workout of ${w.date}?`)) return;
                try { await api(`/workouts/${w.id}`, { method: "DELETE" }); say("Workout deleted."); loadTraining(); loadBoard(); } catch (err) { say(err.message, "bad"); }
              } }, "Delete")))))))
      : el("p", { className: "hint" }, "No workouts yet. Log your first one above."));
  } catch (err) {
    if (err.status === 401) { me = null; renderAccount(); }
    say(err.message, "bad");
  }
}

// ---------- coach ----------
const EXAMPLES = ["How is my bench press progressing?", "Which lift is my weakest?", "What's my best deadlift?", "Where will my squat be in 4 weeks?", "What should I change to improve my overhead press?"];
$("examples").replaceChildren(...EXAMPLES.map((q) => el("button", { type: "button", className: "chip", onclick: () => { $("question").value = q; $("question").focus(); } }, q)));

$("coachForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const q = $("question").value.trim();
  if (!q) return;
  $("askBtn").disabled = true;
  try {
    const r = await api("/ai/ask", { method: "POST", body: { question: q } });
    $("answers").prepend(el("div", { className: "answer" },
      el("p", { className: "q" }, r.question),
      el("p", {}, r.answer),
      r.flags.length ? el("p", { className: "flag" }, `Check these numbers: they are not in your data (${r.flags.join(", ")}).`) : null,
      el("p", { className: "meta" }, `${r.ai.model} · ${r.ai.latencyMs} ms${r.ai.inputTokens ? ` · ${r.ai.inputTokens}+${r.ai.outputTokens} tokens` : ""}`)));
    $("question").value = "";
  } catch (err) {
    if (err.status === 401) { me = null; renderAccount(); }
    say(err.message, "bad");                // 422 no workouts, 429 too many, 502/503/504 AI trouble
  } finally {
    $("askBtn").disabled = false;
  }
});

// ---------- start ----------
(async () => {
  try {
    exercises = await api("/exercises");
    $("chLift").replaceChildren(...exercises.map((e) => el("option", { value: e.id }, e.name)));
    me = await api("/auth/me").then((p) => p.user).catch(() => null);
    renderAccount();
    resetLogForm();
    loadBoard("");
  } catch (err) {
    say(`Could not reach the server: ${err.message}`, "bad");
  }
})();
