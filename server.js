// server.js — StrengthGrid walking skeleton: browser → Express → service → repository → PostgreSQL
const express = require("express");
const morgan = require("morgan");
const path = require("path");

const app = express();
app.use(morgan("dev"));                                     // logs METHOD /path STATUS ms
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));    // the browser app

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.use("/api/lifts", require("./routes/lifts.routes"));

app.use("/api", (req, res) => res.status(404).json({ error: `no route ${req.method} ${req.originalUrl}` }));

//error catch
app.use((err, req, res, next) => {                          // Express 5 sends async errors here
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "body is not valid JSON" });
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "server error" });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`StrengthGrid on http://localhost:${port}`));
