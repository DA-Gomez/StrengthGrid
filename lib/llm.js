// lib/llm.js - callLLM(): one function, whichever model is behind it. Plain fetch (Lecture 5), no SDK.
//   AI_PROVIDER=openai → OpenAI Chat Completions API with your group's key (OPENAI_API_KEY), model OPENAI_MODEL
//   AI_PROVIDER=mock   → no model: simple keyword rules, free, for building and automated tests only
const { httpError } = require("./errors");

const provider = () => (process.env.AI_PROVIDER || "mock").toLowerCase();
const modelName = () => (provider() === "openai" ? process.env.OPENAI_MODEL || "gpt-6-luna" : "mock (rules, no model)");
const timeoutMs = () => Number(process.env.AI_TIMEOUT_MS) || 30000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openai({ system, user, maxTokens }) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw httpError(503, "the AI is not configured: set OPENAI_API_KEY (or AI_PROVIDER=mock)");
  const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modelName(),
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        response_format: { type: "json_object" },           // ask for JSON only
        max_completion_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(timeoutMs()),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 2) { await sleep(1000 * 2 ** attempt); continue; }   // retry twice
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error("OpenAI error", res.status, data?.error?.message);
      throw httpError(502, `the AI provider returned ${res.status}`);
    }
    return {
      text: data.choices?.[0]?.message?.content ?? "",
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
    };
  }
}

// → { text, model, latencyMs, inputTokens, outputTokens }. `mock` returns the reply text when AI_PROVIDER=mock.
async function callLLM({ system, user, maxTokens = 600, mock }) {
  const t0 = Date.now();
  let out;
  try {
    out = provider() === "openai" ? await openai({ system, user, maxTokens }) : { text: mock(), inputTokens: 0, outputTokens: 0 };
  } catch (err) {
    if (err.name === "TimeoutError") throw httpError(504, `the AI did not answer within ${timeoutMs()} ms`);
    if (!err.status) { console.error("AI provider unreachable:", err.message); throw httpError(503, "cannot reach the AI provider right now"); }
    throw err;
  }
  return { ...out, model: modelName(), latencyMs: Date.now() - t0 };
}

// models sometimes wrap JSON in ``` fences or add a sentence: take the outermost { … }
function parseJson(text) {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a === -1 || b <= a) throw httpError(502, "the AI reply contained no JSON");
  try { return JSON.parse(text.slice(a, b + 1)); } catch { throw httpError(502, "the AI reply was not valid JSON"); }
}

module.exports = { callLLM, parseJson, modelName, provider };
