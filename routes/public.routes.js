// routes/public.routes.js - readable without logging in: exercises, profiles, leaderboard
const router = require("express").Router();
const exercises = require("../repositories/exercises.repo");
const users = require("../services/users.service");
const leaderboard = require("../services/leaderboard.service");
const { toId } = require("../lib/errors");

router.get("/exercises", async (req, res) => res.json(await exercises.findAll()));
router.get("/users/:id", async (req, res) => res.json(await users.profile(toId(req.params.id))));
router.get("/leaderboard", async (req, res) => res.json(await leaderboard.get({ exercise: req.query.exercise, limit: req.query.limit })));

module.exports = router;
