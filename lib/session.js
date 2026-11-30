// lib/session.js - reads the session cookie on every request and sets req.user (or null).
const users = require("../repositories/users.repo");
const { tokenHash } = require("./passwords");
const { httpError } = require("./errors");

const COOKIE = "sg_session";
const DAYS = 7;

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

// HttpOnly: page scripts can't read it. SameSite=Lax: other sites can't send it with their POSTs.
// Add "Secure" once the site is served over HTTPS (plain http on EC2 port 3000 would drop it).
function cookieHeader(token, maxAgeSeconds) {
  const secure = process.env.COOKIE_SECURE === "true" ? "; Secure" : "";
  return `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
}

async function attachUser(req, res, next) {
  const token = readCookie(req, COOKIE);
  req.sessionToken = token;
  req.user = token ? await users.findSessionUser(tokenHash(token)) : null;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) throw httpError(401, "log in first");
  next();
}

module.exports = { attachUser, requireAuth, cookieHeader, DAYS };
