// db/client.js - the ONE place the database is opened.
// PGlite = real PostgreSQL compiled to WebAssembly (Lecture 8). Data is saved in PGLITE_DIR, so it survives restarts.
const { PGlite } = require("@electric-sql/pglite");
const fs = require("fs");
const path = require("path");

const dir = process.env.PGLITE_DIR || path.join(__dirname, "..", "pgdata");
const db = new PGlite(dir);
const ready = db.exec(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));

module.exports = { db, ready };
