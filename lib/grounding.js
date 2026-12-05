// lib/grounding.js - automatic hallucination check: kg-sized numbers (20 or more) in the answer that appear
// nowhere in the data the model was given. A person still makes the final call when judging.
// dates written in words ("November 23", "Nov 29, 2026", "23 November") are not weights either
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WORD_DATE = new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\b(?:,?\\s+\\d{4})?`, "gi");

function numbersIn(value, out = []) {
  if (typeof value === "number") out.push(value);
  else if (typeof value === "string") {
    const text = value
      .replace(/\d{4}-\d{2}-\d{2}/g, " ")                           // dates are not weights: 2026-11-23 …
      .replace(WORD_DATE, " ")                                      // … nor "November 23" / "Nov 23, 2026"
      .replace(/\be?1RMs?\b/gi, " ");                               // the "1" in e1RM is not a number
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
