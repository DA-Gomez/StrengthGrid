// server.js - StrengthGrid (Week 3): browser → Express routes → services → repositories → PostgreSQL, + the AI coach
// Run: npm install && cp .env.example .env && npm run dev   → http://localhost:3000
const express = require("express");
const morgan = require("morgan");
const path = require("path");
const { attachUser } = require("./lib/session");
const { modelName } = require("./lib/llm");

const app = express();
app.use(morgan("dev"));                                     // METHOD /path STATUS ms - the latency log
app.use(express.json({ limit: "2mb" }));                    // JSON bodies → req.body (eval runs upload results)
app.use(express.static(path.join(__dirname, "public")));    // the browser app

app.get("/api/health", (req, res) => res.json({ ok: true, ai: modelName() }));
app.use("/api", attachUser);                                // req.user from the session cookie (or null)
app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/workouts", require("./routes/workouts.routes"));
app.use("/api/challenges", require("./routes/challenges.routes"));
app.use("/api/ai", require("./routes/ai.routes"));
app.use("/api/eval", require("./routes/eval.routes"));
app.use("/api", require("./routes/public.routes"));

app.use("/api", (req, res) => res.status(404).json({ error: `no route ${req.method} ${req.originalUrl}` }));
app.use((err, req, res, next) => {                          // Express 5 sends async errors here too
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "body is not valid JSON" });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "body is too large" });
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "server error" });
});

async function start() {
  if (process.env.SEED !== "false") {
    const t0 = Date.now();
    if (await require("./db/seed").seedIfEmpty()) console.log(`loaded data/fixtures.json in ${Date.now() - t0} ms`);
  }
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`StrengthGrid on http://localhost:${port}  (AI: ${modelName()})`));
}

if (require.main === module) start();
module.exports = app;                                       // Jest imports the app without starting it
