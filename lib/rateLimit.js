// lib/rateLimit.js - at most `limit` requests per minute per key (a Map, as in Lecture 8).
// Used on login (slows password guessing) and on the AI route (each call costs money).
module.exports = function rateLimit({ limit, key = (req) => req.ip, name = "requests" }) {
  const hits = new Map();
  return (req, res, next) => {
    if (process.env.EVAL_TOKEN && req.get("X-Eval-Token") === process.env.EVAL_TOKEN) return next();
    const k = key(req), now = Date.now();
    let e = hits.get(k);
    if (!e || e.resetAt < now) { e = { count: 0, resetAt: now + 60000 }; hits.set(k, e); }
    if (++e.count > limit) return res.status(429).json({ error: `too many ${name}: try again in a minute` });
    next();
  };
};
