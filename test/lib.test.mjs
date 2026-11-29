import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRss, classify, buildQuiz, handleIssue, matchTip, xml, answerHash, issueLink } from "../scripts/lib.mjs";

const RSS = `<rss><channel>
<item><title>Codex CLI v0.172.0: GPT-6.2 Sol and Astra, a default workspace</title><link>https://www.turboai.dev/blog/codex-cli-v0-172-0</link><pubDate>Thu, 26 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>Claude Code Subagent Limits: Spawn Cap, Concurrency, and Nesting Depth</title><link>https://www.turboai.dev/blog/claude-code-subagent-limits-guide</link><pubDate>Fri, 27 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>Amp 2026-11-24 build: Windows app, Puck car mode, new models</title><link>https://www.turboai.dev/blog/amp-x</link><pubDate>Tue, 24 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>OpenCode 2 v2.4.2: desktop browser, automations &amp; background subagents</title><link>https://www.turboai.dev/blog/opencode-2-v2-4-2</link><pubDate>Wed, 25 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>Claude Code subagentStatusLine Stopped Working in 2.1.323</title><link>https://www.turboai.dev/blog/claude-code-subagent-statusline-removed-guide</link><pubDate>Fri, 27 Nov 2026 13:00:00 GMT</pubDate></item>
<item><title>Claude Code /goal: Keep Claude Working Until a Condition Is Met</title><link>https://www.turboai.dev/blog/claude-code-goal-command-guide</link><pubDate>Thu, 26 Nov 2026 12:00:00 GMT</pubDate></item>
</channel></rss>`;

test("parseRss reads title, link, date and unescapes entities", () => {
  const items = parseRss(RSS);
  assert.equal(items.length, 6);
  assert.equal(items[3].title, "OpenCode 2 v2.4.2: desktop browser, automations & background subagents");
  assert.equal(items[0].date, "2026-11-26");
});

test("classify splits release notes from guides and normalizes harness names", () => {
  const [codex, guide, amp, oc] = parseRss(RSS).map(classify);
  assert.deepEqual([codex.kind, codex.harness, codex.clue], ["release", "Codex CLI", "GPT-6.2 Sol and Astra, a default workspace"]);
  assert.equal(guide.kind, "guide");
  assert.equal(amp.harness, "Amp");
  assert.equal(oc.harness, "OpenCode");
});

test("buildQuiz hashes answers and never leaks them in plain text", () => {
  const q = buildQuiz(parseRss(RSS).map(classify));
  assert.equal(q.length, 3);
  assert.ok(!JSON.stringify(q).includes("Codex CLI\""));
  assert.equal(q[0].hash, answerHash(q[0].id, "Codex CLI"));
  assert.ok(!JSON.stringify(q).includes("turboai.dev/blog"), "no slugs that name the harness");
});

function freshState(bank) {
  return { quiz: { current: bank[0].id, scores: {}, answered: {} }, tips: [] };
}

test("quiz: correct answer scores once per user per question, then rotates", () => {
  const bank = buildQuiz(parseRss(RSS).map(classify));
  let st = freshState(bank);
  const q = bank[0];
  let r = handleIssue({ title: `quiz: ${q.id} Codex CLI`, user: "octo" }, st, bank, []);
  assert.match(r.comment, /Correct/);
  assert.equal(r.state.quiz.scores.octo, 1);
  assert.notEqual(r.state.quiz.current, q.id);
  r = handleIssue({ title: `quiz: ${q.id} Codex CLI`, user: "octo" }, r.state, bank, []);
  assert.equal(r.state.quiz.scores.octo, 1, "no double score");
});

test("quiz: wrong answer reveals the right one, no score", () => {
  const bank = buildQuiz(parseRss(RSS).map(classify));
  const r = handleIssue({ title: `quiz: ${bank[0].id} Amp`, user: "octo" }, freshState(bank), bank, []);
  assert.match(r.comment, /Not this time.*Codex CLI/s);
  assert.equal(r.state.quiz.scores.octo ?? 0, 0);
});

test("quiz: only the current question scores", () => {
  const bank = buildQuiz(parseRss(RSS).map(classify));
  const r = handleIssue({ title: `quiz: ${bank[1].id} Amp`, user: "octo" }, freshState(bank), bank, []);
  assert.equal(r.handled, true);
  assert.match(r.comment, /already moved on/);
  assert.equal(r.state.quiz.scores.octo ?? 0, 0);
});

test("unknown or hostile titles are ignored", () => {
  const bank = buildQuiz(parseRss(RSS).map(classify));
  for (const title of ["hello", "quiz: $(rm -rf /) Amp", "quiz: q1 <script>", "tip: " + "a".repeat(200)]) {
    const r = handleIssue({ title, user: "octo" }, freshState(bank), bank, []);
    assert.equal(r.handled, false, title);
  }
});

test("tip: matches the guide by words, records it, falls back to newest", () => {
  const items = parseRss(RSS).map(classify);
  const guides = items.filter((i) => i.kind === "guide");
  assert.equal(matchTip("subagents", guides).link, "https://www.turboai.dev/blog/claude-code-subagent-limits-guide");
  assert.equal(matchTip("zzz", guides).link, guides[0].link);
  const empty = () => ({ quiz: { current: "", scores: {}, answered: {} }, tips: [] });
  const r = handleIssue({ title: "tip: goal", user: "octo" }, empty(), [], guides, ["goal"]);
  assert.match(r.comment, /claude-code-goal-command-guide/);
  assert.equal(r.state.tips[0].topic, "goal");
  const free = handleIssue({ title: "tip: visit my site", user: "octo" }, empty(), [], guides, ["goal"]);
  assert.equal(free.handled, true, "free topics still get a reply");
  assert.equal(free.state.tips.length, 0, "but never reach the README");
});

test("xml escapes text for SVG", () => {
  assert.equal(xml(`<a & "b">`), "&lt;a &amp; &quot;b&quot;&gt;");
});

test("issueLink builds a prefilled issue URL", () => {
  assert.equal(issueLink("quiz: q1 Amp"), "https://github.com/alexsorokoletov/alexsorokoletov/issues/new?title=quiz%3A%20q1%20Amp&body=Press%20%22Create%22.%20A%20bot%20replies%20in%20about%20a%20minute.");
});
