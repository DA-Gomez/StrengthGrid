// app.js — the browser side: fetch() the API, never reload the page
const NAMES = { "squat": "Back squat", "bench-press": "Bench press", "deadlift": "Deadlift", "overhead-press": "Overhead press" };
const $ = (id) => document.getElementById(id);

function say(text, ok = true) {
  $("msg").textContent = text;
  $("msg").className = ok ? "ok" : "bad";
}

async function loadLifts() {
  const res = await fetch("/api/lifts");
  const lifts = await res.json();
  $("rows").replaceChildren(...lifts.map((l) => {
    const tr = document.createElement("tr");
    for (const text of [l.date, l.lifterName, NAMES[l.exercise], `${l.weightKg} kg × ${l.reps}`]) {
      const td = document.createElement("td");
      td.textContent = text;                 // textContent, so a name can never inject HTML
      tr.append(td);
    }
    return tr;
  }));
  if (!lifts.length) $("rows").innerHTML = '<tr><td colspan="4">No lifts yet. Log the first one above.</td></tr>';
}

$("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const body = {
    lifterName: $("lifterName").value,
    exercise: $("exercise").value,
    weightKg: Number($("weightKg").value),
    reps: Number($("reps").value),
    date: $("date").value || undefined,
  };
  const res = await fetch("/api/lifts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) return say(data.error, false);     // the server's validation message (400)
  say(`Saved ${data.weightKg} kg × ${data.reps}.`);
  $("weightKg").value = "";
  $("reps").value = "";
  loadLifts();
});

$("date").max = new Date().toLocaleDateString("en-CA");
loadLifts().catch(() => say("Could not reach the server.", false));
