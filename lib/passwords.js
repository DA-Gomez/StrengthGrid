// lib/passwords.js - password hashing with Node's built-in scrypt (no extra packages).
// Stored as "scrypt$<salt hex>$<hash hex>". The password itself is never stored or logged.
const crypto = require("crypto");
const { promisify } = require("util");
const scrypt = promisify(crypto.scrypt);

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

async function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);          // constant time: no timing leaks
}

// session tokens: a random value goes in the cookie, only its SHA-256 goes in the database
const newToken = () => crypto.randomBytes(32).toString("base64url");
const tokenHash = (token) => crypto.createHash("sha256").update(token).digest("hex");

module.exports = { hashPassword, verifyPassword, newToken, tokenHash };
