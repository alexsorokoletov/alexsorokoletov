// Builds svg/*.svg and README.md from data/*.json. Run: node scripts/build.mjs
import { readFile, writeFile, mkdir } from "node:fs/promises";
import subsetFont from "subset-font";
import { xml, issueLink, HARNESSES } from "./lib.mjs";

const root = new URL("..", import.meta.url);
const rd = async (p) => JSON.parse(await readFile(new URL(p, root), "utf8"));
const profile = await rd("data/profile.json");
const turbo = await rd("data/turboai.json");
const state = await rd("data/state.json");

const THEMES = {
  light: { bg: "#fbfaf7", fg: "#2a2622", dim: "#8a8279", prompt: "#b4531a", ok: "#2e7d4f", key: "#5b4bb7", border: "#e4ded4" },
  dark: { bg: "#16130f", fg: "#ece4d8", dim: "#8f8579", prompt: "#f08a4b", ok: "#6fcf97", key: "#a99bff", border: "#2c261f" },
};
const FONT = "JBM, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

async function fontCss(text, weights) {
  const chars = [...new Set(text + "0123456789")].join("");
  let css = "";
  for (const [w, file] of weights) {
    const buf = await readFile(new URL(`fonts/${file}`, root));
    const sub = await subsetFont(buf, chars, { targetFormat: "woff2", noLayoutClosure: true });
    css += `@font-face{font-family:JBM;font-weight:${w};src:url(data:font/woff2;base64,${sub.toString("base64")}) format("woff2")}`;
  }
  return css;
}

const frame = (w, h, c, body, css, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${xml(label)}">
<style>${css}text{font-family:${FONT}}</style>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="${c.bg}" stroke="${c.border}"/>
<circle cx="20" cy="18" r="5" fill="${c.border}"/><circle cx="36" cy="18" r="5" fill="${c.border}"/><circle cx="52" cy="18" r="5" fill="${c.border}"/>
${body}
</svg>`;

async function hero(c) {
  const [h1, h2] = profile.headline;
  const lines = [
    { y: 56, size: 15, w: 400, fill: c.dim, t: "~/alex $ claude", at: 0.2 },
    { y: 84, size: 15, w: 400, fill: c.fg, t: "> who is alexsorokoletov?", at: 1.0, p: true },
    { y: 132, size: 25, w: 800, fill: c.fg, t: h1, at: 2.0 },
    { y: 166, size: 25, w: 800, fill: c.fg, t: h2, at: 2.8 },
  ];
  const all = lines.map((l) => l.t).join("");
  const css =
    (await fontCss(all, [[400, "JetBrainsMono-Regular.ttf"], [800, "JetBrainsMono-ExtraBold.ttf"]])) +
    `.ln{animation:type 1s steps(30,end) both}@keyframes type{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}` +
    `.cur{animation:blink 1s step-end infinite}@keyframes blink{50%{opacity:0}}` +
    `@media (prefers-reduced-motion:reduce){.ln,.cur{animation:none}}`;
  const body =
    lines
      .map((l) => {
        const txt = l.p ? `<tspan fill="${c.prompt}">&gt;</tspan>${xml(l.t.slice(1))}` : xml(l.t);
        return `<text class="ln" style="animation-delay:${l.at}s" x="24" y="${l.y}" font-size="${l.size}" font-weight="${l.w}" fill="${l.fill}">${txt}</text>`;
      })
      .join("\n") + `\n<rect class="cur" x="24" y="182" width="12" height="18" fill="${c.prompt}"/>`;
  return frame(680, 214, c, body, css, `${h1} ${h2}`);
}

async function card(p, c) {
  const head = `${p.repo}  — ${p.meta}`;
  const css = await fontCss(head + p.lines.join(""), [[400, "JetBrainsMono-Regular.ttf"], [800, "JetBrainsMono-ExtraBold.ttf"]]);
  const hl = (s, i) => {
    let out = xml(s);
    for (const h of p.hi) out = out.replace(xml(h), `<tspan fill="${c.ok}" font-weight="800">${xml(h)}</tspan>`);
    return `<text x="20" y="${82 + i * 22}" font-size="13.5" fill="${i === 0 ? c.fg : c.dim}">${out}</text>`;
  };
  const body =
    `<text x="20" y="54" font-size="16" font-weight="800" fill="${c.key}">${xml(p.repo)}<tspan font-weight="400" font-size="13" fill="${c.dim}">  — ${xml(p.meta)}</tspan></text>\n` +
    p.lines.map(hl).join("\n");
  return frame(390, 152, c, body, css, alt(p));
}

const alt = (p) => `${p.repo}: ${p.lines.map((l) => l.replace(/\s+/g, " ").replace(/\.$/, "")).join(". ")}`;
const pic = (name, alt, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="svg/${name}-dark.svg"><img src="svg/${name}-light.svg" alt="${xml(alt)}" width="${width}"></picture>`;

function readme() {
  const L = [];
  const [h1, h2] = profile.headline;
  L.push(pic("hero", `${h1} ${h2}`, 680), "");
  L.push(...profile.about.map((a) => `- ${a}`), "");
  L.push("### `$ ls ~/shipped`", "", "<p>");
  for (const p of profile.projects) L.push(`<a href="https://github.com/${profile.login}/${p.repo}">${pic("card-" + p.repo, alt(p), 390)}</a>`);
  L.push("</p>", "");
  L.push("### `$ turboai --help`", "");
  for (const t of profile.turboai) L.push(`- [\`${t.cmd}\`](${t.url}) ${t.text}`);
  L.push("", "<sub>tips this week</sub>", "");
  for (const g of turbo.guides.slice(0, 3)) L.push(`- [${g.title}](${g.link})`);
  L.push("");
  if (state.now?.length) {
    L.push("### `$ git log --since=14.days`", "");
    for (const n of state.now) L.push(`- \`${n.date}\` [**${n.repo}**](https://github.com/${profile.login}/${n.repo})${n.description ? " · " + n.description : ""}`);
    L.push("");
  }
  L.push("### `$ git log --oneline career`", "", "```text");
  for (const [y, t] of profile.career) L.push(`* ${y}  ${t}`);
  L.push("```", "");
  L.push("### `$ play`", "");
  const q = turbo.bank.find((b) => b.id === state.quiz.current) || turbo.bank[0];
  if (q) {
    L.push("**Which coding agent shipped this release?**", "", `> “${q.clue}”`, "");
    L.push(HARNESSES.map((h) => `[\`${h}\`](${issueLink(`quiz: ${q.id} ${h}`)})`).join(" · "), "");
    const top = Object.entries(state.quiz.scores).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (top.length) L.push(`<sub>top players: ${top.map(([u, s]) => `@${u} ${s}`).join(" · ")}</sub>`, "");
  }
  L.push("**Ask for a tip** (a bot replies with a TurboAI.dev guide)", "");
  L.push(profile.tipTopics.map((t) => `[\`/tip ${t}\`](${issueLink("tip: " + t)})`).join(" · "), "");
  if (state.tips.length) L.push(`<sub>last tips served: ${state.tips.map((t) => `[${t.topic}](${t.link})`).join(" · ")}</sub>`, "");
  L.push("<sub>Picking an answer opens a GitHub issue with the title filled in. A GitHub Action replies and closes it. Source: <code>scripts/</code>.</sub>", "");
  return L.join("\n");
}

await mkdir(new URL("svg/", root), { recursive: true });
for (const [name, c] of Object.entries(THEMES)) {
  await writeFile(new URL(`svg/hero-${name}.svg`, root), await hero(c));
  for (const p of profile.projects) await writeFile(new URL(`svg/card-${p.repo}-${name}.svg`, root), await card(p, c));
}
await writeFile(new URL("README.md", root), readme());
console.log("built README.md + svg/");
