"use strict";
// The charts on the model page. White is our model, gray-blue the methods it is compared with.
const $ = s => document.querySelector(s), KT = 1.94384, US = "#f1f5f8", OTHER = "#8a9db0", GRID = "#22313f", tip = $("#tip");
const line = (x1, y1, x2, y2, c = GRID, w = 1, more = "") => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" ${more}/>`;
const text = (x, y, t, more = "") => `<text x="${x}" y="${y}" ${more}>${t}</text>`;
const INK = 'style="fill:#f1f5f8;font-weight:600"';
function hover(svg) {
  svg.querySelectorAll("[data-tip]").forEach(e => {
    const show = v => { tip.textContent = e.dataset.tip; tip.hidden = false; const b = e.getBoundingClientRect(), x = v.clientX ?? b.x + b.width / 2, y = v.clientY ?? b.y; tip.style.left = Math.min(x + 12, innerWidth - 240) + "px"; tip.style.top = y + 14 + "px"; };
    e.addEventListener("pointermove", show); e.addEventListener("focus", show);
    for (const k of ["pointerleave", "blur"]) e.addEventListener(k, () => tip.hidden = true);
  });
}
// storms used for learning, then [skill, low, high] for the model and for the rotation seen aloft alone (results/learning_curve.json)
const LEARN = [[130, [.0661, .0474, .0852], [.0434, .0314, .0553]], [252, [.0819, .0646, .099], [.0469, .0329, .061]], [505, [.1011, .084, .1189], [.0457, .0293, .0622]], [1004, [.1126, .0947, .1308], [.049, .0326, .0647]], [2130, [.1196, .1031, .1364], [.0522, .037, .0671]]];
function learn() {
  const X = n => 60 + 500 * Math.log2(n / 130) / Math.log2(2130 / 130), Y = v => 290 - v * 1800; let g = "";
  for (const v of [0, .05, .1, .15]) g += line(50, Y(v), 570, Y(v), v ? GRID : OTHER) + text(42, Y(v) + 5, v.toFixed(2), 'text-anchor="end"');
  for (const [k, c, dx] of [[2, OTHER, 4], [1, US, -4]]) {
    g += `<polyline points="${LEARN.map(r => X(r[0]) + dx + "," + Y(r[k][0])).join(" ")}" fill="none" stroke="${c}" stroke-width="2"/>`;
    for (const r of LEARN) g += line(X(r[0]) + dx, Y(r[k][1]), X(r[0]) + dx, Y(r[k][2]), c, 1.5, 'opacity=".55"') + `<circle cx="${X(r[0]) + dx}" cy="${Y(r[k][0])}" r="4.5" fill="${c}"/><rect tabindex="0" x="${X(r[0]) + dx - 14}" y="${Y(r[k][2]) - 6}" width="28" height="${Y(r[k][1]) - Y(r[k][2]) + 12}" fill="transparent" data-tip="${k === 1 ? "Model" : "Rotation aloft alone"}, ${r[0].toLocaleString("en-US")} storms: skill ${r[k][0].toFixed(3)} (90% range ${r[k][1].toFixed(3)} to ${r[k][2].toFixed(3)})"/>`;
  }
  for (const r of LEARN) g += text(X(r[0]), 312, r[0].toLocaleString("en-US"), 'text-anchor="middle"');
  g += text(310, 335, "Storms used for learning", 'text-anchor="middle"') + text(580, Y(.1196) + 5, "The model", INK) + text(580, Y(.0522) - 3, "Rotation aloft", INK) + text(580, Y(.0522) + 14, "alone", INK);
  $("#learn").innerHTML = g; hover($("#learn"));
}
const CAUGHT = [["This model", 82, "74 to 89"], ["First model + STP", 76, "69 to 83"], ["Lowest-beam rotation + STP", 66, "57 to 75"], ["NOAA rotation flags + STP", 54, "42 to 65"]];
function caught() {
  let g = "";
  CAUGHT.forEach(([n, v, r], i) => {
    const y = 12 + i * 44, w = v * 4.2;
    g += text(208, y + 18, n, `text-anchor="end" ${i ? "" : INK}`) + `<path d="M220 ${y}h${w - 4}a4 4 0 0 1 4 4v18a4 4 0 0 1 -4 4h${4 - w}z" fill="${i ? OTHER : US}"/>` + text(230 + w, y + 18, v + "%", INK) + `<rect tabindex="0" x="0" y="${y - 8}" width="720" height="42" fill="transparent" data-tip="${n}: caught ${v}% (90% range ${r}%)"/>`;
  });
  $("#caught").innerHTML = g; hover($("#caught"));
}
async function live() {
  let D; try { D = await (await fetch((["localhost", "127.0.0.1"].includes(location.hostname) ? "data/live/" : window.LIVE || "data/live/") + "checked.json?" + Date.now())).json(); } catch (e) { return; }
  const P = D.points; if (!P.length) return;
  const day = new Date(D.since).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const inside = P.filter(p => p[4] >= p[2] && p[4] <= p[3]).length, err = P.map(p => Math.abs(p[1] - p[4]) * KT).sort((a, b) => a - b)[P.length >> 1], strong = P.filter(p => p[4] >= 15.4).length;
  $("#livetext").textContent = P.length < 20
    ? `The check started on ${day} and has ${P.length} ${P.length === 1 ? "storm" : "storms"} so far. That is too few to judge.`
    : `Since ${day}, ${P.length} storms have been checked. Half of the estimates were within ${err.toFixed(0)} kt of what the close radar measured. The measured value fell inside the model's 80% range for ${Math.round(100 * inside / P.length)}% of storms. ${strong ? strong : "None"} reached 30 kt.`;
  const X = v => 60 + Math.min(v * KT, 60) * 7, Y = v => 370 - Math.min(v * KT, 60) * 5.8; let g = "";
  for (const v of [0, 20, 40, 60]) g += line(60, Y(v / KT), 480, Y(v / KT), v ? GRID : OTHER) + text(50, Y(v / KT) + 5, v, 'text-anchor="end"') + text(X(v / KT), 392, v, 'text-anchor="middle"');
  g += line(X(0), Y(0), X(60 / KT), Y(60 / KT), OTHER, 1.5, 'stroke-dasharray="5 5"') + text(270, 414, "Measured by the close radar (kt)", 'text-anchor="middle"') + text(496, 60, "Model's estimate (kt),") + text(496, 78, "on the vertical axis");
  for (const p of P) g += `<circle cx="${X(p[4])}" cy="${Y(p[1])}" r="4.5" fill="${US}" fill-opacity=".75" stroke="#0e161f" data-tip="${p[0].slice(0, 16).replace("T", " ")}Z: estimate ${Math.round(p[1] * KT)} kt, measured ${Math.round(p[4] * KT)} kt, ${p[5] < .01 ? "<1" : Math.round(100 * p[5])}% chance of 30 kt"/>`;
  $("#scatter").innerHTML = g; $("#livefig").hidden = false; hover($("#scatter"));
}
// the real first tree and the error curve (paper/methods_figures.py writes the numbers)
function tree(M) {
  const N = M.tree, x = [], y = []; let k = 0;
  const place = (i, d) => { y[i] = 34 + d * 84; if (N[i].leaf) x[i] = 38 + 76 * k++; else { place(N[i].left, d + 1); place(N[i].right, d + 1); x[i] = (x[N[i].left] + x[N[i].right]) / 2; } };
  place(0, 0);
  const on = i => M.path.includes(i), T = (px, py, t, more = "") => `<text x="${px}" y="${py}" text-anchor="middle" style="font-size:11.5px;${more}">${t}</text>`; let g = "";
  N.forEach((n, i) => { if (!n.leaf) for (const j of [n.left, n.right]) if (!(on(i) && on(j))) g += line(x[i], y[i], x[j], y[j], "#3b4f62", 1.2); });
  N.forEach((n, i) => { if (!n.leaf) for (const j of [n.left, n.right]) if (on(i) && on(j)) g += line(x[i], y[i], x[j], y[j], US, 3); });
  N.forEach((n, i) => {
    const w = n.leaf ? 58 : 136, h = n.leaf ? 26 : 54, me = on(i), ink = `fill:${me ? "#f1f5f8" : "#a9b8c6"};`;
    g += `<rect x="${x[i] - w / 2}" y="${y[i] - h / 2}" width="${w}" height="${h}" rx="6" fill="${n.leaf && me ? US : "#16212d"}" stroke="${me ? US : "#3b4f62"}" stroke-width="${me ? 1.8 : 1}"/>`;
    if (n.leaf) g += T(x[i], y[i] + 4, (n.value > 0 ? "+" : "\u2212") + Math.abs(n.value).toFixed(3), me ? "fill:#0e161f;font-weight:700;" : ink) + T(x[i], y[i] + 29, n.count.toLocaleString("en-US"), "fill:#7d90a2;font-size:11px;");
    else g += T(x[i], y[i] - 13, n.ask[0], ink) + T(x[i], y[i] + 2, n.ask[1], ink) + T(x[i], y[i] + 17, n.unit ? `above ${n.cut.toLocaleString("en-US").replace("-", "\u2212")} ${n.unit}?` : "second set?", ink + "font-weight:600;");
  });
  g += T((x[0] + x[1]) / 2 - 26, y[0] + 40, "no") + T((x[0] + x[8]) / 2 + 28, y[0] + 40, "yes") + T(120, 366, "Small numbers: storm scans", "fill:#7d90a2;") + T(120, 382, "that ended there while learning", "fill:#7d90a2;");
  $("#tree").innerHTML = g;
}
function halt(M) {
  const X = n => 50 + n * .62, Y = v => 260 - (v - .1) * 420, path = v => M.at.map((n, i) => X(n).toFixed(1) + "," + Y(v[i]).toFixed(1)).join(" "); let g = "";
  for (const v of [.1, .2, .3, .4, .5, .6]) g += line(50, Y(v), 546, Y(v), v > .1 ? GRID : OTHER) + text(42, Y(v) + 5, v.toFixed(1), 'text-anchor="end"');
  for (const n of [0, 200, 400, 600, 800]) g += text(X(n), 280, n, 'text-anchor="middle"');
  g += line(X(M.used), Y(.62), X(M.used), Y(.1), OTHER, 1.2, 'stroke-dasharray="4 4"') + text(X(M.used) + 7, Y(.62) + 8, "the model stops here");
  g += `<polyline points="${path(M.learned)}" fill="none" stroke="${OTHER}" stroke-width="2"/><polyline points="${path(M.unseen)}" fill="none" stroke="${US}" stroke-width="2.5"/>`;
  g += text(556, Y(M.unseen.at(-1)) - 3, "Storms on days", INK) + text(556, Y(M.unseen.at(-1)) + 14, "it never saw", INK) + text(556, Y(M.learned.at(-1)) - 3, "Storms it", "") + text(556, Y(M.learned.at(-1)) + 14, "learned from", "") + text(298, 298, "Trees added", 'text-anchor="middle"');
  M.at.forEach((n, i) => { if (n % 40 === 0) g += `<rect x="${X(n) - 12}" y="${Y(.63)}" width="24" height="${Y(.1) - Y(.63)}" fill="transparent" data-tip="${n} trees: error ${M.unseen[i].toFixed(3)} on unseen storms, ${M.learned[i].toFixed(3)} on learned ones"/>`; });
  $("#stop").innerHTML = g; hover($("#stop"));
}
fetch("data/method/method.json").then(r => r.json()).then(M => { tree(M); halt(M); });
learn(); caught(); live();
