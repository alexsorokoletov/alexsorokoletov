// Builds svg/*.svg and README.md from data/*.json. Run: node scripts/build.mjs
// No backend: every section is a terminal-style SVG; the quiz and tips use native <details>.
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import subsetFont from "subset-font";
import { xml, wrap, pickQuestion, matchTip, HARNESSES } from "./lib.mjs";

const root = new URL("..", import.meta.url);
const rd = async (p) => JSON.parse(await readFile(new URL(p, root), "utf8"));
const profile = await rd("data/profile.json");
const turbo = await rd("data/turboai.json");
const state = await rd("data/state.json");
const today = process.env.BUILD_DATE || new Date().toISOString().slice(0, 10);

const THEMES = {
  light: { bg: "#fbfaf7", fg: "#2a2622", dim: "#857d74", prompt: "#b4531a", ok: "#2e7d4f", bad: "#b42318", key: "#5b4bb7", border: "#e4ded4" },
  dark: { bg: "#16130f", fg: "#ece4d8", dim: "#9a9084", prompt: "#f08a4b", ok: "#6fcf97", bad: "#ff8a7a", key: "#a99bff", border: "#2c261f" },
};
// wide = desktop README column; narrow = phones (picked with a max-width media query).
const LAYOUTS = { wide: { w: 680, fs: 15, big: 25 }, narrow: { w: 360, fs: 14, big: 19 } };
const PAD = 20;
const cols = (L, fs = L.fs) => Math.floor((L.w - 2 * PAD) / (fs * 0.6));
const FONT = "JBM, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const FILES = { 400: "JetBrainsMono-Regular.ttf", 800: "JetBrainsMono-ExtraBold.ttf" };

const fontCache = new Map();
async function fontCss(text) {
  const chars = [...new Set(text + "0123456789 ")].sort().join("");
  if (fontCache.has(chars)) return fontCache.get(chars);
  let css = "";
  for (const [w, file] of Object.entries(FILES)) {
    const sub = await subsetFont(await readFile(new URL(`fonts/${file}`, root)), chars, { targetFormat: "woff2", noLayoutClosure: true });
    css += `@font-face{font-family:JBM;font-weight:${w};src:url(data:font/woff2;base64,${sub.toString("base64")}) format("woff2")}`;
  }
  fontCache.set(chars, css);
  return css;
}

// A line = array of segments {t, c (theme color key), w (weight)}; line options: fs, gap (extra space above), cls.
const seg = (t, c = "fg", w = 400) => ({ t, c, w });

// shape: "all" = framed card; "top" | "mid" | "bottom" = borderless slices that stack into one window.
function bgShape(w, h, shape, c) {
  const r = 10;
  if (shape === "all") return `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="${r}" fill="${c.bg}" stroke="${c.border}"/>`;
  if (shape === "top") return `<path d="M0 ${h}V${r}Q0 0 ${r} 0H${w - r}Q${w} 0 ${w} ${r}V${h}Z" fill="${c.bg}"/>`;
  if (shape === "bottom") return `<path d="M0 0H${w}V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}Z" fill="${c.bg}"/>`;
  return `<rect width="${w}" height="${h}" fill="${c.bg}"/>`;
}

async function panel({ lines, L, c, dots = false, label, extraCss = "", shape = "all", padY = 12 }) {
  let y = dots ? 30 : padY;
  const els = [];
  for (const ln of lines) {
    const fs = ln.fs || L.fs;
    const lh = Math.round(fs * 1.55);
    y += (ln.gap || 0);
    const base = y + Math.round(lh * 0.72);
    y += lh;
    let x = PAD + (ln.indent || 0) * fs * 0.6;
    const chars = ln.segs.reduce((n, sg) => n + [...sg.t].length, 0);
    if (x + chars * fs * 0.6 > L.w - 12) throw new Error(`text overflows ${L.w}px panel: "${ln.segs.map((sg) => sg.t).join("")}"`);
    const spans = ln.segs.map((s) => `<tspan fill="${c[s.c]}"${s.w !== 400 ? ` font-weight="${s.w}"` : ""}>${xml(s.t)}</tspan>`).join("");
    els.push(`<text${ln.cls ? ` class="${ln.cls}"` : ""}${ln.style ? ` style="${ln.style}"` : ""} x="${x}" y="${base}" font-size="${fs}" xml:space="preserve">${spans}</text>`);
  }
  const h = y + padY;
  const text = lines.flatMap((l) => l.segs.map((s) => s.t)).join("");
  const dotEls = dots ? [20, 36, 52].map((cx) => `<circle cx="${cx}" cy="18" r="5" fill="${c.border}"/>`).join("") : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${L.w}" height="${h}" viewBox="0 0 ${L.w} ${h}" role="img" aria-label="${xml(label)}">
<style>${await fontCss(text)}text{font-family:${FONT}}${extraCss}</style>
${bgShape(L.w, h, shape, c)}${dotEls}
${els.join("\n")}
</svg>`;
}

// key + text with a hanging indent (wide) or key on its own line (narrow)
function kv(key, text, L, { keyColor = "key", textColor = "fg", keyW = 11 } = {}) {
  const n = cols(L);
  if (L === LAYOUTS.wide) {
    return wrap(text, n - keyW).map((t, i) => ({ segs: [seg(i ? "" : key.padEnd(keyW), keyColor, 800), seg(i ? " ".repeat(keyW) + t : t, textColor)] }));
  }
  return [{ segs: [seg(key, keyColor, 800)] }, ...wrap(text, n - 2).map((t) => ({ indent: 2, segs: [seg(t, textColor)] }))];
}

const out = new Map(); // name -> {layout:{theme:svg}}
async function make(name, build) {
  const v = {};
  for (const [ln, L] of Object.entries(LAYOUTS)) {
    v[ln] = {};
    for (const [tn, c] of Object.entries(THEMES)) v[ln][tn] = await build(L, c);
  }
  out.set(name, v);
}

// ---------- sections ----------
const typing = `.ty{animation:ty 1s steps(28,end) both}@keyframes ty{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}.fi{animation:fi .6s ease-out both}@keyframes fi{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){.ty,.fi{animation:none}}`;
await make("hero", (L, c) => {
  let t = 0.2;
  const step = (cls, d) => { const s = `animation-delay:${t.toFixed(1)}s`; t += d; return { cls, style: s }; };
  const lines = [
    { ...step("ty", 0.8), segs: [seg("~/alex $ claude", "dim")] },
    { ...step("ty", 0.9), segs: [seg("> ", "prompt"), seg("who is alexsorokoletov?")] },
  ];
  const head = profile.headline.join(" ");
  profile.headline.flatMap((h) => wrap(h, cols(L, L.big))).forEach((h, i) => lines.push({ ...step("ty", 0.7), fs: L.big, gap: i ? 0 : 8, segs: [seg(h, "fg", 800)] }));
  profile.about.forEach((a, i) =>
    wrap(a, cols(L) - 2).forEach((p, j) => lines.push({ ...step("fi", 0.25), gap: i === 0 && j === 0 ? 10 : 0, indent: j ? 2 : 0, segs: j ? [seg(p, "dim")] : [seg("● ", "ok"), seg(p, "dim")] }))
  );
  return panel({ lines, L, c, dots: true, label: `${head} ${profile.about.join(". ")}`, extraCss: typing });
});

const header = (name, cmd, note = "") =>
  make(name, (L, c) => {
    const fits = 2 + cmd.length + 2 + note.length <= cols(L);
    return panel({ lines: [{ segs: [seg("$ ", "prompt", 800), seg(cmd, "fg", 800), seg(note && fits ? "  " + note : "", "dim")] }], L, c, label: `$ ${cmd}` });
  });

await header("h-shipped", "ls ~/shipped");
await header("h-turboai", "turboai --help", "AI coding CLIs, tracked");
await header("h-now", "git log --since=14.days");
await header("h-career", "git log --oneline career");
await header("h-play", "play", "click an answer");
await header("h-tips", "/tip", "click a topic");

const turboRows = profile.turboai.map((t) => ({ ...t, name: `t-${t.cmd}` }));
for (const t of turboRows) await make(t.name, (L, c) => panel({ lines: kv(t.cmd, t.text, L), L, c, label: `${t.cmd}: ${t.text}` }));
const weekly = turbo.guides.slice(0, 3);
for (const [i, g] of weekly.entries()) await make(`t-week-${i}`, (L, c) => panel({ lines: kv(g.date.slice(5), g.title, L, { keyColor: "dim", keyW: 7 }), L, c, label: g.title }));

const now = state.now || [];
for (const [i, n] of now.entries())
  await make(`now-${i}`, (L, c) => panel({ lines: kv(n.repo, `${n.date.slice(5)} · ${n.description}`, L, { keyW: 13, textColor: "dim" }), L, c, label: `${n.repo}: ${n.description}` }));

await make("career", (L, c) =>
  panel({
    lines: profile.career.flatMap(([y, t]) =>
      wrap(t, cols(L) - 8).map((part, i) => (i ? { indent: 8, segs: [seg(part)] } : { segs: [seg("* ", "prompt"), seg(y + "  ", "key", 800), seg(part)] }))
    ),
    L, c, label: profile.career.map((r) => r.join(" ")).join(". "),
  })
);

const q = pickQuestion(turbo.bank, today);
await make("quiz", (L, c) =>
  panel({
    lines: [...wrap("Which coding agent shipped this release?", cols(L)).map((t) => ({ segs: [seg(t, "fg", 800)] })), ...wrap(`“${q.clue}”`, cols(L)).map((t, i) => ({ gap: i ? 0 : 4, segs: [seg(t, "dim")] }))],
    L, c, label: `Which coding agent shipped this release? ${q.clue}`,
  })
);
for (const h of HARNESSES) {
  const right = h === q.harness;
  await make(`a-${h.replace(/\s/g, "")}`, (L, c) =>
    panel({
      lines: right
        ? [{ segs: [seg("✓ ", "ok", 800), seg(`${h} ${q.version}`, "ok", 800)] }, ...wrap("Read the release notes on TurboAI.dev →", cols(L)).map((t) => ({ segs: [seg(t, "dim")] }))]
        : [{ segs: [seg("✗ ", "bad", 800), seg(`Not ${h}. Try another one.`, "dim")] }],
      L, c, label: right ? `Correct: ${h} ${q.version}` : `Not ${h}`,
    })
  );
}

const tips = profile.tipTopics.map((topic) => ({ topic, g: matchTip(topic, turbo.guides) }));
for (const [i, { g }] of tips.entries())
  await make(`tip-${i}`, (L, c) => panel({ lines: [...wrap(g.title, cols(L)).map((t) => ({ segs: [seg(t, "fg", 800)] })), { segs: [seg("Read on TurboAI.dev →", "dim")] }], L, c, label: g.title }));

// project cards: fixed 390 px, fit both layouts
async function card(p, c) {
  const L = { w: 390, fs: 13.5 };
  const hl = (s) => {
    const segs = [];
    let rest = s;
    for (const h of p.hi) {
      const k = rest.indexOf(h);
      if (k >= 0) { segs.push(seg(rest.slice(0, k), "dim"), seg(h, "ok", 800)); rest = rest.slice(k + h.length); }
    }
    return [...segs, seg(rest, "dim")];
  };
  const lines = [
    { fs: 16, segs: [seg(p.repo, "key", 800), seg("  — " + p.meta, "dim")] },
    { gap: 4, segs: [seg(p.lines[0])] },
    ...p.lines.slice(1).map((l) => ({ segs: hl(l) })),
  ];
  return panel({ lines, L, c, dots: true, label: `${p.repo}: ${p.lines.join(" ")}` });
}
const cards = new Map();
for (const p of profile.projects) {
  const v = {};
  for (const [tn, c] of Object.entries(THEMES)) v[tn] = await card(p, c);
  cards.set(p.repo, v);
}

// ---------- lab: compare section styles (LAB=1) ----------
if (process.env.LAB) {
  const hdr = (L) => ({ segs: [seg("$ ", "prompt", 800), seg("turboai --help", "fg", 800), seg(L === LAYOUTS.wide ? "  AI coding CLIs, tracked" : "", "dim")] });
  await make("labA", (L, c) =>
    panel({
      L, c, dots: true, label: "turboai --help",
      lines: [hdr(L), ...turboRows.flatMap((t, i) => kv(t.cmd, t.text, L).map((x, j) => ({ ...x, gap: i === 0 && j === 0 ? 8 : 0 }))),
        { gap: 10, segs: [seg("# new this week", "dim")] }, ...weekly.flatMap((g) => kv(g.date.slice(5), g.title, L, { keyColor: "dim", keyW: 7 }))],
    })
  );
  const rows = [
    { name: "labB-h", rows: (L) => [hdr(L)], shape: "top", padY: 14 },
    ...turboRows.map((t) => ({ name: `labB-${t.cmd}`, rows: (L) => kv(t.cmd, t.text, L), href: t.url })),
    ...weekly.map((g, i) => ({ name: `labB-w${i}`, rows: (L) => kv(g.date.slice(5), g.title, L, { keyColor: "dim", keyW: 7 }), href: g.link, last: i === weekly.length - 1 })),
  ];
  for (const rw of rows) await make(rw.name, (L, c) => panel({ L, c, label: rw.name, lines: rw.rows(L), shape: rw.shape || (rw.last ? "bottom" : "mid"), padY: rw.padY || 7 }));
  globalThis.__lab = rows;
}

// ---------- write ----------
await rm(new URL("svg/", root), { recursive: true, force: true });
await mkdir(new URL("svg/", root), { recursive: true });
for (const [name, v] of out) for (const ln in v) for (const tn in v[ln]) await writeFile(new URL(`svg/${name}-${ln}-${tn}.svg`, root), v[ln][tn]);
for (const [name, v] of cards) for (const tn in v) await writeFile(new URL(`svg/card-${name}-${tn}.svg`, root), v[tn]);

const alt = (s) => xml(s.replace(/\s+/g, " "));
const pic = (name, label) =>
  `<picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="svg/${name}-narrow-dark.svg"><source media="(max-width: 600px)" srcset="svg/${name}-narrow-light.svg"><source media="(prefers-color-scheme: dark)" srcset="svg/${name}-wide-dark.svg"><img src="svg/${name}-wide-light.svg" alt="${alt(label)}" width="680"></picture>`;
const link = (href, inner) => `<a href="${href}">${inner}</a>`;
const block = (...items) => `<p>\n${items.join("<br>\n")}\n</p>`;

const R = [];
R.push(block(link("https://turboai.dev/trackers", pic("hero", `${profile.headline.join(" ")} ${profile.about.join(". ")}`))), "");
R.push(block(link(`https://github.com/${profile.login}?tab=repositories`, pic("h-shipped", "$ ls ~/shipped"))));
R.push("<p>\n" + profile.projects.map((p) => link(`https://github.com/${profile.login}/${p.repo}`, `<picture><source media="(prefers-color-scheme: dark)" srcset="svg/card-${p.repo}-dark.svg"><img src="svg/card-${p.repo}-light.svg" alt="${alt(p.repo + ": " + p.lines.join(" "))}" width="336"></picture>`)).join("\n") + "\n</p>", "");
R.push(block(link("https://turboai.dev", pic("h-turboai", "$ turboai --help")), ...turboRows.map((t) => link(t.url, pic(t.name, `${t.cmd}: ${t.text}`))), ...weekly.map((g, i) => link(g.link, pic(`t-week-${i}`, g.title)))), "");
if (now.length) R.push(block(link(`https://github.com/${profile.login}?tab=repositories`, pic("h-now", "$ git log --since=14.days")), ...now.map((n, i) => link(`https://github.com/${profile.login}/${n.repo}`, pic(`now-${i}`, `${n.repo}: ${n.description}`)))), "");
R.push(block(link(profile.linkedin, pic("h-career", "$ git log --oneline career")), link(profile.linkedin, pic("career", "career"))), "");
R.push(block(link("https://turboai.dev/trackers", pic("h-play", "$ play")), link("https://turboai.dev/trackers", pic("quiz", `Which coding agent shipped this release? ${q.clue}`))), "");
for (const h of HARNESSES) {
  const right = h === q.harness;
  R.push(`<details><summary><code>${h}</code></summary>\n\n${link(right ? q.link : "https://turboai.dev/trackers", pic(`a-${h.replace(/\s/g, "")}`, right ? `Correct: ${h}` : `Not ${h}`))}\n\n</details>`);
}
R.push("");
R.push("", block(link("https://turboai.dev", pic("h-tips", "$ /tip"))), "");
for (const [i, { topic, g }] of tips.entries())
  R.push(`<details><summary><code>/tip ${topic}</code></summary>\n\n${link(g.link, pic(`tip-${i}`, g.title))}\n\n</details>`);
R.push("", `<sub>New question every day. Built by a scheduled GitHub Action from <a href="https://turboai.dev">TurboAI.dev</a> posts. No tracking, nothing to sign in to.</sub>`, "");
await writeFile(new URL("README.md", root), R.join("\n"));
if (process.env.LAB) {
  await mkdir(new URL("lab/", root), { recursive: true });
  const P = (n) => pic(n, n).replaceAll('srcset="svg/', 'srcset="../svg/').replace('src="svg/', 'src="../svg/');
  const md = ["## A: one window", "", block(link("https://turboai.dev", P("labA"))), "", "## B: seamless rows (each row its own link)", "",
    block(...globalThis.__lab.map((rw) => link(rw.href || "https://turboai.dev", P(rw.name))))];
  await writeFile(new URL("lab/compare.md", root), md.join("\n"));
}
console.log(`built README.md + ${out.size * 4 + cards.size * 2} svgs (question: ${q.harness})`);
