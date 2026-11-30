// routes/auth.routes.js - /api/auth: register, login, logout, who am I
const router = require("express").Router();
const auth = require("../services/auth.service");
const users = require("../services/users.service");
const { requireAuth, cookieHeader, DAYS } = require("../lib/session");
const rateLimit = require("../lib/rateLimit");

const loginLimit = rateLimit({ limit: Number(process.env.AUTH_RATE_LIMIT) || 10, name: "login attempts" });   // per IP per minute

router.post("/register", loginLimit, async (req, res) => {
  const { user, token } = await auth.register(req.body);
  res.status(201).set("Set-Cookie", cookieHeader(token, DAYS * 86400)).json(user);
});

router.post("/login", loginLimit, async (req, res) => {
  const { user, token } = await auth.login(req.body);
  res.set("Set-Cookie", cookieHeader(token, DAYS * 86400)).json(user);
});

router.post("/logout", async (req, res) => {
  await auth.logout(req.sessionToken);
  res.status(204).set("Set-Cookie", cookieHeader("", 0)).end();
});

router.get("/me", requireAuth, async (req, res) => res.json(await users.profile(req.user.id)));

router.patch("/me", requireAuth, async (req, res) => res.json(await users.updateBodyweight(req.user.id, req.body)));

module.exports = router;
