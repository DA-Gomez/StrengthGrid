// lib/grounding.js - automatic hallucination check: kg-sized numbers (20 or more) in the answer that appear
// nowhere in the data the model was given. A person still makes the final call when judging.
function numbersIn(value, out = []) {
  if (typeof value === "number") out.push(value);
  else if (typeof value === "string") {
    const text = value.replace(/\d{4}-\d{2}-\d{2}/g, " ");          // dates are not weights
    for (const m of text.matchAll(/\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
  }
  else if (value && typeof value === "object") for (const v of Object.values(value)) numbersIn(v, out);
  return out;
}

// `allowed`: extra numbers that are fine to mention (e.g. the forecast the model was asked to make)
function unsupportedNumbers(text, data, allowed = []) {
  const known = [...numbersIn(data), ...allowed];
  return [...new Set(numbersIn(text).filter((n) => n >= 20 && !(n >= 1990 && n <= 2100 && Number.isInteger(n))))]   // skip years
    .filter((n) => !known.some((k) => Math.abs(k - n) <= 0.5));
}

module.exports = { unsupportedNumbers };
