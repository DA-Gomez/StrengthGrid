// lib/rules.js - the "mock" provider: answers with keyword rules instead of a model.
// Lets the whole app and the tests run with no API key and no cost. Never report its numbers as the AI's results.
const { addDays } = require("./strength");

function answerWithRules(question, data) {
  const q = question.toLowerCase();
  const lift = data.lifts.find((l) => q.includes(l.name.toLowerCase()) || q.includes(l.exercise.replace("-", " ")) || q.includes(l.exercise.split("-")[0]));
  const reply = { answer: "", topic: "other", exercise: lift?.exercise ?? null, kg: null, status: null, weakest: null };
  if (/weak/.test(q)) {
    const w = [...data.lifts].sort((a, b) => a.vsIntermediateStandard - b.vsIntermediateStandard)[0];
    return { ...reply, topic: "weakest", weakest: w.exercise, exercise: w.exercise, answer: `${w.name} is your weakest lift: ${w.vsIntermediateStandard} of the intermediate standard.` };
  }
  if (!lift) return { ...reply, answer: "I couldn't tell which lift you mean." };
  if (/predict|will|expect|weeks from|in 4|in four/.test(q)) {
    const last = lift.last8WeeksBestE1rm.at(-1).e1rm;
    const kg = Math.round(last * (1 + (lift.trendPctPerWeekLast6 ?? 0) / 100 * 4 * 0.6) * 10) / 10;
    return { ...reply, topic: "forecast", kg, answer: `By ${addDays(data.today, 28)} your ${lift.name} should be around ${kg} kg e1RM.` };
  }
  if (/progress|stall|plateau|improv/.test(q)) {
    const stalled = (lift.trendPctPerWeekLast6 ?? 0) < 0.4;
    return { ...reply, topic: "progress", status: stalled ? "stalled" : "progressing", answer: `Your ${lift.name} trend is ${lift.trendPctPerWeekLast6}% per week over the last 6 weeks.` };
  }
  if (/best|record|pr\b|top|max/.test(q)) {
    return { ...reply, topic: "best", kg: lift.personalBest.e1rmKg, answer: `Your best ${lift.name} is ${lift.personalBest.e1rmKg} kg e1RM (${lift.personalBest.weightKg} kg × ${lift.personalBest.reps} on ${lift.personalBest.date}).` };
  }
  return { ...reply, topic: "advice", answer: `Your ${lift.name} trend is ${lift.trendPctPerWeekLast6}% per week. Try a different rep range for 4 weeks.` };
}

module.exports = { answerWithRules };
