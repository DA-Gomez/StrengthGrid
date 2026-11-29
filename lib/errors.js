// lib/errors.js - services throw these; the error handler in server.js turns them into status codes
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function toId(value, what = "id") {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw httpError(400, `${what} must be a positive integer`);
  return n;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
function isDate(s) {
  if (typeof s !== "string" || !ISO_DATE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;   // rejects 2026-02-31
}

module.exports = { httpError, toId, isDate };
