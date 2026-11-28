// routes/lifts.routes.js — HTTP only: read the request, call the service, send the response.
const router = require("express").Router();
const lifts = require("../services/lifts.service");

router.get("/", async (req, res) => res.json(await lifts.list()));

router.post("/", async (req, res) => {
  const lift = await lifts.log(req.body);
  res.status(201).json(lift);
});

module.exports = router;
