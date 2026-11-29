// Scheduled refresh: TurboAI RSS -> guides + quiz bank; GitHub public pushes -> "now". Then rebuild.
import { readFile, writeFile } from "node:fs/promises";
import { parseRss, classify, buildQuiz } from "./lib.mjs";

const root = new URL("..", import.meta.url);
const statePath = new URL("data/state.json", root);
const state = JSON.parse(await readFile(statePath, "utf8").catch(() => "{}"));

const rss = await (await fetch("https://turboai.dev/rss.xml")).text();
const items = parseRss(rss).map(classify);
const guides = items.filter((i) => i.kind === "guide").slice(0, 30).map(({ title, link, date }) => ({ title, link, date }));
const bank = buildQuiz(items);
if (!guides.length || !bank.length) throw new Error("RSS returned no guides or no release notes");
await writeFile(new URL("data/turboai.json", root), JSON.stringify({ guides, bank }, null, 1) + "\n");

const headers = { "User-Agent": "profile-readme-refresh", Accept: "application/vnd.github+json" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
const owner = "alexsorokoletov";
const repos = await (await fetch(`https://api.github.com/users/${owner}/repos?sort=pushed&per_page=15&type=owner`, { headers })).json();
const clip = (s, n) => {
  if (s.length <= n) return s;
  const first = s.match(/^.*?[.!?](?=\s|$)/)?.[0];
  return first && first.length <= n ? first : s.slice(0, s.lastIndexOf(" ", n - 1)) + "…";
};
const cutoff = Date.now() - 14 * 864e5;
state.now = repos
  .filter((r) => !r.fork && !r.private && r.name !== owner && Date.parse(r.pushed_at) > cutoff)
  .slice(0, 5)
  .map((r) => ({ repo: r.name, date: r.pushed_at.slice(0, 10), description: clip(r.description || "", 110) }));
await writeFile(statePath, JSON.stringify({ now: state.now }, null, 1) + "\n");
await import("./build.mjs");
