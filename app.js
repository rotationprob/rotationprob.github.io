"use strict";
// Below the Beam: the map. White is our model; everything in color is NOAA data.
const $ = s => document.querySelector(s), KT = 1.94384;
const el = (t, a = {}, ...kids) => { const e = document.createElement(t); for (const k in a) k in e && k !== "style" ? e[k] = a[k] : e.setAttribute(k, a[k]); e.append(...kids); return e; };
const HOME = ["localhost", "127.0.0.1"].includes(location.hostname) ? "data/live/" : window.LIVE || "data/live/";   // online, the live answers come from their own place (live.js)
const LOCAL = HOME === "data/live/", OLD = LOCAL ? "data/archive/" : window.ARCHIVE;   // past days; only the computer that runs the model can work out new ones
const newest = () => { const n = Math.floor(Date.now() / 20000); return HOME + (HOME.startsWith("http") ? `now_${n % 16}.json?` : "now.json?") + n; };   // GitHub keeps a file for 300 s whatever follows the "?": 16 equal copies, one per 20 s, so none is asked for again before it has expired
const S = { mode: "live", ask: "v15.4", frame: null, at: 5, id: null, playing: 0, day: null, frames: new Map(), work: null, on: { radar: true, warnings: true, holes: true, tornadoes: false }, detail: {} };
const ASK = { v10: "rotation of 20 kt or more", "v15.4": "rotation of 30 kt or more", "v20.6": "rotation of 40 kt or more", "v25.7": "rotation of 50 kt or more", tor: "a tornado within 30 minutes" };
const val = (s, ask = S.ask) => ask === "tor" ? s.tor : s.v[ask];
const pct = p => p < .01 ? "<1%" : Math.round(100 * p) + "%";
const level = (p, ask = S.ask) => (ask === "tor" ? [.005, .02, .1] : [.01, .1, .4]).filter(c => p >= c).length;
const kt = v => Math.round(v * KT), ago = t => Math.max(0, Math.round((Date.now() - new Date(t)) / 60000));
const z = t => new Date(t).toISOString().slice(11, 16) + "Z";
const get = async (u, o) => { const r = await fetch(u, o); if (!r.ok) throw new Error(r.status + " " + u); return r.json(); };

// ------------------------------------------------------------------ map (Leaflet: plain images and lines, so it needs no graphics card)
const country = () => map.fitBounds([[25, -125.5], [49.3, -67]], { animate: false, ...(innerWidth < 760 ? { paddingTopLeft: [0, 130], paddingBottomRight: [0, 300] } : { paddingTopLeft: [330, 56], paddingBottomRight: [0, 56], maxZoom: 5 }) });
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const map = L.map("map", { zoomControl: false, attributionControl: false, minZoom: 3, maxZoom: 11, zoomSnap: .5, worldCopyJump: false }).setView([38.5, -96], 4.5);
L.control.attribution({ prefix: false }).addTo(map);
country();
["base", "holes", "radar", "lines", "names", "marks"].forEach((n, i) => { map.createPane(n).style.zIndex = 200 + 50 * i; if (n !== "marks" && n !== "lines") map.getPane(n).style.pointerEvents = "none"; });
map.attributionControl.addAttribution("Radar: NOAA via Iowa Environmental Mesonet. Map: Natural Earth");
const lines = L.canvas({ pane: "lines", padding: .3 }), group = () => L.layerGroup().addTo(map);
const G = { warnings: group(), beams: group(), tornadoes: L.layerGroup(), radars: group(), chips: group() };
let RAD = {};
// The background: land, lakes, states, interstates and, close up, counties. Drawn here from public data, so no map service is needed.
async function ground() {
  const B = await get("data/base.json"), c = L.canvas({ pane: "base", padding: .3 });
  const add = (P, o, r = c) => L.polyline(P, { renderer: r, interactive: false, smoothFactor: 1.2, ...o });
  L.polygon(B.land.map(x => [x]), { renderer: c, interactive: false, stroke: true, color: "#33475a", weight: 1, fillColor: "#16212d", fillOpacity: 1, smoothFactor: 1 }).addTo(map);
  L.polygon(B.lakes.map(x => [x]), { renderer: c, interactive: false, color: "#33475a", weight: .7, fillColor: "#0b131b", fillOpacity: 1 }).addTo(map);
  const roads = add(B.roads, { color: "#2f4152", weight: 1.3 }), counties = add([], { color: "#2a3949", weight: .7 }), fine = L.layerGroup([roads]);
  add(B.states, { color: "#5b7085", weight: 1 }, lines).addTo(map); add(B.borders, { color: "#8194a6", weight: 1.3 }, lines).addTo(map);
  let asked = false;
  const zoomed = () => {
    if (map.getZoom() >= 5.5) fine.addTo(map); else fine.remove();
    if (map.getZoom() >= 6.5) { counties.addTo(map); if (!asked) { asked = true; get("data/counties.json").then(C => counties.setLatLngs(C)); } } else counties.remove();
  };
  const names = L.layerGroup().addTo(map);
  const label = () => {                                      // biggest towns first, none overlapping
    names.clearLayers();
    const v = map.getBounds(), z = map.getZoom(), used = [], least = z < 4 ? 2e6 : z < 5 ? 9e5 : z < 6 ? 2.5e5 : z < 7 ? 6e4 : 0;
    for (const [n, y, x, pop] of B.towns) {
      if (pop < least || used.length > 60) break;
      if (!v.contains([y, x])) continue;
      const q = map.latLngToContainerPoint([y, x]), w = n.length * 3.6 + 8;
      if (used.some(u => Math.abs(u[0] - q.x) < u[2] + w && Math.abs(u[1] - q.y) < 22)) continue;
      used.push([q.x, q.y, w]);
      L.marker([y, x], { pane: "names", interactive: false, keyboard: false, icon: L.divIcon({ className: "town", iconSize: null, html: `<span>${n}</span>` }) }).addTo(names);
    }
  };
  map.on("zoomend", zoomed).on("moveend", label); zoomed(); label();
}
async function setup() {
  await ground();
  const b = await get("data/beam.json"), [[w, n], [e], [, s]] = b.corners;
  G.holes = L.imageOverlay("data/beam.png", [[s, w], [n, e]], { pane: "holes", opacity: .75 }).addTo(map);
  for (const [n, x, y] of await get("data/radars.json")) {
    RAD[n] = [y, x];
    L.circleMarker([y, x], { renderer: lines, radius: 2.5, stroke: false, fillColor: "#6fbfd6", fillOpacity: .8 }).bindTooltip(n, { direction: "top" }).addTo(G.radars);
  }
}

// ------------------------------------------------------------------ radar pictures: one layer for each moment, shown one at a time
// They come from the Iowa Environmental Mesonet. When it does not answer, live pictures come from NOAA's own map service, and a moment that failed is asked for again.
const tiles = new Map(), IEM = "https://iem.weather.im/", NOAA = "https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows";
let want = null, last = null, skip = 0;                      // the moment asked for, the one drawn, and until when the first source is left alone
function fetch_radar(key, path, ago) {                       // ago: minutes before now, only for live pictures
  if (tiles.has(key)) return;
  const o = { pane: "radar", opacity: 0, className: "echo" }, q = { ok: false, tries: 0, layer: null };
  const from = [() => L.tileLayer(`${IEM}${path}/{z}/{x}/{y}.png?v=${key}`, { ...o, maxNativeZoom: 9 })];
  if (ago !== undefined) from.push(() => L.tileLayer.wms(NOAA, { ...o, layers: "conus_bref_qcd", format: "image/png", transparent: true, tileSize: 512, ...(ago ? { time: new Date(Date.now() - ago * 60000).toISOString().slice(0, 19) + "Z" } : {}), v: key }));
  const ask = () => {
    if (tiles.get(key) !== q || q.ok) return;
    if (q.tries && from.length > 1 && q.source === 0) skip = Date.now() + 600000;
    q.tries++;
    q.source = from.length < 2 ? 0 : Date.now() < skip ? (q.tries % 4 ? 1 : 0) : (q.tries - 1) % 2;
    q.layer?.remove();
    const l = q.layer = from[q.source]();
    l.on("tileload", () => { if (q.layer === l && !q.ok) { q.ok = true; paint(); } });
    l.on("tileerror", e => { const i = e.tile, n = i.again = (i.again || 0) + 1; if (n < 4) setTimeout(() => { if (q.layer === l && i.isConnected) i.src = i.src.replace(/&again=\d+$/, "") + "&again=" + n; }, 4000 * n); });
    l.addTo(map); paint();
    clearTimeout(q.timer); q.timer = setTimeout(ask, q.tries < 3 ? 7000 : 20000);
  };
  tiles.set(key, q); ask();
}
function drop(k) { const q = tiles.get(k); clearTimeout(q.timer); q.layer.remove(); tiles.delete(k); }
function paint() {
  const w = tiles.get(want), alike = last && tiles.has(last) && (S.playing || (last[0] === "n" && want[0] === "n" && Math.abs(want.slice(1) - last.slice(1)) < 4));
  if (w?.ok) last = want;
  const show = w?.ok || alike ? last : null;                 // the picture before stays until the new one is there
  for (const [k, q] of tiles) q.layer?.setOpacity(k === show && S.on.radar ? .68 : 0);
  if (w?.ok && !S.playing) for (const k of [...tiles.keys()]) if (k !== want) drop(k);      // hidden pictures would be asked for again at every zoom
  $("#echo").textContent = S.on.radar && w && !w.ok && w.tries > 1 ? "Radar (not loading)" : "Radar";
}
function radar(key, path, ago) {
  want = key;
  if (S.on.radar) fetch_radar(key, path, ago);
  for (const k of [...tiles.keys()].slice(0, Math.max(0, tiles.size - (S.playing ? 7 : 2)))) if (k !== want && k !== last) drop(k);
  paint();
}
const back = n => (5 - n) * 10;                              // minutes before now, live loop (the radar service keeps 55 minutes)
function show_radar() {
  if (S.mode === "past") { const k = n => iso(n).replace(/\D/g, "").slice(0, 12), t = k(S.at), next = S.playing ? follow() : -1, path = t => "c/tile.py/1.0.0/ridge::USCOMP-N0Q-" + t;
    radar(t, path(t));
    if (next > 0 && S.on.radar) fetch_radar(k(next), path(k(next)));      // ready before it is shown
    return;
  }
  const five = Math.floor(Date.now() / 300000) - back(S.at) / 5;
  radar("n" + five, "cache/tile.py/1.0.0/nexrad-n0q-900913" + (back(S.at) ? `-m${String(back(S.at)).padStart(2, "0")}m` : ""), back(S.at));
}

// ------------------------------------------------------------------ warnings and tornado tracks
async function warnings() {
  let F = [];
  try {
    if (S.mode === "live") {
      const J = await get("https://api.weather.gov/alerts/active?event=Tornado%20Warning,Severe%20Thunderstorm%20Warning");
      F = J.features.filter(f => f.geometry).map(f => ({ type: "Feature", geometry: f.geometry, properties: { kind: f.properties.event === "Tornado Warning" ? "TO" : "SV" } }));
    } else {
      const t = S.frame.time, J = await get(`${IEM}geojson/sbw.geojson?ts=${t.slice(0, 16)}Z`);
      if (S.mode !== "past" || t !== S.frame.time) return;
      F = J.features.filter(f => ["TO", "SV"].includes(f.properties.phenomena) && f.properties.significance === "W").map(f => ({ type: "Feature", geometry: f.geometry, properties: { kind: f.properties.phenomena } }));
    }
  } catch (e) { return; }                                    // keep the last ones
  F.sort((a, b) => (a.properties.kind === "TO") - (b.properties.kind === "TO"));
  G.warnings.clearLayers();
  L.geoJSON(F, { interactive: false, style: f => ({ renderer: lines, fill: false, color: f.properties.kind === "TO" ? "#ff5a52" : "#ffd451", weight: f.properties.kind === "TO" ? 2.6 : 1.4 }) }).addTo(G.warnings);
}
let TOR = [];                                                // tornadoes of the day: [start, end, EF, lon, lat, lon, lat]
function tracks() {
  G.tornadoes.clearLayers();
  if (S.mode !== "past") return;
  const t = +new Date(iso(S.at)) / 1000;
  for (const [a, b, ef, x0, y0, x1, y1] of TOR) if (a < t + 3600 && b > t - 3600) L.polyline([[y0, x0], [y1, x1]], { renderer: lines, color: "#ff5a52", weight: x0 === x1 && y0 === y1 ? 7 : 4, opacity: a <= t + 300 && t - 300 <= b ? 1 : .4 }).bindTooltip(`Tornado, ${ef < 0 ? "not rated" : "EF" + ef}, ${z(a * 1000)} to ${z(b * 1000)}`).addTo(G.tornadoes);
}

// ------------------------------------------------------------------ storms
// A scan is some minutes old. The marker is moved along the storm's path to the moment of the radar picture.
function place(s) {
  const km = Math.min(1800, Math.max(0, (S.mode === "live" ? Date.now() : +new Date(S.frame.time)) - new Date(s.scan)) / 1000) / 1000;
  return [s.lat + s.move[1] * km / 111.2, s.lon + s.move[0] * km / (111.2 * Math.cos(s.lat * Math.PI / 180))];
}
function storms() {
  const all = [...S.frame.storms].sort((a, b) => val(b) - val(a));
  G.chips.clearLayers();
  for (const s of all) {
    const p = val(s), e = el("button", { className: `chip l${level(p)}${s.id === S.id ? " on" : ""}`, title: `${s.name}: ${pct(p)}` }, el("span", {}, pct(p)));
    e.setAttribute("aria-label", `${s.name}, ${pct(p)} chance of ${ASK[S.ask]}`);
    e.onclick = v => { v.stopPropagation(); open(s.id); };
    const m = L.marker(place(s), { pane: "marks", icon: L.divIcon({ html: e, className: "pin", iconSize: null }), zIndexOffset: Math.round(p * 1e5), keyboard: false }).addTo(G.chips);
    m.getElement().removeAttribute("tabindex");
  }
  $("#storms").replaceChildren(...all.map(s => {
    const p = val(s), far = s.close.km >= 80;
    const b = el("button", {}, el("span", { className: `pc l${level(p)}` }, pct(p)),
      el("span", {}, el("div", { className: "where" }, s.name), el("div", { className: "sub" }, far ? `Radar blind below ${s.beam.toFixed(1)} km` : `${s.close.radar} is ${s.close.km} km away`)), "");
    b.insertAdjacentHTML("beforeend", spark(s));
    if (s.id === S.id) b.setAttribute("aria-current", "true");
    b.onclick = () => open(s.id, true);
    return el("li", {}, b);
  }));
  const e = $("#empty");
  e.hidden = all.length > 0;
  if (S.frame.none) nothing(e);
  else if (!all.length) {
    e.replaceChildren(S.mode === "past" ? (S.frame.cells ? "No storm could be read from distant radars at this time." : "No storms strong enough at this time: the model needs an echo of 45 dBZ or more.") :
      S.frame.off ? "No live answers yet. The first round takes several minutes. " : S.mode === "live" && ago(S.frame.made) > 25 ? "The live model has stopped, so storms may be missing here. " : S.frame.cells ? "No storm could be read from distant radars just now. " : "No storms strong enough right now: the model needs an echo of 45 dBZ or more. ");
    if (S.mode === "live") { const b = el("button", {}, "See the outbreak of March 31, 2023"); b.onclick = () => go("past", FAMOUS); e.append(b); }
  }
  $("#asktext").textContent = "Chance of " + ASK[S.ask] + (S.ask === "tor" ? "" : " near the ground");
  document.querySelectorAll("[data-ask]").forEach(b => b.setAttribute("aria-pressed", b.dataset.ask === S.ask));
}
function spark(s) {
  const k = S.ask === "tor" ? 2 : 1, P = s.past.map(h => h[k]);
  if (P.length < 3 || Math.max(...P) < .01 || !["tor", "v15.4"].includes(S.ask)) return "<span></span>";
  const top = Math.max(S.ask === "tor" ? .05 : .2, ...P), x = i => 2 + i * 56 / (P.length - 1), y = p => 20 - 17 * p / top;
  return `<svg width="62" height="23" aria-hidden="true"><polyline points="${P.map((p, i) => x(i).toFixed(1) + "," + y(p).toFixed(1)).join(" ")}" fill="none" stroke="#a9b8c6" stroke-width="1.6"/><circle cx="${x(P.length - 1)}" cy="${y(P.at(-1))}" r="2.6" fill="#f1f5f8"/></svg>`;
}

// ------------------------------------------------------------------ one storm
const HY = h => 262 - 246 * Math.pow(Math.min(h, 11) / 11, .72), HX = v => 34 + Math.min(v * KT, 80) * 3.55;     // height (more room near the ground), speed
function column(s, d) {
  const T = d.tilts.filter(t => t.wind), C = d.column[d.radars[0].id] || [], low = T[0] || { h: s.beam, wide: 1 }, edge = Math.max(.15, low.h - low.wide / 2);
  const P = C.filter(c => c[0] >= Math.min(low.h - .3, 10)), beamC = "#6fbfd6";
  let g = `<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#34475a" stroke-width="1.6"/></pattern></defs>`;
  for (const t of T) g += `<rect x="34" width="288" y="${HY(t.h + t.wide / 2)}" height="${Math.max(2, HY(Math.max(.02, t.h - t.wide / 2)) - HY(t.h + t.wide / 2))}" fill="${beamC}" opacity=".07"/>`;
  g += `<rect x="34" width="288" y="${HY(edge)}" height="${HY(0) - HY(edge)}" fill="url(#hatch)"/>`;
  for (const h of [0, 1, 2, 4, 6, 8, 10]) g += `<text x="28" y="${HY(h) + 4}" text-anchor="end">${h}</text>`;
  for (const v of [0, 20, 40, 60, 80]) g += `<line x1="${34 + v * 3.55}" x2="${34 + v * 3.55}" y1="14" y2="262" stroke="#2a3a4a"/><text x="${34 + v * 3.55}" y="278" text-anchor="middle">${v}</text>`;
  g += `<line x1="34" x2="322" y1="262" y2="262" stroke="#7d90a2" stroke-width="1.5"/>`;
  if (P.length) g += `<polyline points="${P.map(c => HX(c[1]).toFixed(1) + "," + HY(c[0]).toFixed(1)).join(" ")}" fill="none" stroke="${beamC}" stroke-width="2.2" stroke-linejoin="round"/>` + P.map(c => `<circle cx="${HX(c[1])}" cy="${HY(c[0])}" r="3.4" fill="${beamC}"><title>${kt(c[1])} kt at ${c[0]} km</title></circle>`).join("");
  const y = HY(.55);
  g += `<line x1="${HX(s.low)}" x2="${HX(s.high)}" y1="${y}" y2="${y}" stroke="#f1f5f8" stroke-width="7" stroke-linecap="round" opacity=".38"/><circle cx="${HX(s.best)}" cy="${y}" r="6" fill="#f1f5f8" stroke="#0e161f" stroke-width="2"><title>Model: ${kt(s.best)} kt, likely ${kt(s.low)} to ${kt(s.high)}</title></circle>`;
  if (s.measured) { const x = HX(s.measured.vrot), y = HY(Math.max(.12, s.measured.h)); g += `<path d="M${x} ${y - 8}l8 8l-8 8l-8 -8z" fill="#f0b35a" stroke="#0e161f" stroke-width="2"><title>${s.measured.radar} measured ${kt(s.measured.vrot)} kt</title></path>`; }
  g += `<text x="318" y="${Math.min(HY(edge) - 6, HY(1.2))}" text-anchor="end" style="fill:#a9b8c6">${edge > .6 ? "nothing measured below here" : ""}</text>`;
  return `<svg viewBox="0 0 330 298" role="img" aria-label="Rotation at each height: measured aloft by ${d.radars[0].id}, estimated near the ground">${g}<text x="178" y="295" text-anchor="middle">Rotation (kt), by height above ground (km)</text></svg>`;
}
function key(s, d) {
  const dot = (c, t) => `<span style="white-space:nowrap"><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${c};margin-right:5px"></i>${t}</span>`;
  return `<p class="note" style="display:flex;flex-wrap:wrap;gap:3px 14px">${dot("#6fbfd6", `measured aloft by ${d.radars[0].id}`)}${dot("#f1f5f8", "our estimate, 80% range")}${s.measured ? dot("#f0b35a", `measured by ${s.measured.radar}, hidden from the model`) : ""}</p>`;
}
const row = (n, ...c) => `<tr><th scope="row">${n}</th>${c.map(x => `<td>${x}</td>`).join("")}</tr>`;

async function details() {
  const box = $("#detail"), s = S.frame?.storms.find(x => x.id === S.id);
  box.hidden = !s;
  beams(null);
  if (!s) return;
  const url = S.mode === "live" ? HOME + "storms/" + (HOME.startsWith("http") ? `${s.id}_${s.scan.replace(/\D/g, "")}.json` : `${s.id}.json`) : `${OLD}${S.day}/s/${s.k}.json`;
  let d = S.detail[url];
  if (!d) try { d = await get(url + (S.mode === "live" ? "?" + s.scan : "")); if (S.mode === "past") S.detail[url] = d; } catch (e) { box.replaceChildren(el("div", { className: "scroll" }, "The details of this storm are being updated. Try again in a moment.")); return; }
  if (S.id !== s.id) return;
  beams(s, d);
  const p = s.v["v15.4"], R = d.radars, near = s.close.km < 70, dir = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(Math.atan2(s.move[0], s.move[1]) / Math.PI * 4 + 8) % 8], spd = Math.round(Math.hypot(...s.move) * 2.237);
  const kinds = [["Supercell", s.kinds[0]], ["Line (QLCS)", s.kinds[1]], ["Ordinary", s.kinds[2]]], keep = box.querySelector(".scroll")?.scrollTop || 0, same = box.dataset.id === s.id;
  box.innerHTML = `<div class="scroll">
    <div class="head"><h2>${s.name}</h2><button id="shut">Close</button></div>
    <p class="sub">Scan ${z(s.scan)}${S.mode === "live" ? `, ${ago(s.scan)} min ago` : ""}. Moving ${dir} at ${spd} mph.</p>
    <div class="big"><b>${pct(p)}</b><p>chance of <strong>30 kt or more</strong> of rotation, about half a kilometer above ground. NWS training ties that speed to a tornado warning.</p></div>
    ${s.tor >= .1 ? `<p class="note look">Tornado chance ${pct(s.tor)}. In our test the model was too cautious up here: storms it gave more than 10% had a tornado about 76% of the time.</p>` : ""}
    <h3>What radar sees, and what it can't</h3>
    ${column(s, d)}${key(s, d)}
    ${near ? `<p class="note">${s.close.radar} is only ${s.close.km} km away and sees lower than this model does. Trust it first. The model ignores radars within 70 km.</p>` : s.close.km >= 80 ? `<p class="note">This is a radar hole: the nearest radar, ${s.close.radar}, is ${s.close.km} km away.</p>` : ""}
    <h3>Chances</h3>
    <table><tbody>
      ${row("20 kt or more", `<b>${pct(s.v.v10)}</b>`)}${row("30 kt or more", `<b>${pct(s.v["v15.4"])}</b>`)}${row("40 kt or more", `<b>${pct(s.v["v20.6"])}</b>`)}${row("50 kt or more", `<b>${pct(s.v["v25.7"])}</b>`)}
      ${row("Tornado on the ground now", `<b>${pct(s.tor_now)}</b>`)}${row("Tornado within 30 minutes", `<b>${pct(s.tor)}</b>`)}
      ${row("Radar numbers for a PDS warning", `<b>${pct(s.level[1])}</b>`)}
    </tbody></table>
    ${S.frame.noaa_ok === false ? `<p class="note">NOAA's own tool, ProbSevere, had no wind shear data at this time, so its tornado chance is left out.</p>` : s.noaa ? `<p class="note">NOAA's own tool, ProbSevere, gives this storm a ${s.noaa.tor < 1 ? "<1" : s.noaa.tor}% chance of a tornado in the next hour. It uses every radar, close ones too.</p>` : ""}
    ${s.past.length > 1 ? `<h3>Last ${Math.round((new Date(s.scan) - new Date(s.past[0][0])) / 60000)} minutes</h3>${trend(s)}` : ""}
    <h3>What the model looked at</h3>
    <div class="scope"><canvas width="392" height="392" aria-label="Radar picture of the storm"></canvas><div>
      <div class="speeds" role="group" aria-label="Field"><button data-f="wind" aria-pressed="true">Wind</button><button data-f="echo" aria-pressed="false">Echo</button></div>
      <label class="note" style="display:block;margin:0" id="tilt"></label><input type="range" min="0" value="0" aria-label="Height of the picture"></div></div>
    <p class="note">Wind relative to the storm: green toward ${R[0].id}, red away. Bright green beside bright red is rotation. North is up, 30 km across.</p>
    <h3>Storm type and air</h3>
    <table><tbody>${kinds.map(k => row(k[0], pct(k[1]))).join("")}
      ${row("Helicity, lowest 500 m", `${d.air.srh500 ?? "–"} m²/s²`)}${row("Wind shear, 0–6 km", d.air.shear6 == null ? "–" : kt(d.air.shear6) + " kt")}${row("Instability (MLCAPE)", `${d.air.mlcape ?? "–"} J/kg`)}${row("Tornado parameter (STP)", d.air.stp ?? "–")}</tbody></table>
    <h3>Radars used</h3>
    <table><thead><tr><th></th><th>Distance</th><th>Lowest beam</th><th>Rotation there</th></tr></thead><tbody>${R.map(r => row(r.id, r.km + " km", r.low + " km up", r.vrot == null ? "–" : kt(r.vrot) + " kt")).join("")}</tbody></table></div>`;
  box.dataset.id = s.id;
  if (same) box.querySelector(".scroll").scrollTop = keep;
  $("#shut").onclick = () => open(null);
  scope(box, d);
}
function trend(s) {
  const P = s.past, t0 = +new Date(P[0][0]), t1 = +new Date(P.at(-1)[0]), top = Math.max(.2, ...P.map(h => h[1])), X = t => 34 + 288 * (new Date(t) - t0) / Math.max(1, t1 - t0), Y = p => 92 - 78 * p / top;
  return `<svg viewBox="0 0 330 112" role="img" aria-label="Chance of 30 kt or more over time"><line x1="34" x2="322" y1="${Y(0)}" y2="${Y(0)}" stroke="#2a3a4a"/><line x1="34" x2="322" y1="${Y(top)}" y2="${Y(top)}" stroke="#2a3a4a"/><text x="28" y="${Y(0) + 4}" text-anchor="end">0</text><text x="28" y="${Y(top) + 4}" text-anchor="end">${pct(top)}</text>
    <polyline points="${P.map(h => X(h[0]).toFixed(1) + "," + Y(h[1]).toFixed(1)).join(" ")}" fill="none" stroke="#f1f5f8" stroke-width="2"/>${P.map(h => `<circle cx="${X(h[0])}" cy="${Y(h[1])}" r="3.2" fill="#f1f5f8"><title>${z(h[0])}: ${pct(h[1])}</title></circle>`).join("")}<text x="34" y="109">${z(P[0][0])}</text><text x="322" y="109" text-anchor="end">${z(P.at(-1)[0])}</text></svg><p class="note">Chance of 30 kt or more, scan by scan.</p>`;
}

const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
function hue(stops, v) { for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])); return stops.at(-1)[1]; }
const WIND = [[-40, [150, 255, 190]], [-20, [22, 178, 84]], [-4, [22, 62, 44]], [0, [44, 46, 50]], [4, [74, 34, 34]], [20, [214, 48, 44]], [40, [255, 176, 160]]];
const ECHO = [[0, [16, 24, 34]], [18, [30, 62, 88]], [30, [38, 128, 120]], [40, [226, 204, 84]], [50, [232, 120, 44]], [60, [214, 40, 56]], [70, [236, 150, 226]]];
function scope(box, d) {
  const T = d.tilts.filter(t => t.wind), c = box.querySelector("canvas"), x = c.getContext("2d"), r = box.querySelector(".scope input"), B = [...box.querySelectorAll("[data-f]")];
  r.max = T.length - 1; let f = "wind";
  const draw = () => {
    const t = T[r.value], b = bytes(t[f]), n = 60, im = new ImageData(n, n);
    for (let i = 0; i < n * n; i++) { const o = 4 * ((n - 1 - Math.floor(i / n)) * n + i % n), v = b[i]; if (v === 255) continue; const q = f === "wind" ? hue(WIND, v / 2 - 63.5) : hue(ECHO, v / 2 - 32); im.data.set([...q, 255], o); }
    const k = new OffscreenCanvas(n, n); k.getContext("2d").putImageData(im, 0, 0);
    x.resetTransform(); x.clearRect(0, 0, 392, 392); x.translate(196, 196); x.rotate(t.az * Math.PI / 180); x.imageSmoothingEnabled = false; x.drawImage(k, -196, -196, 392, 392);
    x.resetTransform(); x.strokeStyle = "rgba(241,245,248,.7)"; x.lineWidth = 2; x.setLineDash([7, 6]); x.beginPath(); x.arc(196, 196, 7 / 30 * 392, 0, 7); x.stroke();
    $("#tilt").textContent = `${t.h.toFixed(1)} km above ground, ${t.radar}`;
    B.forEach(e => e.setAttribute("aria-pressed", e.dataset.f === f));
  };
  if (!T.length) return;
  r.oninput = draw; B.forEach(e => e.onclick = () => { f = e.dataset.f; draw(); }); draw();
}
function beams(s, d) {
  G.beams.clearLayers();
  if (s) for (const q of d.radars) if (RAD[q.id]) L.polyline([RAD[q.id], place(s)], { renderer: lines, interactive: false, color: "#6fbfd6", weight: 1.5, dashArray: "5 5" }).addTo(G.beams);
}
function open(id, fly) {
  S.id = id;
  const s = S.frame.storms.find(x => x.id === id);
  if (s && fly) {
    const q = Math.max(map.getZoom(), 7), c = map.project(place(s), q).add(innerWidth < 760 ? [0, innerHeight * .2] : [30, 0]);   // the panel must not cover the storm
    map.flyTo(map.unproject(c, q), q, { duration: .7, animate: !calm });
  }
  storms(); details(); mark();
}

// ------------------------------------------------------------------ archive: any moment since July 2018. A day runs from 12Z to 12Z, in steps of 10 minutes.
const FAMOUS = { day: "20230331", time: "2330" }, FIRST = "20180713";
const dash = d => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, plain = d => new Date(d).toISOString().slice(0, 10).replace(/-/g, "");
const start = d => +new Date(dash(d) + "T12:00:00Z"), iso = (n, d = S.day) => new Date(start(d) + n * 600000).toISOString().slice(0, 19) + "Z";
const at = t => Math.round((new Date(t) - start(S.day)) / 600000), first = () => [...S.frames.keys()][0];
const last_day = () => plain(Date.now() - 86400000 / 2 - 7200000);
const follow = () => { if (!S.frames.size) return S.at < 143 ? S.at + 1 : -1; for (const t of S.frames.keys()) if (at(t) > S.at) return at(t); return -1; };      // what Play shows next
let KNOWN = { days: {} }, SEEN = { days: {} };              // days with chances; days with tornado reports
const TORS = {};                                             // reports by year
async function open_day(want, k) {
  const me = turn;
  let { day, time } = want;
  if (!/^20\d{6}$/.test(day) || isNaN(start(day)) || day < FIRST || day > last_day()) ({ day, time } = FAMOUS);
  const fresh = S.day !== day;
  S.day = day; S.frames = new Map(); TOR = []; S.id = null; S.last = { day, time };
  $("#date").textContent = new Date(start(day)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  $("#before").disabled = day <= FIRST; $("#after").disabled = day >= last_day();
  const Y = day.slice(0, 4);
  await Promise.all([
    get(OLD + "index.json?" + Math.floor(Date.now() / 60000)).then(J => KNOWN = J).catch(() => {}),
    SEEN.until || get("data/tornadoes/days.json").then(J => SEEN = J).catch(() => {}),
    TORS[Y] || get(`data/tornadoes/${Y}.json`).then(J => TORS[Y] = J).catch(() => {})]);
  if (me !== turn || S.day !== day) return;
  if (KNOWN.days[day]) try { await load(day); } catch (e) { }
  if (me !== turn || S.day !== day) return;
  TOR = TORS[Y]?.[day] || [];
  const hhmm = t => at(iso(((+t.slice(0, 2) + 12) % 24) * 6 + Math.floor(+t.slice(2) / 10)));
  const n = /^\d{4}$/.test(time || "") ? hhmm(time) : S.frames.size ? at(best()) : busiest();
  if (k) S.id = S.frames.get(iso(n))?.storms.find(s => s.k === k || s.id === k)?.id || null;
  strip(); await step(Math.max(0, Math.min(143, n)));
  if (fresh || k) look();
  progress();
  if (!$("#calendar").hidden) calendar();
}
async function load(day) {                                   // all moments worked out for the day, with the history of every storm
  const J = await get(`${OLD}${day}/day.json?${(KNOWN.days[day] || []).length}_${Math.floor(Date.now() / (LOCAL ? 3000 : 300000))}`), H = {};
  if (S.day !== day) return;
  for (const f of J.frames) for (const s of f.storms) { (H[s.id] ||= []).push([s.scan, s.v["v15.4"], s.tor, s.best, s.measured?.vrot ?? null]); s.past = H[s.id].slice(-24); }
  S.frames = new Map(J.frames.map(f => [f.time, f]));
}
const best = () => [...S.frames.values()].reduce((a, f) => Math.max(0, ...f.storms.map(s => s.v["v15.4"])) > Math.max(0, ...a.storms.map(s => s.v["v15.4"])) ? f : a).time;
const counts = () => { const c = Array(144).fill(0); for (const x of TOR) for (let i = Math.max(0, Math.floor(at0(x[0]))); i <= Math.min(143, at0(x[1])); i++) c[i]++; return c; };
const at0 = t => (t * 1000 - start(S.day)) / 600000;
function busiest() { const c = counts(); return Math.max(...c) ? c.indexOf(Math.max(...c)) : 66; }      // no reports: 23Z
function look() {                                            // where the action was
  const s = S.frame.storms.find(x => x.id === S.id), t = +new Date(iso(S.at)) / 1000, T = TOR.filter(x => x[0] < t + 5400 && x[1] > t - 5400);
  const P = s ? [place(s)] : [...S.frame.storms.filter(x => val(x) >= .1).map(place), ...T.map(x => [x[4], x[3]])];
  if (!P.length) return country();
  const cut = i => { const v = P.map(p => p[i]).sort((a, b) => a - b), n = Math.floor(v.length / 12); return [v[n], v.at(-1 - n)]; }, [y, x] = [cut(0), cut(1)];      // without the few that lie far from the rest
  map.fitBounds(L.latLngBounds([y[0], x[0]], [y[1], x[1]]).pad(.12), { maxZoom: 7, animate: false, ...(innerWidth < 760 ? { paddingTopLeft: [0, 120], paddingBottomRight: [0, 300] } : { paddingTopLeft: [340, 60], paddingBottomRight: [s ? 390 : 20, 60] }) });
}
function strip() {                                           // above the slider: red bars, tornadoes on the ground; white dots, moments with chances
  const e = $("#marks"), w = 288, c = counts(), top = Math.max(4, ...c);
  e.toggleAttribute("hidden", false); e.setAttribute("viewBox", `0 0 ${w} 18`); e.setAttribute("preserveAspectRatio", "none");
  e.innerHTML = c.map((n, i) => n ? `<rect x="${i * 2}" width="1.6" y="${12 - 12 * n / top}" height="${12 * n / top}" fill="#ff5a52" opacity=".85"/>` : "").join("") + [...S.frames.keys()].map(t => `<rect x="${at(t) * 2 - .2}" y="14" width="2" height="3" fill="#f1f5f8"/>`).join("");
}
function nothing(e) {                                        // this moment has not been worked out
  const kids = [], W = S.work, me = iso(S.at).replace(/\D/g, "").slice(0, 12).replace(/^(.{8})/, "$1_"), b = (t, f, c = "") => { const x = el("button", { className: c }, t); x.onclick = f; kids.push(x); };
  const near = [...S.frames.keys()].sort((a, b) => Math.abs(at(a) - S.at) - Math.abs(at(b) - S.at))[0];
  const mine = W && (W.moment === me || W.waiting.includes(me)), stale = W && !W.running;
  if (mine && LOCAL) {
    const n = W.waiting.filter(x => x !== W.moment).length;
    kids.push(el("p", {}, stale ? "This moment is in line, but the model is not running on this computer. Start it with web/start.sh." : W.moment === me ? `The model is reading this moment: ${W.done} of ${W.of} storms.` : `In line. ${W.moment ? `The model is at ${W.moment.slice(9, 11)}:${W.moment.slice(11)}Z now, ` : "The model starts after its live round, "}${n} ${n === 1 ? "moment" : "moments"} waiting.`));
    b("Stop", () => request({ clear: true }));
  } else {
    kids.push(el("p", {}, S.frames.size ? `The model has not been run for ${z(iso(S.at))}.` : "The model has not been run for this day yet. Radar, warnings and tornado reports are shown."));
    if (LOCAL) {
      const hour = [...Array(7)].map((_, i) => S.at - 3 + i).filter(i => i >= 0 && i < 144 && !S.frames.has(iso(i))).map(i => iso(i).replace(/\D/g, "").slice(0, 12).replace(/^(.{8})/, "$1_"));
      b(`Run it for ${z(iso(S.at))}`, () => request({ moments: [me] }), "do");
      b("Run it for the hour around it", () => request({ moments: [me, ...hour.filter(x => x !== me)] }), "do");
      kids.push(el("p", { className: "sub" }, "One moment takes about 3 minutes on a fast connection, longer on a slow one."));
    }
    if (near) b(`Go to ${z(near)}, which has chances`, () => step(at(near)));
    else {
      const D = Object.keys(KNOWN.days).filter(d => KNOWN.days[d].length).sort().reverse();
      if (D.length) kids.push(el("p", {}, "Days with chances:"));
      for (const d of D.slice(0, 12)) b(new Date(start(d)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }), () => open_day({ day: d }));
    }
  }
  e.replaceChildren(...kids);
}
async function request(q) {
  let J = {};
  try { const r = await fetch("ask", { method: "POST", headers: { "X-Below-Beam": "1" }, body: JSON.stringify(q) }); J = await r.json(); } catch (e) { J = { error: "The site's server did not answer. Start it again with web/start.sh." }; }
  if (J.error) { $("#empty").append(el("p", { className: "note" }, J.error)); return; }
  S.work = { moment: null, done: 0, of: 0, ...(S.work || {}), ...J };
  if (!J.waiting.includes(S.work.moment)) S.work.moment = null;
  storms();
}
async function progress() {                                  // on the computer that runs the model: how far is it, and is there anything new
  if (!LOCAL || S.mode !== "past" || !S.day) return;
  const day = S.day, was = S.work;
  const [J1, W] = await Promise.all([get("ask").catch(() => null), get("data/archive/work.json?" + Date.now()).catch(() => ({ moment: null, done: 0, of: 0 }))]);
  if (!J1) return;
  S.work = { ...W, ...J1 }; if (!J1.waiting.includes(W.moment)) S.work.moment = null;      // what the engine wrote last, if it is still at it
  if (S.mode !== "past" || S.day !== day) return;
  const J = await get(OLD + "index.json?" + Date.now()).catch(() => KNOWN), more = (J.days[day] || []).length !== S.frames.size;
  KNOWN = J;
  if (more) { await load(day).catch(() => {}); if (S.mode !== "past" || S.day !== day) return; strip(); if (S.frame?.none && S.frames.has(iso(S.at))) return step(S.at); }
  if (S.frame?.none && JSON.stringify(was) !== JSON.stringify(S.work)) storms();
}
setInterval(progress, 6000);

// the calendar: red for days with tornado reports, a white dot for days with chances
let month = null;
function shut() { $("#calendar").hidden = true; $("#date").setAttribute("aria-expanded", "false"); $(".list").classList.remove("picking"); }
$("#date").onclick = () => { if (!$("#calendar").hidden) return shut(); month = S.day.slice(0, 6); $("#calendar").hidden = false; $("#date").setAttribute("aria-expanded", "true"); $(".list").classList.add("picking"); calendar(); };
$("#before").onclick = () => open_day({ day: plain(start(S.day) - 86400000) });
$("#after").onclick = () => open_day({ day: plain(start(S.day) + 86400000) });
function calendar() {
  const y = +month.slice(0, 4), m = +month.slice(4), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), last = last_day();
  const turn_to = d => { month = plain(Date.UTC(y, m - 1 + d, 1)).slice(0, 6); month = month < FIRST.slice(0, 6) ? FIRST.slice(0, 6) : month > last.slice(0, 6) ? last.slice(0, 6) : month; calendar(); };
  const nav = (t, l, d, off) => { const b = el("button", { disabled: off }, t); b.setAttribute("aria-label", l); b.onclick = () => turn_to(d); return b; };
  const mm = el("select"), yy = el("select"); mm.setAttribute("aria-label", "Month"); yy.setAttribute("aria-label", "Year");
  for (let i = 1; i < 13; i++) mm.append(new Option(new Date(Date.UTC(2020, i - 1, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }), i, false, i === m));
  for (let i = +FIRST.slice(0, 4); i <= +last.slice(0, 4); i++) yy.append(new Option(i, i, false, i === y));
  mm.onchange = () => turn_to(mm.value - m); yy.onchange = () => turn_to(12 * (yy.value - y));
  const cells = el("div", { className: "days" }, ...["S", "M", "T", "W", "T", "F", "S"].map(x => el("i", {}, x)), ...Array(lead).fill(0).map(() => el("b")));
  for (let i = 1; i <= n; i++) {
    const d = month + String(i).padStart(2, "0"), [c, ef] = SEEN.days[d] || [0, -1], has = KNOWN.days[d]?.length, b = el("button", { className: `t${c > 39 ? 4 : c > 14 ? 3 : c > 4 ? 2 : c ? 1 : 0}${has ? " has" : ""}`, disabled: d < FIRST || d > last }, String(i));
    const say = `${c ? `${c} ${c === 1 ? "tornado" : "tornadoes"}${ef >= 0 ? `, strongest EF${ef}` : ""}` : d > SEEN.until ? "no tornado records yet" : "no tornado reports"}${has ? ", has chances" : ""}`;
    b.title = say; b.setAttribute("aria-label", `${i}: ${say}`); if (d === S.day) b.setAttribute("aria-current", "date");
    b.onclick = () => { shut(); open_day({ day: d }); };
    cells.append(b);
  }
  const big = Object.entries(SEEN.days).filter(x => x[0].startsWith(String(y))).sort((a, b) => b[1][0] - a[1][0]).slice(0, 6);
  $("#calendar").replaceChildren(el("div", { className: "month" }, nav("\u2039", "Month before", -1, month <= FIRST.slice(0, 6)), mm, yy, nav("\u203a", "Month after", 1, month >= last.slice(0, 6))), cells,
    el("p", { className: "sub key" }, el("i", { className: "t1" }), el("i", { className: "t2" }), el("i", { className: "t3" }), el("i", { className: "t4" }), " more tornadoes", el("i", { className: "dot" }), " chances ready"),
    el("h3", {}, `Most tornadoes in ${y}`), el("ol", { className: "big-days" }, ...big.map(([d, [c]]) => { const b = el("button", { className: KNOWN.days[d]?.length ? "has" : "" }, el("span", {}, new Date(start(d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })), el("span", { className: "sub" }, `${c} tornadoes`)); b.onclick = () => { shut(); open_day({ day: d }); }; return el("li", {}, b); })));
}

// ------------------------------------------------------------------ time
function status() {
  const p = $("#status"), F = S.frame;
  p.className = "";
  if (!F) { p.textContent = "Loading"; return; }
  if (S.mode === "past") { p.textContent = F.none ? "" : `${F.storms.length} ${F.storms.length === 1 ? "storm" : "storms"} at ${z(F.time)}. The model version used here never learned from this day.`; return; }
  if (F.off) { p.className = "old"; p.textContent = "Waiting for the live model."; return; }
  const m = ago(F.made);
  if (m > 25) { p.className = "old"; p.textContent = `Not updating. The last round was ${m > 119 ? Math.round(m / 60) + " hours" : m + " minutes"} ago.`; }
  else p.textContent = `${F.storms.length} ${F.storms.length === 1 ? "storm" : "storms"}, updated ${m < 1 ? "just now" : m + " min ago"}.`;
}
function clock() {
  const o = $("#clock");
  if (S.mode === "past") o.textContent = new Date(iso(S.at)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) + ", " + z(iso(S.at));
  else o.textContent = back(S.at) ? `Radar ${back(S.at)} min ago` : "Radar now";
}
async function step(n) {
  S.at = n; $("#time").value = n;
  if (S.mode === "past") { S.frame = S.frames.get(iso(n)) || { none: true, time: iso(n), storms: [] }; storms(); tracks(); warnings(); status(); details(); }
  show_radar(); clock(); mark();
}
$("#time").oninput = e => { stop(); step(+e.target.value); };
const stop = () => { clearInterval(S.playing); S.playing = 0; $("#play").textContent = "Play"; if (want) paint(); };
$("#play").onclick = () => {
  if (S.playing) return stop();
  $("#play").textContent = "Pause";
  if (S.mode === "past") { if (follow() < 0) step(S.frames.size ? at(first()) : 0); }
  else if (S.at >= 5) step(0);
  S.playing = setInterval(() => { if (S.mode === "live") return step(S.at >= 5 ? 0 : S.at + 1); const n = follow(); n < 0 ? stop() : step(n); }, S.mode === "past" && S.frames.size ? 1800 : 700);
};
const mark = () => history.replaceState(null, "", "#" + (S.mode === "past" ? ["archive", S.day && dash(S.day), iso(S.at).slice(11, 16).replace(":", ""), S.frame?.storms.find(s => s.id === S.id)?.k || ""] : ["live", S.id || ""]).join("/").replace(/\/+$/, ""));

async function live() {
  if (S.mode !== "live") return;
  try { const F = await get(newest()); if (S.mode !== "live") return; const fresh = !S.frame || S.frame.made !== F.made; S.frame = F; storms(); if (fresh && S.id) details(); }
  catch (e) { if (S.mode !== "live") return; if (!S.frame) S.frame = { off: true, time: new Date(0), made: new Date(0), cells: 0, storms: [] }, storms(); }
  status();
}
let turn = 0;                                                // a newer click wins over one still loading
async function go(mode, at, id) {
  const me = ++turn;
  stop(); shut(); S.mode = mode; S.id = id || null; S.frame = null; $("#detail").hidden = true;
  $("#live").setAttribute("aria-pressed", mode === "live"); $("#past").setAttribute("aria-pressed", mode === "past");
  document.body.classList.toggle("archive", mode === "past");
  $("#tracks").hidden = $("#when").hidden = mode === "live";
  $("#play").setAttribute("aria-label", mode === "past" ? "Play the day" : "Play radar loop");
  if (mode === "live") {
    $("#marks").toggleAttribute("hidden", true);
    S.at = 5; $("#time").max = 5; $("#time").value = 5; await live(); if (me !== turn) return; show_radar(); clock(); tracks(); warnings();
    if (id) details(); else $("#detail").hidden = true;
    country(); mark();
  } else {
    $("#time").max = 143;
    await open_day(at || S.last || FAMOUS, id);
  }
}

$("#live").onclick = () => go("live"); $("#past").onclick = () => S.mode !== "past" && go("past");
document.querySelectorAll("[data-ask]").forEach(b => b.onclick = () => { S.ask = b.dataset.ask; storms(); });
document.querySelectorAll("[data-layer]").forEach(c => c.onchange = () => {
  S.on[c.dataset.layer] = c.checked;
  if (c.dataset.layer === "radar") show_radar(); else c.checked ? G[c.dataset.layer].addTo(map) : G[c.dataset.layer].remove();
});
map.on("click", () => S.id && open(null));
addEventListener("keydown", e => { if (e.key === "Escape" && S.id) open(null); });

function arrive() {                                          // what the address asks for; mark() writes it without coming back here
  const [m, a, b, c] = location.hash.slice(1).split("/");
  if (m === "archive") go("past", { day: (a || "").replace(/\D/g, ""), time: b }, c);
  else if (m === "replay") go("past", { ...FAMOUS, time: iso(69 + (+a || 0), FAMOUS.day).slice(11, 16).replace(":", "") });      // links to the first version of the site
  else go("live", undefined, a);
}
setup().then(() => { if (!turn) arrive(); }).finally(() => {
  addEventListener("hashchange", arrive);
  setInterval(live, 30000); setInterval(() => S.mode === "live" && warnings(), 60000);
  setInterval(() => { if (S.mode === "live" && !S.playing && S.at === 5) show_radar(); }, 60000);
});
