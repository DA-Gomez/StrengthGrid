// routes/workouts.routes.js - /api/workouts: the logged-in lifter's own workouts
const router = require("express").Router();
const workouts = require("../services/workouts.service");
const { requireAuth } = require("../lib/session");
const { toId } = require("../lib/errors");

router.use(requireAuth);                              // every route below needs a login (401 otherwise)

router.get("/", async (req, res) => res.json(await workouts.history(req.user.id)));

router.post("/", async (req, res) => {
  const result = await workouts.log(req.user.id, req.body);
  res.status(201).location(`/api/workouts/${result.workout.id}`).json(result);
});

router.put("/:id", async (req, res) => res.json(await workouts.update(toId(req.params.id), req.user.id, req.body)));   // 403 if not yours

router.delete("/:id", async (req, res) => {
  await workouts.remove(toId(req.params.id), req.user.id);
  res.status(204).end();
});

module.exports = router;
