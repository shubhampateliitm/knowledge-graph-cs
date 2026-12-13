/* Down the Stack — architecture diagrams (patterns and system designs). Data comes from tools/arch.py.
   One notation everywhere: tiers are horizontal bands in a fixed order (Clients, Edge, Services, Messaging, Data,
   Outside systems), each kind of component has one icon and the colour of its tier, and arrows run at right angles.
   The diagram opens as an overview (every step numbered on its arrow, the full list below), then the reader walks
   through the steps at their own pace: each step lights up only the parts it uses.
     DTSArch.mount(host, diagram, {title})  -> player {root, go(k), destroy()}
     DTSArch.svg(diagram)                   -> static overview <svg> markup (no controls) */
(function(){
"use strict";
const NS = "http://www.w3.org/2000/svg";
const esc = s => String(s==null?"":s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const r1 = v => Math.round(v*10)/10;
const reduced = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
const MIN_SCALE = 0.62;          // below this the text gets too small: the diagram scrolls sideways instead
let uid = 0;

/* ---------------- icons: 20x20, stroked in the tier colour ---------------- */
const ICONS = {
  client: '<rect x="2.5" y="3" width="15" height="10.5" rx="1.8"/><path d="M7 17.5h6M10 13.5v4"/>',
  phone: '<rect x="6" y="2" width="8" height="16" rx="2"/><path d="M9 15h2"/>',
  user: '<circle cx="10" cy="6.8" r="3.2"/><path d="M3.8 18c0-3.6 2.8-5.6 6.2-5.6s6.2 2 6.2 5.6"/>',
  lb: '<circle cx="10" cy="4" r="2"/><circle cx="4" cy="16" r="2"/><circle cx="16" cy="16" r="2"/><path d="M10 6v4M10 10l-5 4.4M10 10l5 4.4M10 10v4"/>',
  gateway: '<rect x="3" y="3" width="14" height="14" rx="3"/><path d="M6.5 10h7M11 7l3 3-3 3"/>',
  cdn: '<circle cx="10" cy="10" r="7"/><ellipse cx="10" cy="10" rx="3" ry="7"/><path d="M3 10h14"/>',
  dns: '<path d="M10 2v16M10 4h5.5l2 2-2 2H10M10 10H4.5l-2 2 2 2H10"/>',
  svc: '<rect x="3" y="3" width="14" height="6" rx="1.5"/><rect x="3" y="11" width="14" height="6" rx="1.5"/><path d="M6 6h.01M6 14h.01"/>',
  worker: '<circle cx="10" cy="10" r="3"/><path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M4.7 4.7l2.1 2.1M13.2 13.2l2.1 2.1M4.7 15.3l2.1-2.1M13.2 6.8l2.1-2.1"/>',
  model: '<circle cx="4" cy="6" r="1.7"/><circle cx="4" cy="14" r="1.7"/><circle cx="10" cy="10" r="1.7"/><circle cx="16" cy="6" r="1.7"/><circle cx="16" cy="14" r="1.7"/><path d="M5.6 6.7l2.8 2.6M5.6 13.3l2.8-2.6M11.6 9.3l2.8-2.6M11.6 10.7l2.8 2.6"/>',
  note: '<path d="M5 2h7l4 4v12H5zM12 2v4h4M7.5 10h6M7.5 13.5h6"/>',
  queue: '<rect x="2" y="6" width="16" height="8" rx="1.5"/><path d="M6 6v8M10 6v8M14 6v8"/>',
  log: '<rect x="1.5" y="6" width="13" height="8" rx="1.2"/><path d="M4.8 6v8M8.1 6v8M11.4 6v8M15.5 10h3M17 8.5l1.5 1.5-1.5 1.5"/>',
  db: '<ellipse cx="10" cy="4.8" rx="6" ry="2.4"/><path d="M4 4.8v10.4c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4V4.8M4 10c0 1.3 2.7 2.4 6 2.4s6-1.1 6-2.4"/>',
  store: '<path d="M3 6.2l2 11.3h10l2-11.3"/><ellipse cx="10" cy="6.2" rx="7" ry="2.2"/>',
  cache: '<path d="M11.2 2L4 11.2h5.4L8.5 18 16 8.4h-5.4z"/>',
  lake: '<ellipse cx="10" cy="4.8" rx="7" ry="2.2"/><path d="M3 4.8v9.6c0 1.2 3.1 2.2 7 2.2s7-1 7-2.2V4.8M5.2 10.6c1.6-1.3 3.2-1.3 4.8 0s3.2 1.3 4.8 0"/>',
  search: '<circle cx="8.5" cy="8.5" r="5"/><path d="M12.3 12.3l5 5"/>',
  ext: '<path d="M6 15.5h9a3 3 0 0 0 .3-6 4.6 4.6 0 0 0-8.8-1.3A3.6 3.6 0 0 0 6 15.5z"/>',
};
const TIER_OF = {client:"client", phone:"client", user:"client", lb:"edge", gateway:"edge", cdn:"edge", dns:"edge",
  svc:"svc", worker:"svc", model:"svc", note:"svc", queue:"async", log:"async", db:"data", store:"data", cache:"data",
  lake:"data", search:"data", ext:"ext"};

/* ---------------- text fitting ---------------- */
let c2d = null;
function tw(t, size, weight, mono){
  if(c2d===null){ try{ c2d = document.createElement("canvas").getContext("2d") || false; }catch(e){ c2d = false; } }
  if(!c2d) return String(t).length*size*(mono?.6:.55);
  let fam = "";
  try{ fam = getComputedStyle(document.documentElement).getPropertyValue(mono?"--font-mono":"--font-body").trim(); }catch(e){}
  c2d.font = `${weight||400} ${size}px ${fam || (mono?"ui-monospace, monospace":"system-ui, sans-serif")}`;
  return c2d.measureText(String(t)).width;
}
// label and sub line inside a node: shrink the label to 11.5 px, then wrap it to two lines, then drop the sub line's tail
function fitNode(label, sub, maxW){
  for(const L of [15, 14, 13.5]){ if(tw(label, L, 600) <= maxW) return {L, ll:[label], sl:sub?clip(sub, 12, maxW):[]}; }
  const words = label.split(/\s+/); let a = "", lines = null;
  for(let i=1; i<words.length; i++){ const x = words.slice(0,i).join(" "), y = words.slice(i).join(" ");
    if(tw(x, 13.5, 600) <= maxW && tw(y, 13.5, 600) <= maxW){ lines = [x, y]; break; } a = x; }
  if(lines) return {L:13.5, ll:lines, sl:sub?clip(sub, 11.5, maxW):[]};
  return {L:12.5, ll:clip(label, 12.5, maxW, 600), sl:sub?clip(sub, 11.5, maxW):[]};
}
function clip(t, size, maxW, w){ t = String(t); if(tw(t, size, w) <= maxW) return [t];
  while(t.length > 3 && tw(t+"…", size, w) > maxW) t = t.slice(0,-1); return [t.trimEnd()+"…"]; }

/* ---------------- geometry ---------------- */
function pts(e){ const p = e[3], o = []; for(let i=0; i<p.length; i+=2) o.push([p[i], p[i+1]]); return o; }
function pathD(P, r){
  if(P.length < 2) return "";
  let d = `M${r1(P[0][0])},${r1(P[0][1])}`;
  for(let i=1; i<P.length-1; i++){
    const [ax,ay] = P[i-1], [bx,by] = P[i], [cx,cy] = P[i+1];
    const l1 = Math.hypot(bx-ax, by-ay), l2 = Math.hypot(cx-bx, cy-by), k = Math.min(r, l1/2, l2/2);
    const p1 = [bx - (bx-ax)/l1*k, by - (by-ay)/l1*k], p2 = [bx + (cx-bx)/l2*k, by + (cy-by)/l2*k];
    d += ` L${r1(p1[0])},${r1(p1[1])} Q${r1(bx)},${r1(by)} ${r1(p2[0])},${r1(p2[1])}`;
  }
  const z = P[P.length-1]; return d + ` L${r1(z[0])},${r1(z[1])}`;
}
// the point at fraction f of a polyline, and the segment it is on
function along(P, f){
  const L = []; let tot = 0;
  for(let i=1; i<P.length; i++){ const l = Math.hypot(P[i][0]-P[i-1][0], P[i][1]-P[i-1][1]); L.push(l); tot += l; }
  let d = tot*f;
  for(let i=0; i<L.length; i++){ if(d <= L[i] || i===L.length-1){ const t = L[i] ? d/L[i] : 0;
    return {x:P[i][0]+(P[i+1][0]-P[i][0])*t, y:P[i][1]+(P[i+1][1]-P[i][1])*t, i, len:L[i]}; } d -= L[i]; }
  return {x:P[0][0], y:P[0][1], i:0, len:0};
}
function cut(P, f){   // the first part of a polyline, up to fraction f (a message that is lost on the way)
  const a = along(P, f); return P.slice(0, a.i+1).concat([[a.x, a.y]]);
}
// the longest horizontal run of a path: where a message label can sit without covering a box
function bestRun(P){ let b = null;
  for(let i=1; i<P.length; i++){ const dy = Math.abs(P[i][1]-P[i-1][1]), dx = Math.abs(P[i][0]-P[i-1][0]);
    if(dy < .5 && (!b || dx > b.len)) b = {len:dx, x:(P[i][0]+P[i-1][0])/2, y:P[i][1]}; }
  return b; }

/* ---------------- drawing ---------------- */
function base(dg, id){
  const NW = dg.nw, NH = dg.nh;
  const mk = t => `<marker id="${id}-${t}" viewBox="0 0 10 10" refX="8.6" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,1.2 L10,5 L0,8.8 z" class="ar-mk t-${t}"/></marker>`;
  let h = `<defs>${["link","accent","bad","muted"].map(mk).join("")}</defs>`;
  h += `<g class="ar-bands">` + dg.bands.map(([t, lab, y, bh])=>`<g class="ar-band b-${esc(t)}"><rect x="6" y="${y}" width="${dg.w-12}" height="${bh}" rx="12"/><text x="18" y="${y+15}">${esc(lab)}</text></g>`).join("") + `</g>`;
  h += `<g class="ar-edges">` + dg.edges.map((e, i)=>`<path class="ar-e${e[2]?" dash":""}" data-e="${i}" d="${pathD(pts(e), 8)}" marker-end="url(#${id}-link)"${e[4]?` marker-start="url(#${id}-link)"`:""}/>`).join("") + `</g>`;
  h += `<g class="ar-hot"></g>`;
  h += `<g class="ar-nodes">` + dg.nodes.map((n, i)=>{
    const [label, sub, icon, x, y] = n, tier = TIER_OF[icon] || "svc", f = fitNode(label, sub, NW - 48);
    const lh = f.L*1.15, sh = 15, tot = f.ll.length*lh + (f.sl.length ? sh : 0), y0 = (NH - tot)/2;
    return `<g class="ar-n b-${tier} k-${esc(icon)}" data-n="${i}" transform="translate(${x},${y})"><rect class="ar-box" width="${NW}" height="${NH}" rx="10"/>`
      + `<g class="ar-ic" transform="translate(9,${NH/2-13})"><rect width="26" height="26" rx="7"/><g transform="translate(3,3)">${ICONS[icon]||ICONS.svc}</g></g>`
      + `<text class="ar-lab" font-size="${f.L}">${f.ll.map((t,k)=>`<tspan x="42" y="${r1(y0 + lh*k + f.L*.82)}">${esc(t)}</tspan>`).join("")}</text>`
      + (f.sl.length ? `<text class="ar-sub" x="42" y="${r1(y0 + f.ll.length*lh + 12)}" data-full="${esc(sub)}">${esc(f.sl[0])}</text>` : `<text class="ar-sub" x="42" y="${r1(y0 + f.ll.length*lh + 12)}"></text>`)
      + `</g>`; }).join("") + `</g>`;
  h += `<g class="ar-badges"></g><g class="ar-fx"></g>`;
  return h;
}
// overview badges: the number of each step on the arrow it uses (or beside the node it changes)
function badges(dg){
  const placed = [], R = 11, h = [];
  // a spot is free when it is clear of every other badge and of every box (so numbers never pile up or hide text)
  const free = (x, y)=> placed.every(b=>Math.hypot(b[0]-x, b[1]-y) >= 2*R+2)
    && dg.nodes.every(n=> x < n[3]-R || x > n[3]+dg.nw+R || y < n[4]-R || y > n[4]+dg.nh+R)
    && x > R && y > R && x < dg.w-R && y < dg.h-R;
  const D = 2*R+2, TRY = [[0,0],[0,-D],[0,D],[-D,0],[D,0],[-D,-D],[D,-D],[-D,D],[D,D],[0,-2*D],[0,2*D],[-2*D,0],[2*D,0]];
  dg.steps.forEach((s, k)=>{
    let x, y, keep = false;
    if(s.m && s.m.length){
      // on the last stretch of the arrow, beside the part it reaches: shared trunks stay free of numbers
      const m = s.m[0], P0 = pts(dg.edges[m[0]]), P = m[1] < 0 ? P0.slice().reverse() : P0;
      const a = P[P.length-2], z = P[P.length-1], L = Math.hypot(z[0]-a[0], z[1]-a[1]), t = L >= 30 ? .45 : .5;
      x = a[0] + (z[0]-a[0])*t; y = a[1] + (z[1]-a[1])*t; }
    else if(s.set){ const n = dg.nodes[+Object.keys(s.set)[0]]; x = n[3] + dg.nw - 4; y = n[4] + 4; keep = true; }
    else return;
    // a state-change badge sits on its box corner on purpose; the others look for the nearest free spot
    if(!keep){ const o = TRY.find(([dx, dy])=>free(x+dx, y+dy)); if(o){ x += o[0]; y += o[1]; } }
    placed.push([x, y]);
    h.push(`<g class="ar-bd" data-go="${k}" transform="translate(${r1(x)},${r1(y)})"><circle r="10"/><text text-anchor="middle" y="4">${k+1}</text></g>`);
  });
  return h.join("");
}
function svg(dg){ const id = "ars" + (++uid);
  return `<svg class="ar-svg" viewBox="0 0 ${dg.w} ${dg.h}" role="img" aria-label="${esc(summary(dg))}">${base(dg, id).replace('<g class="ar-badges"></g>', `<g class="ar-badges">${badges(dg)}</g>`)}</svg>`; }
function summary(dg){
  const tiers = dg.bands.map(b=>b[1].toLowerCase()).join(", ");
  return `Architecture diagram with ${dg.nodes.length} components in ${dg.bands.length} tier${dg.bands.length===1?"":"s"} (${tiers}): ${dg.nodes.map(n=>n[0]).join(", ")}. ${dg.steps.length} steps.`;
}

/* ---------------- player ---------------- */
function mount(host, dg, opts){
  opts = opts || {};
  if(!dg || !dg.nodes) return null;
  const id = "ar" + (++uid), n = dg.steps.length;
  const root = document.createElement("div"); root.className = "arch"; root.tabIndex = 0;
  root.setAttribute("aria-label", "Architecture diagram. Use the left and right arrow keys to move through the steps.");
  root.innerHTML = `<div class="ar-frame"><svg class="ar-svg" viewBox="0 0 ${dg.w} ${dg.h}" role="img" aria-label="${esc(summary(dg))}">${base(dg, id)}</svg></div>
    <div class="ar-cap" aria-live="polite"></div>
    <div class="ar-ctl"><button type="button" class="btn" data-ar="ov" aria-pressed="true">Overview</button><button type="button" class="btn" data-ar="back" aria-label="Previous step">← Back</button><button type="button" class="btn primary" data-ar="next">Start the walkthrough →</button><button type="button" class="btn" data-ar="play" aria-pressed="false">Play</button><span class="ar-dots">${dg.steps.map((_,k)=>`<button type="button" data-go="${k}" aria-label="Step ${k+1}"></button>`).join("")}</span></div>`;
  host.appendChild(root);
  const S = root.querySelector("svg"), frame = root.querySelector(".ar-frame"), cap = root.querySelector(".ar-cap");
  const hot = S.querySelector(".ar-hot"), fx = S.querySelector(".ar-fx"), bd = S.querySelector(".ar-badges");
  const nodesEl = [...S.querySelectorAll(".ar-n")], edgesEl = [...S.querySelectorAll(".ar-e")];
  const B = {ov:root.querySelector('[data-ar="ov"]'), back:root.querySelector('[data-ar="back"]'), next:root.querySelector('[data-ar="next"]'), play:root.querySelector('[data-ar="play"]')};
  const dots = [...root.querySelectorAll(".ar-dots button")];
  let cur = -1, timer = 0, raf = 0, alive = true;

  function size(){
    const w = frame.clientWidth || 700, sc = Math.min(1.15, Math.max(MIN_SCALE, w/dg.w));
    S.style.width = r1(dg.w*sc) + "px"; S.style.height = r1(dg.h*sc) + "px";
    root.classList.toggle("ar-wide", dg.w*sc > w + 2);
  }
  const ro = typeof ResizeObserver==="function" ? new ResizeObserver(size) : null;
  if(ro) ro.observe(frame); else window.addEventListener("resize", size);
  size();

  // sub lines after step k (steps can change a node's sub line)
  function subsAt(k){ const o = {}; for(let i=0; i<=k; i++) Object.assign(o, dg.steps[i].set||{}); return o; }
  function setSubs(k){
    const o = subsAt(k);
    nodesEl.forEach((g, i)=>{ const t = g.querySelector(".ar-sub"), want = o[i]!==undefined ? o[i] : dg.nodes[i][1];
      if(t.dataset.cur===want) return; t.dataset.cur = want; t.textContent = clip(want||"", 12, dg.nw-48)[0] || "";
      if(o[i]!==undefined && k>=0 && (dg.steps[k].set||{})[i]!==undefined) g.classList.add("chg"); else g.classList.remove("chg"); });
  }
  function caption(k){
    if(k<0){
      cap.innerHTML = `<p class="ar-ovh">${opts.title?`<b>${esc(opts.title)}.</b> `:""}${n} steps. Each number on the diagram matches a step below. Start the walkthrough to see one step at a time.</p><ol class="ar-list">${dg.steps.map((s,i)=>`<li><button type="button" data-go="${i}">${msgText(s)}<span>${esc(s.say)}</span></button></li>`).join("")}</ol>`;
      return;
    }
    const s = dg.steps[k];
    cap.innerHTML = `<p class="ar-step"><span class="ar-no">${k+1}</span><span><span class="ar-of">Step ${k+1} of ${n}</span>${msgText(s)}<span class="ar-say">${esc(s.say)}</span></span></p>`;
  }
  function msgText(s){
    if(!s.m || !s.m.length) return s.set ? `<span class="ar-msg">${Object.entries(s.set).map(([i,v])=>`${esc(dg.nodes[+i][0])}: ${esc(v)}`).join(" · ")}</span>` : "";
    return `<span class="ar-msg">${s.m.map(([e, dir, lab, tone])=>{ const E = dg.edges[e], a = dg.nodes[dir>0?E[0]:E[1]][0], b = dg.nodes[dir>0?E[1]:E[0]][0];
      return `<span class="t-${tone}">${esc(a)} <span aria-hidden="true">→</span><span class="sr-only"> to </span> ${esc(b)}${lab?` <code>${esc(lab)}</code>`:""}${tone==="bad"?" <b>lost</b>":""}</span>`; }).join("")}</span>`;
  }
  function hotPath(m){ const E = dg.edges[m[0]]; let P = pts(E); if(m[1] < 0) P = P.slice().reverse(); return m[3]==="bad" ? cut(P, .55) : P; }
  function draw(k, animate){
    cancelAnimationFrame(raf); fx.textContent = ""; hot.textContent = "";
    root.classList.toggle("ar-ov", k<0);
    bd.innerHTML = k<0 ? badges(dg) : "";
    setSubs(k);
    if(k<0){ nodesEl.forEach(g=>g.classList.remove("dim","on")); edgesEl.forEach(g=>g.classList.remove("dim")); caption(k); ctl(); return; }
    const s = dg.steps[k], on = new Set(), onE = new Set();
    (s.m||[]).forEach(m=>{ const E = dg.edges[m[0]]; on.add(E[0]); on.add(E[1]); onE.add(m[0]); });
    Object.keys(s.set||{}).forEach(i=>on.add(+i));
    nodesEl.forEach((g, i)=>{ g.classList.toggle("on", on.has(i)); g.classList.toggle("dim", !on.has(i)); });
    edgesEl.forEach((g, i)=>g.classList.toggle("dim", !onE.has(i)));
    let h = "";
    const seen = {}, shown = new Set();
    (s.m||[]).forEach((m, j)=>{
      const P = hotPath(m), tone = m[3];
      h += `<path class="ar-hp t-${tone}" d="${pathD(P, 8)}"${tone==="bad"?"":` marker-end="url(#${id}-${tone})"`} data-j="${j}"/>`;
      if(tone==="bad"){ const z = P[P.length-1], d = 7; h += `<g class="ar-x"><path d="M${z[0]-d},${z[1]-d}L${z[0]+d},${z[1]+d}M${z[0]-d},${z[1]+d}L${z[0]+d},${z[1]-d}"/></g>`; }
      const run = bestRun(P), lab = m[2];
      if(lab && run && !shown.has(lab)){ shown.add(lab); const fs = 11, w = tw(lab, fs, 500, true) + 14, c = seen[m[0]] = (seen[m[0]]||0) + 1;
        if(w + 10 <= run.len){ const y = run.y - 13 - (c-1)*20;
          h += `<g class="ar-pill t-${tone}" transform="translate(${r1(run.x)},${r1(y)})"><rect x="${r1(-w/2)}" y="-9" width="${r1(w)}" height="18" rx="9"/><text text-anchor="middle" y="4">${esc(lab)}</text></g>`; } }
    });
    hot.innerHTML = h;
    caption(k); ctl(); follow(on);
    if(animate && !reduced()) run(s);
  }
  // a dot travels along each lit arrow; the labels fade in behind it
  function run(s){
    const paths = [...hot.querySelectorAll(".ar-hp")]; if(!paths.length) return;
    hot.classList.add("ar-in");
    const dotsEl = paths.map(p=>{ const c = document.createElementNS(NS, "circle"); c.setAttribute("r", "5.5"); c.setAttribute("class", "ar-dot " + [...p.classList].find(x=>x.startsWith("t-"))); fx.appendChild(c); return c; });
    const lens = paths.map(p=>{ try{ return p.getTotalLength(); }catch(e){ return 0; } });
    const t0 = performance.now(), dur = 720;
    const tick = now => {
      if(!alive) return;
      const p = Math.min(1, (now - t0)/dur), e = p<.5 ? 2*p*p : 1 - Math.pow(-2*p+2, 2)/2;
      paths.forEach((pa, i)=>{ if(!lens[i]) return; const pt = pa.getPointAtLength(lens[i]*e); dotsEl[i].setAttribute("cx", r1(pt.x)); dotsEl[i].setAttribute("cy", r1(pt.y));
        pa.style.strokeDasharray = `${r1(lens[i])}`; pa.style.strokeDashoffset = `${r1(lens[i]*(1-e))}`; });
      if(p < 1) raf = requestAnimationFrame(tick);
      else { fx.textContent = ""; paths.forEach(pa=>{ pa.style.strokeDasharray = ""; pa.style.strokeDashoffset = ""; }); hot.classList.remove("ar-in"); }
    };
    raf = requestAnimationFrame(tick);
  }
  // on a narrow screen the diagram scrolls sideways: keep the lit parts in view
  function follow(on){
    if(!root.classList.contains("ar-wide") || !on.size) return;
    const sc = S.getBoundingClientRect().width / dg.w; let lo = Infinity, hi = -Infinity;
    on.forEach(i=>{ const x = dg.nodes[i][3]; lo = Math.min(lo, x); hi = Math.max(hi, x + dg.nw); });
    const mid = (lo + hi)/2*sc - frame.clientWidth/2;
    try{ frame.scrollTo({left: Math.max(0, mid), behavior: reduced() ? "auto" : "smooth"}); }catch(e){ frame.scrollLeft = Math.max(0, mid); }
  }
  function ctl(){
    B.ov.setAttribute("aria-pressed", String(cur<0));
    B.back.disabled = cur < 0;
    B.next.textContent = cur < 0 ? "Start the walkthrough →" : cur >= n-1 ? "Back to the overview" : "Next →";
    B.next.classList.toggle("primary", true);
    dots.forEach((d, k)=>{ d.classList.toggle("on", k===cur); d.classList.toggle("done", k<cur); d.setAttribute("aria-current", k===cur ? "step" : "false"); });
  }
  function go(k, animate){ stop(); cur = Math.max(-1, Math.min(n-1, k)); draw(cur, animate); }
  function stop(){ if(timer){ clearInterval(timer); timer = 0; B.play.textContent = "Play"; B.play.setAttribute("aria-pressed", "false"); } }
  function play(){
    if(timer){ stop(); return; }
    if(cur >= n-1) cur = -1;
    B.play.textContent = "Pause"; B.play.setAttribute("aria-pressed", "true");
    const adv = ()=>{ if(cur >= n-1){ stop(); return; } cur++; draw(cur, true); };
    adv(); timer = setInterval(adv, 3200);
  }
  root.addEventListener("click", e=>{
    const t = e.target.closest("[data-ar],[data-go]"); if(!t || !root.contains(t)) return;
    if(t.dataset.go!==undefined){ go(+t.dataset.go, true); return; }
    const a = t.dataset.ar;
    if(a==="ov") go(-1);
    else if(a==="back") go(cur-1, false);
    else if(a==="next") go(cur >= n-1 ? -1 : cur+1, true);
    else if(a==="play") play();
  });
  S.addEventListener("click", e=>{ const b = e.target.closest(".ar-bd"); if(b) go(+b.dataset.go, true); });
  root.addEventListener("keydown", e=>{
    if(e.target.closest("input,textarea")) return;
    if(e.key==="ArrowRight"){ e.preventDefault(); go(cur >= n-1 ? n-1 : cur+1, true); }
    else if(e.key==="ArrowLeft"){ e.preventDefault(); go(cur-1, false); }
    else if(e.key==="Home"){ e.preventDefault(); go(-1); }
  });
  go(opts.start!=null ? opts.start : -1);
  const player = {root, go:k=>go(k, false), destroy(){ alive = false; stop(); cancelAnimationFrame(raf); if(ro) ro.disconnect(); root.remove(); }};
  root.__player = player;
  return player;
}

window.DTSArch = {mount, svg, summary};
})();
