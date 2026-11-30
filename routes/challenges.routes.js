// routes/challenges.routes.js - /api/challenges
const router = require("express").Router();
const challenges = require("../services/challenges.service");
const { requireAuth } = require("../lib/session");
const { toId } = require("../lib/errors");

router.get("/", async (req, res) => res.json(await challenges.list()));
router.get("/:id", async (req, res) => res.json(await challenges.detail(toId(req.params.id), req.user?.id)));

router.post("/", requireAuth, async (req, res) => {
  const c = await challenges.create(req.user.id, req.body);
  res.status(201).location(`/api/challenges/${c.id}`).json(c);
});

router.post("/:id/join", requireAuth, async (req, res) => {
  await challenges.join(toId(req.params.id), req.user.id);       // 409 if already joined or finished
  res.status(201).json(await challenges.detail(toId(req.params.id), req.user.id));
});

router.delete("/:id/join", requireAuth, async (req, res) => {
  await challenges.leave(toId(req.params.id), req.user.id);
  res.status(204).end();
});

module.exports = router;
