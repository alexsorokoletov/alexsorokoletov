import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRss, classify, buildQuiz, pickQuestion, matchTip, xml, wrap, site } from "../scripts/lib.mjs";

const RSS = `<rss><channel>
<item><title>Codex CLI v0.172.0: GPT-6.2 Sol and Astra, a default workspace</title><link>https://www.turboai.dev/blog/codex-cli-v0-172-0</link><pubDate>Thu, 26 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>Claude Code Subagent Limits: Spawn Cap, Concurrency, and Nesting Depth</title><link>https://www.turboai.dev/blog/claude-code-subagent-limits-guide</link><pubDate>Fri, 27 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>Amp 2026-11-24 build: Windows app, Puck car mode, new models</title><link>https://www.turboai.dev/blog/amp-x</link><pubDate>Tue, 24 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>OpenCode 2 v2.4.2: desktop browser, automations &amp; background subagents</title><link>https://www.turboai.dev/blog/opencode-2-v2-4-2</link><pubDate>Wed, 25 Nov 2026 12:00:00 GMT</pubDate></item>
<item><title>Claude Code subagentStatusLine Stopped Working in 2.1.323</title><link>https://www.turboai.dev/blog/claude-code-subagent-statusline-removed-guide</link><pubDate>Fri, 27 Nov 2026 13:00:00 GMT</pubDate></item>
<item><title>Claude Code /goal: Keep Claude Working Until a Condition Is Met</title><link>https://www.turboai.dev/blog/claude-code-goal-command-guide</link><pubDate>Thu, 26 Nov 2026 12:00:00 GMT</pubDate></item>
</channel></rss>`;

test("parseRss reads title, link (no www), date and unescapes entities", () => {
  const items = parseRss(RSS);
  assert.equal(items.length, 6);
  assert.equal(items[3].title, "OpenCode 2 v2.4.2: desktop browser, automations & background subagents");
  assert.equal(items[0].link, "https://turboai.dev/blog/codex-cli-v0-172-0");
  assert.equal(items[0].date, "2026-11-26");
});

test("site() strips www", () => {
  assert.equal(site("https://www.turboai.dev/trackers"), "https://turboai.dev/trackers");
});

test("classify splits release notes from guides, keeps version, normalizes harness", () => {
  const [codex, guide, amp, oc] = parseRss(RSS).map(classify);
  assert.deepEqual([codex.kind, codex.harness, codex.version, codex.clue], ["release", "Codex CLI", "v0.172.0", "GPT-6.2 Sol and Astra, a default workspace"]);
  assert.equal(guide.kind, "guide");
  assert.equal(amp.version, "2026-11-24 build");
  assert.equal(oc.harness, "OpenCode");
});

test("pickQuestion is stable for a day and changes across days", () => {
  const bank = buildQuiz(parseRss(RSS).map(classify));
  assert.equal(bank.length, 3);
  assert.equal(pickQuestion(bank, "2026-11-29").clue, pickQuestion(bank, "2026-11-29").clue);
  const seen = new Set(["2026-11-29", "2026-11-30", "2026-12-01"].map((d) => pickQuestion(bank, d).clue));
  assert.equal(seen.size, 3);
});

test("matchTip: whole words, plural folded, falls back to newest", () => {
  const guides = parseRss(RSS).map(classify).filter((i) => i.kind === "guide");
  assert.equal(matchTip("subagents", guides).link, "https://turboai.dev/blog/claude-code-subagent-limits-guide");
  assert.equal(matchTip("goal", guides).link, "https://turboai.dev/blog/claude-code-goal-command-guide");
  assert.equal(matchTip("zzz", guides).link, guides[0].link);
});

test("wrap breaks on words within the width", () => {
  assert.deepEqual(wrap("I build the UI people use,", 12), ["I build the", "UI people", "use,"]);
  assert.deepEqual(wrap("short", 40), ["short"]);
  for (const l of wrap("and make coding agents do more with less.", 26)) assert.ok(l.length <= 26, l);
  for (const l of wrap("Principal Engineer · React · Next.js · TypeScript", 36)) assert.ok(!l.startsWith("·"), l);
});

test("xml escapes text for SVG", () => {
  assert.equal(xml(`<a & "b">`), "&lt;a &amp; &quot;b&quot;&gt;");
});
