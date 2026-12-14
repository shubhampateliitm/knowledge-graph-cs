/* Down the Stack — one app, two modes.
   Server mode: data comes from the local API (/api/*); progress, bookmarks and notes are saved in SQLite.
   Standalone mode: window.DATA is embedded by tools/build.py; progress is kept in this browser only. */
(async function(){
"use strict";
// standalone page: tools/build.py embeds the content compressed (gzip, or LZMA when gzip is too big); web/inflate.js
// (with web/lzma.js) decodes it into a promise
if(!window.DATA && window.DTS_DATA){
  try{ window.DATA = await window.DTS_DATA; }
  catch(e){ document.body.innerHTML = `<div style="padding:40px;font-family:system-ui">Could not unpack the content of this page: ${String(e && e.message || e)}. Try a current version of Chrome, Edge, Firefox or Safari.</div>`; return; }
}
const STANDALONE = !!window.DATA;
const RICH = window.DTSRich;
const $ = id => document.getElementById(id);
const esc = s => String(s==null?"":s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const lc = l => `var(--l${l})`;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrow = () => matchMedia("(max-width: 900px)").matches;
const SECTIONS = ["value","history","how","example","intuition","mistakes","tradeoffs","friction","practice","interview"];   // text used by the local search
const DESIGN_SECS = ["summary","requirements","estimates","api","datamodel","design","deepdive","tradeoffs","failures","evolution","followups"];
const KIND = {paper:"Paper",book:"Book",blog:"Article",docs:"Docs",course:"Course",video:"Video",spec:"Spec"};
const SIDE = {alt:"Alternative", comp:"Works with", evol:"Evolved from", related:"Related"};

function toast(msg){ const t=$("toast"); t.textContent=msg; t.classList.add("on"); clearTimeout(toast.h); toast.h=setTimeout(()=>t.classList.remove("on"), 2200); }

/* ---------------- data layer ---------------- */
async function api(method, path, body){
  const opt = {method, headers:{}};
  if(body!==undefined){ opt.headers["Content-Type"]="application/json"; opt.body=JSON.stringify(body); }
  const r = await fetch(path, opt);
  if(!r.ok){ let m = r.status+""; try{ m=(await r.json()).error||m; }catch(e){} throw new Error(m); }
  return r.json();
}
let DATA;
const READS = {};
try {
  if(STANDALONE){
    DATA = window.DATA;
    DATA.nodes.forEach(n=>{ READS[n.id]={id:n.id, rd:n.rd, refs:n.refs}; n.b=(n.rd.value||[""])[0]; n.q=(n.rd.intuition||[""])[0]; n.nr=n.refs.length; });
    DATA.layers.forEach(l=>{ READS[l.id]={id:l.id, rd:l.rd, refs:l.refs}; });
    (DATA.scenes||[]).forEach(s=>{ const r=READS[s.concept]; if(r) (r.scenes=r.scenes||[]).push(s); });
    (DATA.patterns||[]).forEach(x=>{ const r=READS[x.concept]; if(r) (r.patterns=r.patterns||[]).push(x); });
    (DATA.handson||[]).forEach(x=>{ const r=READS[x.concept]; if(r) (r.handson=r.handson||[]).push(x); });
  } else {
    DATA = await api("GET","/api/graph");
  }
} catch(e){
  document.body.innerHTML = `<div style="padding:40px;font-family:system-ui">Could not load the map: ${esc(e.message)}. Is the server running? Try <code>./run.sh</code>.</div>`;
  return;
}
$("mode").textContent = STANDALONE ? "standalone" : "local server";
$("mode").title = STANDALONE ? "Progress is saved in this browser only." : "Progress, bookmarks and notes are saved in data/user.db.";

const LAYERS = DATA.layers.map(l=>({n:l.n, d:l.d, rm:l.rm, id:l.id}));
const N = {}; DATA.nodes.forEach(n=>{ N[n.id]=n; n.kids=[]; n.pars=[]; n.side=[]; });
DATA.edges.forEach(e=>{ N[e.s].kids.push(e); N[e.t].pars.push(e); });
DATA.side.forEach(s=>{ N[s.a].side.push({o:s.b,t:s.t,r:s.r}); N[s.b].side.push({o:s.a,t:s.t,r:s.r}); });
const byLabel = (a,b)=>a.label.localeCompare(b.label);
DATA.nodes.forEach(n=>{ n.kids.sort((a,b)=> N[a.t].l-N[b.t].l || (a.k===b.k?0:a.k==="builds"?-1:1) || byLabel(N[a.t],N[b.t])); n.indeg = n.pars.filter(e=>e.k==="builds").length; });
const byLayer = [0,1,2,3,4,5].map(l=>DATA.nodes.filter(n=>n.l===l));
const hubs = DATA.nodes.filter(n=>n.l>=1).sort((a,b)=>b.indeg-a.indeg).slice(0,24);
const hubSet = new Set(hubs.map(n=>n.id));
const deepList = DATA.nodes.filter(n=>n.deep).sort((a,b)=>a.l-b.l||byLabel(a,b));
const CUR = DATA.curriculum || {programs:[], courses:[]};
const COURSE = {}; CUR.courses.forEach(c=>COURSE[c.code]=c);
const TAUGHT = {}; CUR.courses.forEach(c=>c.concepts.forEach(id=>(TAUGHT[id]=TAUGHT[id]||[]).push(c.code)));
// schools: Stanford codes are bare ("CS103" -> "CS 103"); other schools' codes carry the school ("MIT 6.1210", "Caltech CS 124")
const SCHOOLS = (CUR.schools && CUR.schools.length ? CUR.schools : [{id:"stanford", short:"Stanford"}]).slice().sort((a,b)=>(a.id==="stanford"?0:1)-(b.id==="stanford"?0:1));
const SCHOOL = {}; SCHOOLS.forEach(x=>SCHOOL[x.id]=x);
const schoolOf = code => (COURSE[code] && COURSE[code].school) || "stanford";
const courseLabel = code => /\s/.test(code) ? code : code.replace(/^([A-Z]+)(\d)/,"$1 $2");
const courseShort = code => /\s/.test(code) ? code.replace(/^\S+\s/,"") : courseLabel(code);
// a concept's courses grouped by school, in school order: [[school, [codes]], ...]
const taughtBy = id => SCHOOLS.map(x=>[x, (TAUGHT[id]||[]).filter(c=>schoolOf(c)===x.id)]).filter(g=>g[1].length);
// system design questions: summaries in server mode (full text from /api/design/<id>), full objects in standalone mode
// animated scenes: summaries for every scene (standalone DATA.scenes holds them in full; the server sends them in each read)
const SCENES = (DATA.scenes||[]).filter(s=>N[s.concept]).map(s=>({id:s.id, concept:s.concept, title:s.title||s.id, n:s.n!==undefined?s.n:(s.steps||[]).length}));
let SCENE_ALL = STANDALONE ? (DATA.scenes||[]) : null;
// architecture patterns (content/patterns/): summaries for every pattern (standalone DATA.patterns holds them in full, the server
// sends them in each read), and the catalog of canonical patterns they name in "kinds"
const PCAT = DATA.pcatalog || [], PCATI = {}; PCAT.forEach(c=>PCATI[c.id]=c);
const PATS = []; { const k={}; (DATA.patterns||[]).forEach(x=>{ if(!N[x.concept]) return; const i = x.i!==undefined ? x.i : (k[x.concept]=(k[x.concept]||0)+1)-1; PATS.push({concept:x.concept, i, title:x.title, kinds:x.kinds||[], when:x.when}); }); }
const PIMPL = {}; PATS.forEach(x=>x.kinds.forEach(k=>(PIMPL[k]=PIMPL[k]||[]).push(x)));
const PFAMS = [...new Set(PCAT.map(c=>c.fam))];
const DESIGNS = (DATA.designs||[]).map(d=>{ if(d.rd && d.summary===undefined) d.summary=(d.rd.summary||[""])[0]; return d; });
const DES = {}, DES_FULL = {}; DESIGNS.forEach(d=>{ DES[d.id]=d; if(d.rd) DES_FULL[d.id]=d; });
const USES = {}; DESIGNS.forEach(d=>d.concepts.forEach(id=>{ if(N[id]) (USES[id]=USES[id]||[]).push(d.id); }));
const DES_CATS = ["Web & product","Data & analytics","Infrastructure","Ads & media","AI & ML","Mobile","Object-oriented design"];
const isDes = id => typeof id==="string" && id.startsWith("design/");
const isJourney = t => /^what happens when/i.test(t.title);

const LSKEY = "dts:user:v1";
const BOX_DAYS = [0, 1, 3, 7, 21, 60];   // Leitner box -> days until the next review
function today(off){ const d=new Date(); d.setDate(d.getDate()+(off||0)); return d.toISOString().slice(0,10); }
function lsLoad(){ try{ return JSON.parse(localStorage.getItem(LSKEY))||null; }catch(e){ return null; } }
function lsSave(u){ try{ localStorage.setItem(LSKEY, JSON.stringify(u)); }catch(e){} }
const Store = {
  me: {progress:{}, bookmarks:[], notes:{}, time:{}, recent:[], review:{}, problems:{}},
  local: null,
  async init(){
    if(STANDALONE){ this.local = lsLoad() || {progress:{}, bookmarks:[], notes:{}, time:{}}; this.local.review = this.local.review || {}; this.syncLocal(); }
    else { try{ this.me = await api("GET","/api/me"); }catch(e){ toast("Could not load your progress"); } }
  },
  syncLocal(){
    const u=this.local, now=new Date().toISOString().slice(0,19);
    const recent = Object.entries(Object.assign({}, ...Object.entries(u.time).map(([k,v])=>({[k]:v.at})), ...Object.entries(u.progress).map(([k,v])=>({[k]:v.at}))))
      .sort((a,b)=>a[1]<b[1]?1:-1).slice(0,12).map(([id,at])=>({id,at}));
    this.me = {problems:u.pm||{}, review:u.review||{}, progress:u.progress, bookmarks:u.bookmarks, notes:Object.fromEntries(Object.entries(u.notes).filter(([k,v])=>v.length).map(([k,v])=>[k,v.length])), time:Object.fromEntries(Object.entries(u.time).map(([k,v])=>[k,v.s])), recent};
    lsSave(u); return now;
  },
  stamp(){ return new Date().toISOString().slice(0,19); },
  async design(id){
    if(DES_FULL[id]) return DES_FULL[id];
    const r = await api("GET","/api/design/"+encodeURIComponent(id)); DES_FULL[id]=r; return r;
  },
  async read(id){
    if(READS[id]) return READS[id];
    const r = await api("GET","/api/read/"+encodeURIComponent(id)); READS[id]=r; return r;
  },
  async scenes(){
    if(!SCENE_ALL) SCENE_ALL = await api("GET","/api/scenes");
    return SCENE_ALL;
  },
  status(id){ const p=this.me.progress[id]; return p?p.status:null; },
  // problem-map problems marked as solved (LeetCode numbers); server: user DB table pm_solved, standalone: this browser
  async setPmSolved(n, on){
    if(STANDALONE){ const u=this.local; u.pm=u.pm||{}; if(on) u.pm[n]=this.stamp(); else delete u.pm[n]; this.syncLocal(); return; }
    const r = on ? await api("PUT","/api/problem/"+n+"/solved",{}) : await api("DELETE","/api/problem/"+n+"/solved");
    this.me.problems = r.problems || {};
  },
  isBookmarked(id){ return this.me.bookmarks.some(b=>b.id===id); },
  async setProgress(id, status){
    if(STANDALONE){ if(status) this.local.progress[id]={status, at:this.stamp()}; else delete this.local.progress[id]; this.syncLocal(); }
    else this.me = status ? await api("PUT","/api/progress/"+id,{status}) : await api("DELETE","/api/progress/"+id);
    if(status==="read" && N[id]) { try{ await this.enroll(id); }catch(e){} }
  },
  async setReview(id, q, box, due){
    if(STANDALONE){ this.local.review[id+"#"+q]=[box, due]; this.syncLocal(); return; }
    this.me = await api("PUT","/api/review/"+id+"/"+q,{box, due});
  },
  // add a concept's self-check questions to the review deck (box 1, due today); returns how many were added
  async enroll(id){
    const r = await this.read(id), n = (r.rd && r.rd.quiz || []).length; let added = 0;
    for(let q=0; q<n; q++){ if(!this.me.review[id+"#"+q]){ await this.setReview(id, q, 1, today()); added++; } }
    return added;
  },
  async toggleBookmark(id){
    const on = this.isBookmarked(id);
    if(STANDALONE){ if(on) this.local.bookmarks=this.local.bookmarks.filter(b=>b.id!==id); else this.local.bookmarks.unshift({id, at:this.stamp()}); this.syncLocal(); return !on; }
    this.me = on ? await api("DELETE","/api/bookmarks/"+id) : await api("PUT","/api/bookmarks/"+id,{}); return !on;
  },
  async addTime(id, s){
    if(s<3) return;
    if(STANDALONE){ const t=this.local.time[id]||{s:0}; t.s+=Math.min(1800,Math.round(s)); t.at=this.stamp(); this.local.time[id]=t; this.syncLocal(); return; }
    try{ this.me = await api("POST","/api/time/"+id,{seconds:Math.round(s)}); }catch(e){}
  },
  async notes(id){ if(STANDALONE) return (this.local.notes[id]||[]).slice(); return api("GET","/api/notes?node="+encodeURIComponent(id)); },
  async addNote(id, body){
    if(STANDALONE){ const t=this.stamp(); (this.local.notes[id]=this.local.notes[id]||[]).push({id:Date.now(), body, created_at:t, updated_at:t}); this.syncLocal(); return; }
    await api("POST","/api/notes",{node:id, body}); this.me.notes[id]=(this.me.notes[id]||0)+1;
  },
  async delNote(id, noteId){
    if(STANDALONE){ this.local.notes[id]=(this.local.notes[id]||[]).filter(n=>n.id!==noteId); this.syncLocal(); return; }
    await api("DELETE","/api/notes/"+noteId); this.me.notes[id]=Math.max(0,(this.me.notes[id]||1)-1);
  },
  async search(q){
    if(!STANDALONE){ try{ return (await api("GET","/api/search?limit=14&q="+encodeURIComponent(q))).results; }catch(e){} }
    return localSearch(q);
  },
  async library(){
    if(!STANDALONE) return (await api("GET","/api/library")).works;
    return localLibrary();
  },
  exportData(){
    if(!STANDALONE){ location.href="/api/export"; return; }
    const text = JSON.stringify(this.local,null,2);
    const done = ()=>toast("Your data (JSON) was copied to the clipboard");
    try{ navigator.clipboard.writeText(text).then(done, ()=>window.prompt("Copy your data:", text)); }catch(e){ window.prompt("Copy your data:", text); }
  }
};
await Store.init();

/* ---------- local fallbacks (standalone) ---------- */
function readText(id){
  if(isDes(id)){ const d=DES_FULL[id.slice(7)]; return d ? DESIGN_SECS.flatMap(s=>d.rd[s]||[]).join(" ") : ""; }
  const r=READS[id]; const t = r ? SECTIONS.flatMap(s=>r.rd[s]||[]).join(" ") : ""; return RICH ? RICH.plain(t) : t; }
function localSearch(q){
  const s=q.trim().toLowerCase(); if(!s) return [];
  const terms = s.split(/\s+/).filter(Boolean);
  const all = DATA.nodes.map(n=>({id:n.id,label:n.label,l:n.l,m:n.m,cat:n.cat})).concat(DATA.layers.map(l=>({id:l.id,label:"Layer "+l.l+": "+l.n,l:l.l,m:l.d,cat:""})))
    .concat(DESIGNS.map(d=>({id:"design/"+d.id,label:d.title,l:0,m:d.summary||"",cat:d.category})));
  const out=[];
  for(const n of all){
    const lab=n.label.toLowerCase();
    let sc = lab===s?0 : lab.startsWith(s)?1 : lab.includes(s)?2 : (n.cat||"").toLowerCase().includes(s)?3 : n.m.toLowerCase().includes(s)?4 : 9;
    let text="";
    if(sc===9){ text=readText(n.id); const tl=text.toLowerCase(); if(tl.includes(s)) sc=5; else if(terms.every(t=>tl.includes(t))) sc=6; }
    // more mentions of the phrase rank higher among body matches
    if(sc<9) out.push({id:n.id,label:n.label,score:sc,snippet:sc>=5?snip(text,sc===5?s:terms[0]):"", l:n.l, hits:sc===5?text.toLowerCase().split(s).length-1:0});
  }
  return out.sort((a,b)=>a.score-b.score||b.hits-a.hits||a.l-b.l).slice(0,14);
}
function snip(text, term){
  const i=text.toLowerCase().indexOf(term); if(i<0) return "";
  const a=Math.max(0,i-70), b=Math.min(text.length,i+term.length+90);
  return (a>0?"… ":"")+text.slice(a,i)+"\u0002"+text.slice(i,i+term.length)+"\u0003"+text.slice(i+term.length,b)+(b<text.length?" …":"");
}
function workKey(r){ return r.t.toLowerCase().replace(/\s*\(.*?\)/g,"").replace(/,?\s*(\d+(st|nd|rd|th)\s+ed\.?|ch\.\s*[\w–-]+.*)$/,"").replace(/[^a-z0-9]+/g," ").trim(); }
function localLibrary(){
  const works={};
  const add=(owner, refs)=>refs.forEach(r=>{ const k=workKey(r); const w=works[k]||(works[k]={k:r.k,t:r.t,w:r.w,u:"",by:[]}); if(r.u&&!w.u) w.u=r.u; const tt=r.t.replace(/,\s*ch(apter)?s?\.?\s.*$/,""); if(tt.length<w.t.length||w.t===r.t) w.t=tt; if(!w.by.includes(owner)) w.by.push(owner); });
  DATA.nodes.forEach(n=>add(n.id, READS[n.id].refs)); DATA.layers.forEach(l=>add(l.id, READS[l.id].refs));
  return Object.values(works).sort((a,b)=>b.by.length-a.by.length||a.t.localeCompare(b.t));
}

/* ---------------- graph helpers ---------------- */
function under(id){
  const seen=new Set([id]), q=[id], out=[[],[],[],[],[],[]];
  while(q.length){ const c=q.shift(); N[c].kids.forEach(e=>{ if(e.k!=="builds"||seen.has(e.t)) return; seen.add(e.t); q.push(e.t); out[N[e.t].l].push(e.t); }); }
  return out;
}
function aboveByLayer(id){
  const seen=new Set([id]), q=[id], out=[0,0,0,0,0,0];
  while(q.length){ const c=q.shift(); N[c].pars.forEach(e=>{ if(e.k!=="builds"||seen.has(e.s)) return; seen.add(e.s); q.push(e.s); out[N[e.s].l]++; }); }
  return out;
}
const label = id => isDes(id) ? (DES[id.slice(7)]||{title:id}).title : /^L\d$/.test(id) ? "Layer "+id[1]+": "+LAYERS[+id[1]].n : N[id].label;
const layerOf = id => isDes(id) ? null : /^L\d$/.test(id) ? +id[1] : N[id].l;
function refURL(r){
  if(r.u) return r.u;
  const who = r.w.replace(/\(.*?\)/g,"").split(/[,;]/)[0].trim();
  const q = encodeURIComponent((r.t+" "+who).trim());
  return r.k==="paper" ? "https://scholar.google.com/scholar?q="+q : "https://www.google.com/search?q="+q;
}
const markHTML = id => { const s=Store.status(id); return s==="read"?`<span class="mark" title="Read">✓</span>`:s==="reading"?`<span class="mark reading" title="Started">◐</span>`:""; };

/* ---------------- state ---------------- */
const firstJourney = DATA.tours.findIndex(isJourney);
const state = { algo:{tab:"viz", viz:"bubble", prob:null}, program:"bs", course:"CS111", view:"explore", start:0, path:[], sel:null, tour:Math.max(0, firstJourney), tstep:0, filter:"", expand:{}, libKind:"all", libQ:"", libN:120, pfam:"", pkind:null };

/* ---------------- strip ---------------- */
function renderStrip(){
  const reached = new Set(state.path.map(id=>N[id].l));
  if(state.view!=="explore" && state.sel) reached.add(N[state.sel].l);
  $("strip").innerHTML = LAYERS.map((L,i)=>{
    const done = byLayer[i].filter(n=>Store.status(n.id)==="read").length, pct = Math.round(100*done/byLayer[i].length);
    return `${i?'<span class="arrow" aria-hidden="true" style="align-self:center;color:var(--muted)">↓</span>':""}<button type="button" class="lp${reached.has(i)?" reached":""}" style="--c:${lc(i)}" data-layer="${i}" aria-pressed="${state.view==="explore"&&state.start===i}" title="${esc(L.d)}${done?` · ${done} read`:""}"><span class="sw"></span><span class="ln">L${i}</span><span class="nm">${esc(L.n)}</span><span class="ct">${done?done+"/":""}${byLayer[i].length}</span><span class="pg" style="width:${pct}%"></span></button>`; }).join("") + pmBand();
}
// the problem map sits below the six layers: the bottom of the stack
const PMS = () => DATA.pm_summary || DATA.problemmap || null;
const hasPM = () => !!(PMS() && (PMS().problems || (PMS().p||[]).length));
const pmCount = () => { const s=PMS(); return s ? (s.problems || (s.p||[]).length) : 0; };
function pmBand(){
  if(!hasPM()) return "";
  return `<span class="arrow" aria-hidden="true" style="align-self:center;color:var(--muted)">↓</span><button type="button" class="lp pmband${state.view==="problems"?" reached":""}" data-view="problems" aria-pressed="${state.view==="problems"}" title="Problem map: ${pmCount().toLocaleString("en-US")} LeetCode problems built from the ground up"><span class="sw"></span><span class="nm">Problem map</span><span class="ct">${pmCount().toLocaleString("en-US")}</span></button>`;
}

/* ---------------- explore ---------------- */
function itemHTML(n, col, edge, pressed){
  const why = edge ? `<span class="it-why">${esc(edge.r)}</span>` : "";
  const tags = (edge&&edge.k==="inspired"?`<span class="tag">analogy</span>`:"") + (edge&&N[edge.s].l===n.l?`<span class="tag">uses</span>`:"") + `<span class="tag">L${n.l}</span>` + (n.deep?"":`<span class="tag">short read</span>`);
  const kids = n.kids.length;
  return `<button type="button" class="item" style="--c:${lc(n.l)}" data-col="${col}" data-id="${n.id}" aria-pressed="${pressed}"><span class="bar${edge&&edge.k==="inspired"?" dash":""}"></span><span><span class="it-top"><span class="it-label">${esc(n.label)}</span><span class="tags">${tags}</span></span>${why}</span><span class="it-n" title="${kids} parts below" aria-label="${kids} parts below">${markHTML(n.id)}${kids?kids+" ›":""}</span></button>`;
}
function renderTrail(){
  if(!state.path.length){ $("trail").innerHTML = `<span class="lbl">Your path</span><span class="empty">Pick anything in the first column to start breaking it down.</span><button type="button" class="rlist" data-startpath="kafka,commitlog,wal">Or try an example path</button>`; return; }
  $("trail").innerHTML = `<span class="lbl">Your path</span>` + state.path.map((id,i)=>`${i?'<span class="sep">↓</span>':""}<button type="button" class="crumb" style="--c:${lc(N[id].l)}" data-crumb="${i}"><span class="sw"></span>${esc(N[id].label)}</button>`).join("")
    + (state.path.length>1?`<button type="button" class="rlist" data-rpath>Read this path · ${state.path.reduce((s,id)=>s+N[id].rm,0)} min · ${state.path.reduce((s,id)=>s+N[id].nr,0)} sources</button>`:"");
}
function renderCols(scroll){
  const L = state.start, f = state.filter.trim().toLowerCase();
  const first = byLayer[L].filter(n=>!f || (n.label+" "+n.cat+" "+n.m).toLowerCase().includes(f));
  const cats = [...new Set(first.map(n=>n.cat))];
  let html = `<div class="col" style="--c:${lc(L)}"><div class="col-h"><span class="k">Start · L${L}</span><span class="t">${esc(LAYERS[L].n)}</span><span class="hint">The number on the right shows how many parts each idea breaks into.</span><button type="button" class="essay-link" style="--c:${lc(L)}" data-essay="${L}">Read what this layer adds · ${LAYERS[L].rm} min</button><input id="cf" type="search" placeholder="Filter this layer" value="${esc(state.filter)}" aria-label="Filter layer"></div><div class="col-b">` +
    (first.length ? cats.map(c=>`<div class="cat">${esc(c)}</div>` + first.filter(n=>n.cat===c).sort(byLabel).map(n=>itemHTML(n,0,null,state.path[0]===n.id)).join("")).join("") : `<div class="bedrock">No matches in this layer.</div>`) + `</div></div>`;
  state.path.forEach((id,i)=>{
    const n = N[id];
    if(n.kids.length){
      const layers = [...new Set(n.kids.map(e=>N[e.t].l))].map(l=>"L"+l).join(", ");
      html += `<div class="col" style="--c:${lc(Math.min(5,n.l+1))}"><div class="col-h"><span class="k">${esc(n.label)} breaks down into · ${layers}</span><span class="t">${n.kids.length} part${n.kids.length===1?"":"s"}</span></div><div class="col-b">` +
        n.kids.map(e=>itemHTML(N[e.t], i+1, e, state.path[i+1]===e.t)).join("") + `</div></div>`;
    } else {
      html += `<div class="col" style="--c:${lc(n.l)}"><div class="col-h"><span class="k">Bottom reached</span><span class="t">${esc(n.label)}</span></div><div class="bedrock"><b>Bedrock.</b><span>This is a first principle in this map: nothing below it. Try another branch, or look at what is built on top of it in the panel.</span></div></div>`;
    }
  });
  const cols = $("cols"); cols.innerHTML = html;
  const cf = $("cf"); cf.addEventListener("input", ()=>{ state.filter = cf.value; const pos = cf.selectionStart; renderCols(false); const n=$("cf"); n.focus(); n.setSelectionRange(pos,pos); });
  if(scroll) requestAnimationFrame(()=>{
    let left = cols.scrollWidth;
    if(!narrow()){
      const cs = [...cols.querySelectorAll(":scope > .col")], base = cols.getBoundingClientRect().left - cols.scrollLeft;
      let w = 0, j = cs.length - 1;
      for(; j >= 0; j--){ const r = cs[j].getBoundingClientRect(); w += r.width + 10; if(w - 10 > cols.clientWidth) { j++; break; } }
      j = Math.max(0, Math.min(j, cs.length - 1));
      left = cs[j].getBoundingClientRect().left - base;
    }
    cols.scrollTo({left, behavior:reduced?"auto":"smooth"});
  });
}

/* ---------------- neighbourhood graph (SVG) ---------------- */
function egoSVG(n){
  const W=360, BH=34, gapY=46, MAXR=4;
  const up = n.pars.slice().sort((a,b)=>N[b.s].indeg-N[a.s].indeg).map(e=>({id:e.s,k:e.k}));
  const down = n.kids.map(e=>({id:e.t,k:e.k}));
  const rows = [];
  if(up.length) rows.push(up); rows.push([{id:n.id,me:true}]); if(down.length) rows.push(down);
  const H = 18 + rows.length*BH + (rows.length-1)*gapY + 18;
  const pos = {}; let svg="";
  rows.forEach((row,ri)=>{
    let items = row.slice(0, MAXR); const extra = row.length - items.length;
    const k = items.length + (extra>0?1:0), bw = Math.min(150, (W-12)/k - 6), y = 18 + ri*(BH+gapY);
    items.forEach((it,i)=>{ const x = 6 + (W-12)*(i+.5)/k - bw/2; pos[it.id+(it.me?"#me":"")]={x:x+bw/2, y, it}; it.x=x; it.y=y; it.bw=bw; });
    if(extra>0){ const x = 6 + (W-12)*(k-.5)/k - bw/2; svg += `<text x="${x+bw/2}" y="${y+21}" text-anchor="middle" class="lt">+${extra} more</text>`; }
    row.length = 0; row.push(...items);
  });
  const me = rows[up.length?1:0][0];
  const curve = (x1,y1,x2,y2,cls)=>`<path class="${cls}" d="M${x1},${y1} C${x1},${(y1+y2)/2} ${x2},${(y1+y2)/2} ${x2},${y2}"/>`;
  if(up.length) rows[0].forEach(it=>{ svg = curve(it.x+it.bw/2, it.y+BH, me.x+me.bw/2, me.y, it.k==="inspired"?"insp":"") + svg; });
  if(down.length) rows[rows.length-1].forEach(it=>{ svg = curve(me.x+me.bw/2, me.y+BH, it.x+it.bw/2, it.y, it.k==="inspired"?"insp":"") + svg; });
  rows.forEach(row=>row.forEach(it=>{
    const m = N[it.id], chars = Math.max(5, Math.floor(it.bw/6.6)), words = m.label.split(/\s+/); let l1 = "", l2 = "";
    words.forEach(w=>{ if(!l2 && (l1+" "+w).trim().length<=chars) l1 = (l1+" "+w).trim(); else l2 = (l2+" "+w).trim(); });
    if(!l1){ l1 = m.label.slice(0,chars); l2 = m.label.slice(chars); }
    if(l2.length>chars) l2 = l2.slice(0,chars-1)+"…";
    const t = l1, tx = it.x+it.bw/2;
    svg += `<g class="nd${it.me?" me":""}${Store.status(it.id)==="read"?" read":""}" style="--c:${lc(m.l)}" data-gsel="${it.id}" tabindex="0" role="button" aria-label="${esc(m.label)}"><title>${esc(m.label)} · L${m.l}</title><rect x="${it.x}" y="${it.y}" width="${it.bw}" height="${BH}" rx="6"/><text x="${tx}" y="${it.y+(l2?14:21)}" text-anchor="middle">${esc(l1)}${l2?`<tspan x="${tx}" dy="13">${esc(l2)}</tspan>`:""}</text></g>`;
  }));
  return `<svg class="ego" viewBox="0 0 ${W} ${H}" role="img" aria-label="What ${esc(n.label)} is built from, and what is built on it">${svg}</svg>`;
}

/* ---------------- panel ---------------- */
function relList(items, mk){ return `<div class="rel">${items.map(mk).join("")}</div>`; }
function renderPanel(){
  const p = $("panel");
  if(state.view==="problems"){ if(window.DTSPM) window.DTSPM.panel(p); else p.innerHTML = `<p class="empty">Loading…</p>`; return; }
  if(!state.sel){ p.innerHTML = introHTML(); return; }
  const n = N[state.sel], u = under(n.id), total = u.reduce((s,a)=>s+a.length,0), upTot = aboveByLayer(n.id).reduce((s,x)=>s+x,0);
  const inPath = state.view==="explore" && state.path.includes(n.id);
  const downs = n.kids.filter(e=>e.k==="builds"), insp = n.kids.filter(e=>e.k==="inspired");
  const ups = n.pars.slice().sort((a,b)=>N[a.s].l-N[b.s].l || byLabel(N[a.s],N[b.s]));
  const st = Store.status(n.id), bm = Store.isBookmarked(n.id);
  let h = `<div class="eyebrow"><span class="lpill" style="--c:${lc(n.l)}"><span class="sw"></span>L${n.l} · ${esc(LAYERS[n.l].n)}</span><span>${esc(n.cat)}</span>${n.y?`<span class="mono">${n.y.startsWith("-")?esc(n.y.slice(1))+" BCE":esc(n.y)}</span>`:""}${hubSet.has(n.id)?`<span class="kind" style="margin:0">hub</span>`:""}${n.deep?`<span class="kind" style="margin:0">deep read</span>`:""}${st?`<span class="kind" style="margin:0">${st==="read"?"✓ read":"started"}</span>`:""}</div>
    <h2>${esc(n.label)}</h2>
    ${n.st?`<p class="status">${esc(n.st)}</p>`:""}
    <p class="mech">${esc(n.m)}</p>
    ${n.b?`<p class="byte">${RI(n.b, {heuristics:false})}</p>`:""}
    ${n.q?`<p class="quip" style="--c:${lc(n.l)}"><b>The intuition</b>${RI(n.q, {heuristics:false})}</p>`:""}
    <div class="btnrow"><button type="button" class="btn primary" data-read="${n.id}">Read · ${n.rm} min</button>${!inPath?`<button type="button" class="btn" data-explore="${n.id}">Break this down</button>`:""}<button type="button" class="btn${bm?" on":""}" style="--c:${lc(n.l)}" data-bookmark="${n.id}" aria-pressed="${bm}">${bm?"★ Saved":"☆ Save"}</button></div>`;
  h += `<h3>Neighbourhood</h3>${egoSVG(n)}`;
  h += `<h3>Everything underneath · ${total} concepts</h3>`;
  if(total){
    h += `<div class="under" role="img" aria-label="Concepts underneath by layer">${u.map((a,l)=>a.length?`<span style="background:${lc(l)};flex:${a.length}" title="L${l}: ${a.length}"></span>`:"").join("")}</div>`;
    u.forEach((a,l)=>{ if(!a.length) return; const ex = state.expand[l]; const list = a.map(id=>N[id]).sort((x,y)=>y.indeg-x.indeg||byLabel(x,y)); const show = ex?list:list.slice(0,10);
      h += `<div class="ugrp"><div class="uh" style="--c:${lc(l)}"><span class="sw"></span>L${l} ${esc(LAYERS[l].n)} · ${a.length}</div><div class="chips">${show.map(m=>`<button type="button" class="chip${hubSet.has(m.id)?" hub":""}" style="--c:${lc(l)}" data-sel="${m.id}"><span class="sw"></span>${esc(m.label)}</button>`).join("")}</div>${list.length>10?`<button type="button" class="more" data-expand="${l}">${ex?"Show fewer":"Show all "+list.length}</button>`:""}</div>`; });
  } else h += `<p class="empty">Nothing below: this is bedrock in this map.</p>`;
  if(downs.length) h += `<h3>Breaks down into · ${downs.length}</h3>` + relList(downs, e=>`<button type="button" data-sel="${e.t}"><span class="bar" style="--c:${lc(N[e.t].l)}"></span><span><span class="rn">${esc(N[e.t].label)}</span><span class="kind">L${N[e.t].l}</span><span class="rw">${esc(e.r)}</span></span></button>`);
  if(insp.length) h += `<h3>Inspired by (analogy)</h3>` + relList(insp, e=>`<button type="button" data-sel="${e.t}"><span class="bar dash" style="--c:${lc(N[e.t].l)}"></span><span><span class="rn">${esc(N[e.t].label)}</span><span class="kind">L${N[e.t].l}</span><span class="rw">${esc(e.r)}</span></span></button>`);
  h += `<h3>Used by · ${ups.length} directly, ${upTot} in total</h3>` + (ups.length ? relList(ups, e=>`<button type="button" data-sel="${e.s}"><span class="bar${e.k==="inspired"?" dash":""}" style="--c:${lc(N[e.s].l)}"></span><span><span class="rn">${esc(N[e.s].label)}</span><span class="kind">L${N[e.s].l}</span><span class="rw">${esc(e.r)}</span></span></button>`) : `<p class="empty">Nothing in this map is built on it yet: it is a top-level product.</p>`);
  if(n.side.length) h += `<h3>Related · ${n.side.length}</h3>` + relList(n.side, s=>`<button type="button" data-sel="${s.o}"><span class="bar" style="--c:${lc(N[s.o].l)}"></span><span><span class="rn">${esc(N[s.o].label)}</span><span class="kind">${SIDE[s.t]||s.t}</span><span class="rw">${esc(s.r)}</span></span></button>`);
  if(TAUGHT[n.id]) h += `<h3>Taught in · ${taughtBy(n.id).map(g=>esc(g[0].short)).join(", ")}</h3><div class="chips">${TAUGHT[n.id].map(code=>`<button type="button" class="chip" style="--c:var(--fg)" data-course="${esc(code)}"><span class="sw"></span>${esc(courseLabel(code))} ${esc(COURSE[code].title)}</button>`).join("")}</div>`;
  const pmc = hasPM() && (PMS().concepts||{})[n.id];
  if(pmc) h += `<h3>Problems that use this · ${(pmc[0]+pmc[1]).toLocaleString("en-US")}</h3><p class="pm-panelpin">${pmc[0]} LeetCode problem${pmc[0]===1?" is":"s are"} about it directly and ${pmc[1]} use it along the way. <button type="button" class="essay-link" style="display:inline;--c:${lc(n.l)}" data-pmconcept="${n.id}">See them in the problem map</button></p>`;
  if(USES[n.id]) h += `<h3>Appears in design questions · ${USES[n.id].length}</h3><div class="chips">${USES[n.id].map(did=>`<button type="button" class="chip" style="--c:var(--fg)" data-design="${did}"><span class="sw"></span>${esc(DES[did].title)}</button>`).join("")}</div>`;
  const rd = READS[n.id];
  h += `<h3>Go deeper · ${n.nr} source${n.nr===1?"":"s"}</h3>` + (rd ? `<div class="minirefs">${rd.refs.map(r=>`<a href="${esc(refURL(r))}" target="_blank" rel="noopener noreferrer"><span class="rk">${esc(KIND[r.k]||r.k)}</span><span class="rt">${esc(r.t)}</span> <span style="color:var(--muted)">· ${esc(r.w)}</span></a>`).join("")}</div>` : `<p class="empty">Loading sources…</p>`);
  p.innerHTML = h;
  if(!rd){ const id=n.id; Store.read(id).then(()=>{ if(state.sel===id) renderPanel(); }).catch(()=>{}); }
}
function introHTML(){
  const read = Object.values(Store.me.progress).filter(p=>p.status==="read").length;
  const last = (Store.me.recent||[]).map(r=>r.id).find(id=>N[id]), LN = last && N[last], TJ = DATA.tours[state.tour];
  const startHTML = `<div class="starthere"><div class="eyebrow">Start here</div>`
    + (LN ? `<button type="button" class="start-card" style="--c:${lc(LN.l)}" data-read="${last}"><span class="stc-k">Continue where you left off</span><span class="stc-t">${esc(LN.label)}</span><span class="stc-d">L${LN.l} · ${LN.rm} min${Store.status(last)==="read"?" · read":""}</span></button>` : "")
    + `<button type="button" class="start-card" style="--c:var(--l0)" data-startpath="kafka,commitlog,wal"><span class="stc-k">Try an example · about 1 minute</span><span class="stc-t">Follow Apache Kafka down to the write-ahead log</span><span class="stc-d">Three clicks. Each column shows what the idea is built on.</span></button>`
    + (TJ ? `<button type="button" class="start-card" style="--c:var(--l3)" data-view="tours"><span class="stc-k">Take a guided tour</span><span class="stc-t">${esc(TJ.title)}</span><span class="stc-d">${TJ.steps.length} steps, from L${N[TJ.steps[0][0]].l} down to L${N[TJ.steps[TJ.steps.length-1][0]].l}.</span></button>` : "")
    + `</div>`;
  return `<div class="intro">${startHTML}<div class="eyebrow">How to use this</div><h2>Six layers, from tools to first principles</h2>
  <p>Every tool you use is built on ideas, which are built on older ideas, all the way down to physics and logic. Pick something at the top and keep clicking to break it down.</p>
  <ol><li><b>Explore:</b> each click opens the next column with what it is built on, and why.</li><li><b>Read:</b> every concept has a read (why it exists, how it works, what it stands on, why it makes sense, where it still hurts) and sources to go deeper. ${deepList.length} are deep reads of 5–12 minutes with history, a worked example and practical advice; the six layer essays take about 10 minutes each.</li><li><b>Tours:</b> ${DATA.tours.length} complete descents, such as Kafka down to quantum tunneling.</li><li><b>Library:</b> every book, paper and article cited, ranked by how many concepts rely on it.</li><li><b>You:</b> what you have read, saved and noted.</li></ol>
  ${read?`<p class="quip" style="--c:var(--l2)"><b>Your progress</b>${read} of ${DATA.nodes.length} concepts read. <button type="button" class="essay-link" style="display:inline;--c:var(--l2)" data-view="you">See your map</button></p>`:""}
  <h3>Start with the six layer essays</h3><div class="legend">${LAYERS.map((L,i)=>`<span class="sw" style="--c:${lc(i)}"></span><span><button type="button" class="essay-link" style="--c:${lc(i)};margin:0;display:inline" data-essay="${i}">L${i} ${esc(L.n)} · ${L.rm} min</button><br>${esc(L.d)}</span>`).join("")}</div>
  ${hasPM()?`<p class="pm-introband"><button type="button" class="essay-link" style="display:inline;--c:var(--pm)" data-view="problems">Below L5: the problem map</button><br>${pmCount().toLocaleString("en-US")} LeetCode problems built from the ground up, each pinned to the technique it teaches and the concepts it uses.</p>`:""}
  <p class="note">${DATA.nodes.length} concepts, ${DATA.edges.length} links, ${DATA.stats.refs} sources and about ${Math.round(DATA.stats.words/1000)}k words of reading. Versions checked as of December 2026. Dashed links are analogies rather than mechanisms. Press <span class="kbd">/</span> to search.</p></div>`;
}

/* ---------------- my plan: a learning plan for a goal ---------------- */
// Built from the graph (instant, offline). When the page can ask Claude, "Personalise with Claude" asks for a better ordered plan;
// every id Claude returns is checked against the graph, so a plan can only hold real concepts.
const PLAN_KEY = "dts:plan:v1";
const PLAN_STOP = new Set("i me my want wants to learn learning about how the a an and or of in on for with understand understanding master study basics basic introduction intro get good at become being be can do is are what why from into using use engineer engineering developer development please teach need know data store system systems work works way ways".split(" "));
const planUI = {goal:"", size:12, hours:5, busy:false, err:""};
function planLoad(){ try{ return JSON.parse(localStorage.getItem(PLAN_KEY))||null; }catch(e){ return null; } }
function planSave(p){ try{ if(p) localStorage.setItem(PLAN_KEY, JSON.stringify(p)); else localStorage.removeItem(PLAN_KEY); }catch(e){} }
function planTokens(goal){
  return [...new Set(String(goal).toLowerCase().replace(/[^a-z0-9+#. ]+/g," ").split(/\s+/).map(w=>w.replace(/^[.]+|[.]+$/g,"")).filter(w=>w.length>1 && !PLAN_STOP.has(w)))].map(w=>w.length>3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0,-1) : w);
}
function planSeeds(goal){
  const toks = planTokens(goal); if(!toks.length) return [];
  const g = " "+toks.join(" ")+" ", scored = [];
  DATA.nodes.forEach(n=>{
    const lab = " "+n.label.toLowerCase().replace(/[^a-z0-9+#. ]+/g," ")+" ", rest = ((n.m||"")+" "+(n.st||"")+" "+n.cat).toLowerCase();
    let s = 0;
    toks.forEach(t=>{ if(n.id===t) s+=8; if(lab.includes(" "+t+" ")) s+=7; else if(lab.includes(t)) s+=4; if(rest.includes(t)) s+=1.5; });
    if(toks.length>1 && lab.includes(" "+toks.join(" ")+" ")) s+=6;
    if(s>=4) scored.push([s + (n.deep?0.5:0) + Math.min(n.indeg,30)/100 - n.label.length/1000, n.id]);
  });
  return scored.sort((a,b)=>b[0]-a[0]).slice(0,3).map(x=>x[1]);
}
function planFromGraph(goal, size){
  const seeds = planSeeds(goal); if(!seeds.length) return null;
  const depth = size<=8 ? 1 : size<=14 ? 2 : 3, cand = {};
  seeds.forEach(sid=>{
    let front = [sid], seen = new Set([sid]);
    for(let d=1; d<=depth; d++){ const nx=[];
      front.forEach(id=>N[id].kids.forEach(e=>{ if(e.k!=="builds" || seen.has(e.t)) return; seen.add(e.t); nx.push(e.t);
        const c = cand[e.t] || (cand[e.t]={n:0, sc:0, via:{from:id, r:e.r}}); c.n++; c.sc += 1/d + N[e.t].indeg/60; }));
      front = nx; }
  });
  const pick = Object.entries(cand).filter(([id])=>!seeds.includes(id)).sort((a,b)=>b[1].n-a[1].n || b[1].sc-a[1].sc).slice(0, Math.max(0,size-seeds.length)).map(x=>x[0]);
  const set = new Set([...seeds, ...pick]), order = [], done = new Set();
  const visit = id=>{ if(done.has(id)) return; done.add(id); N[id].kids.filter(e=>e.k==="builds" && set.has(e.t)).sort((a,b)=>N[b.t].l-N[a.t].l||byLabel(N[a.t],N[b.t])).forEach(e=>visit(e.t)); order.push(id); };
  [...set].sort((a,b)=>N[b].l-N[a].l||byLabel(N[a],N[b])).forEach(visit);
  const why = {};
  order.forEach(id=>{ if(seeds.includes(id)) why[id] = "This is the topic you asked for."; else { const v=cand[id].via; why[id] = "Needed for "+N[v.from].label+": "+v.r; } });
  return {goal, by:"graph", title:"Learning plan: "+goal, summary:"Built from the map. Foundations come first and each step builds on the ones before it.", ids:order, why, made:Date.now()};
}
function planWeeks(p, hours){
  const per = Math.max(30, hours*60), weeks = []; let cur = [], mins = 0;
  p.ids.forEach(id=>{ const m = N[id].rm; if(cur.length && mins+m > per*1.15){ weeks.push(cur); cur=[]; mins=0; } cur.push(id); mins+=m; });
  if(cur.length) weeks.push(cur); return weeks;
}
function planHTML(){
  const p = planLoad(), claudeOK = !!(window.claude && typeof window.claude.use==="function");
  const form = `<form class="plan-form" data-planform><label for="plan-goal" class="plan-l">What do you want to learn?</label>
    <input id="plan-goal" class="plan-in" type="text" placeholder="For example: Kafka, how databases store data, consensus" value="${esc(planUI.goal||(p&&p.goal)||"")}" autocomplete="off" maxlength="200">
    <div class="plan-opts"><label>Size <select id="plan-size"><option value="6"${planUI.size===6?" selected":""}>Short (about 6 concepts)</option><option value="12"${planUI.size===12?" selected":""}>Standard (about 12)</option><option value="20"${planUI.size===20?" selected":""}>Thorough (about 20)</option></select></label>
    <label>Time per week <select id="plan-hours"><option value="2"${planUI.hours===2?" selected":""}>2 hours</option><option value="5"${planUI.hours===5?" selected":""}>5 hours</option><option value="10"${planUI.hours===10?" selected":""}>10 hours</option></select></label></div>
    <div class="btnrow"><button type="submit" class="btn primary"${planUI.busy?" disabled":""}>Build my plan</button>${claudeOK?`<button type="button" class="btn" data-plan-claude${planUI.busy?" disabled":""}>${planUI.busy?"Asking Claude…":"Personalise with Claude"}</button>`:""}</div>
    ${planUI.err?`<p class="plan-err" role="alert">${esc(planUI.err)}</p>`:""}<p class="plan-note">${claudeOK?"“Build my plan” uses only the map and works offline. “Personalise with Claude” sends your goal and the list of concept names to Claude for a better ordered plan.":"The plan is built from the map, on this device. Nothing is sent anywhere."}</p></form>`;
  if(!p) return `<div class="plan"><h2 class="vh">My plan</h2><p class="sub">Say what you want to learn. You get an ordered list of concepts from the map, foundations first, with time estimates.</p>${form}</div>`;
  const ids = p.ids.filter(id=>N[id]), weeks = planWeeks({ids}, planUI.hours), mins = ids.reduce((s,id)=>s+N[id].rm,0), read = ids.filter(id=>Store.status(id)==="read").length;
  let k = 0;
  const steps = weeks.map((w,wi)=>`<div class="cat tgrp">Week ${wi+1} · ${w.reduce((s,id)=>s+N[id].rm,0)} min</div>${w.map(id=>{ const n=N[id], i=k++; return `<button type="button" class="step" style="--c:${lc(n.l)}" data-rplan="${i}"><span class="rail"><span class="dot num" aria-hidden="true">${i+1}</span></span><span class="body"><span class="sl"><span class="sn">${esc(n.label)}</span><span class="tag">L${n.l} · ${esc(LAYERS[n.l].n)} · ${n.rm} min</span>${markHTML(id)}</span><span class="sx">${esc((p.why&&p.why[id])||n.m)}</span></span></button>`; }).join("")}`).join("");
  return `<div class="plan"><div class="eyebrow">${p.by==="claude"?"Personalised with Claude":"Built from the map"}</div><h2 class="vh">${esc(p.title||"Your plan")}</h2>
    <p class="sub">${esc(p.summary||"")}</p><p class="plan-stat">${ids.length} concepts · about ${Math.round(mins/60*10)/10} hours · ${weeks.length} week${weeks.length===1?"":"s"} at ${planUI.hours} h a week · ${read} read</p>
    <div class="btnrow"><button type="button" class="btn primary" data-rplan="${Math.min(ids.findIndex(id=>Store.status(id)!=="read")<0?0:ids.findIndex(id=>Store.status(id)!=="read"), ids.length-1)}">${read?"Continue the plan":"Start at step 1"}</button><button type="button" class="btn" data-plan-new>Make a new plan</button></div>
    <div class="plan-steps">${steps}</div><details class="plan-edit"><summary>Change goal or size</summary>${form}</details></div>`;
}
function renderPlan(){ $("v-plan").innerHTML = planHTML(); }
function planReadForm(){ const g=$("plan-goal"); if(g) planUI.goal=g.value.trim(); const s=$("plan-size"), h=$("plan-hours"); if(s) planUI.size=+s.value; if(h) planUI.hours=+h.value; }
function planBuild(){
  planReadForm(); planUI.err="";
  if(!planUI.goal){ planUI.err="Type a goal first."; return renderPlan(); }
  const p = planFromGraph(planUI.goal, planUI.size);
  if(!p){ planUI.err="Nothing in the map matches that yet. Try a tool or an idea, such as Kafka, hashing, or transactions."; return renderPlan(); }
  planSave(p); renderPlan();
}
async function planAsk(){
  planReadForm(); planUI.err="";
  if(!planUI.goal){ planUI.err="Type a goal first."; return renderPlan(); }
  let sample = null; try{ sample = await window.claude.use("sample"); }catch(e){}
  if(!sample){ planUI.err="Claude is not available on this page. Use “Build my plan” instead."; return renderPlan(); }
  planUI.busy = true; renderPlan();
  const goal = planUI.goal, size = planUI.size;
  const index = DATA.nodes.map(n=>n.id+"|"+n.label+"|L"+n.l+"|"+n.rm+"m").join("\n");
  const readIds = Object.entries(Store.me.progress||{}).filter(([k,v])=>v.status==="read" && N[k]).map(([k])=>k).join(",");
  const prompt = `You design learning plans from a fixed map of computer science concepts. Layers: L0 products and tools, L1 systems, L2 core techniques, L3 CS foundations, L4 maths and theory, L5 physics and first principles.
The learner is a senior software engineer whose first language is not English. Use plain, short sentences.
Goal: ${JSON.stringify(goal)}
Target length: about ${size} concepts. Concepts the learner has already read (leave them out): ${readIds||"none"}.
Choose concepts ONLY from the list below, using the exact id. Put foundations first, so each concept builds on the ones before it. End with the concepts closest to the goal.
Reply with JSON only: {"title": string, "summary": string (one or two short sentences), "steps": [{"id": string, "why": string (one short sentence: why this step, for this goal)}]}
Concept list (id|label|layer|minutes):
${index}`;
  try{
    const out = await sample.json(prompt, {modelTier:"default"});
    const seen = new Set(), steps = (out && Array.isArray(out.steps) ? out.steps : []).filter(s=>s && typeof s.id==="string" && N[s.id] && !seen.has(s.id) && seen.add(s.id)).slice(0, 30);
    if(steps.length < 3) throw new Error("Claude returned too few known concepts. Try again, or use “Build my plan”.");
    const why = {}; steps.forEach(s=>{ why[s.id] = String(s.why||"").slice(0,300); });
    planSave({goal, by:"claude", title:String(out.title||("Learning plan: "+goal)).slice(0,120), summary:String(out.summary||"").slice(0,400), ids:steps.map(s=>s.id), why, made:Date.now()});
  }catch(e){
    planUI.err = e && e.code==="rate_limited" ? "Claude is busy. Wait a minute and try again, or use “Build my plan”." : e && e.code==="not_granted" ? "Claude is not available for this page. Use “Build my plan” instead." : (e && e.message) || "Claude could not make a plan. Use “Build my plan” instead.";
  }
  planUI.busy = false; if(state.view==="plan") renderPlan();
}

/* ---------------- tours ---------------- */
function renderTours(){
  const t = DATA.tours[state.tour];
  const card = i => { const x=DATA.tours[i], done=x.steps.filter(s=>Store.status(s[0])==="read").length; return `<button type="button" class="tcard" data-tour="${i}" aria-pressed="${i===state.tour}"><span class="tt">${esc(x.title)}</span><span class="ts">${esc(x.sub)}${done?` · ${done}/${x.steps.length} read`:""}</span><span class="tl" aria-hidden="true">${x.steps.map(s=>`<span style="--c:${lc(N[s[0]].l)};${Store.status(s[0])==="read"?"":"opacity:.45"}"></span>`).join("")}</span></button>`; };
  const idx = DATA.tours.map((x,i)=>i), jr = idx.filter(i=>isJourney(DATA.tours[i])), rest = idx.filter(i=>!isJourney(DATA.tours[i]));
  $("v-tours").innerHTML = `<div class="tlist">${jr.length?`<div class="cat tgrp">Journeys: what happens when…</div>${jr.map(card).join("")}<div class="cat tgrp">More tours</div>`:""}${rest.map(card).join("")}</div>
  <div class="tsteps"><h2>${esc(t.title)}</h2><p class="sub">${esc(t.sub)} · ${t.steps.length} steps from L${N[t.steps[0][0]].l} to L${N[t.steps[t.steps.length-1][0]].l}</p><div class="btnrow" style="margin:-4px 0 14px"><button type="button" class="btn primary" data-rtour="0">Start at step 1 · ${t.steps.length} steps, about ${Math.round(t.steps.reduce((s,x)=>s+N[x[0]].rm,0)/t.steps.length)} min each</button></div>
  ${t.steps.map((s,i)=>{ const n=N[s[0]]; return `<button type="button" class="step" style="--c:${lc(n.l)}" data-tstep="${i}" aria-pressed="${i===state.tstep}"><span class="rail"><span class="dot num" aria-hidden="true">${i+1}</span></span><span class="body"><span class="sl"><span class="sn">${esc(n.label)}</span><span class="tag">L${n.l} · ${esc(LAYERS[n.l].n)}</span>${markHTML(n.id)}</span><span class="sx">${RI(s[1])}</span></span></button>`; }).join("")}</div>`;
}

/* ---------------- courses ---------------- */
function renderCourses(){
  const prog = CUR.programs.find(p=>p.id===state.program) || CUR.programs[0];
  if(!prog){ $("v-courses").innerHTML = `<p class="empty">No curriculum loaded.</p>`; return; }
  const c = COURSE[state.course] || COURSE[prog.groups[0].courses[0]];
  const done = id => Store.status(id)==="read";
  const card = code => { const k=COURSE[code]; if(!k) return ""; const d=k.concepts.filter(done).length; return `<button type="button" class="tcard" data-course="${esc(code)}" aria-pressed="${c&&c.code===code}"><span class="tt">${esc(courseLabel(code))} · ${esc(k.title)}</span><span class="ts">${k.concepts.length} concepts${d?` · ${d} read`:""}</span><span class="tl" aria-hidden="true">${k.concepts.map(id=>`<span style="--c:${lc(N[id].l)};${done(id)?"":"opacity:.45"}"></span>`).join("")}</span></button>`; };
  const lays = c ? [0,1,2,3,4,5].map(l=>c.concepts.filter(id=>N[id].l===l).length) : [];
  const progBtn = p => `<button type="button" data-program="${esc(p.id)}" aria-pressed="${p.id===prog.id}" title="${esc(p.name)}">${esc(p.short||p.id.toUpperCase())}</button>`;
  $("v-courses").innerHTML = `<div class="tlist">${SCHOOLS.filter(x=>CUR.programs.some(p=>(p.school||"stanford")===x.id)).map(x=>`<div class="filters sch-row" role="group" aria-label="${esc(x.short)} programs" style="margin:0 0 4px"><span class="sch">${esc(x.short)}</span>${CUR.programs.filter(p=>(p.school||"stanford")===x.id).map(progBtn).join("")}</div>`).join("")}
    <p class="ts" style="font-size:12px;color:var(--muted);margin:0 0 6px">${esc(prog.name)} · ${esc(prog.year)}. ${esc(prog.summary)} <a href="${esc(prog.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--muted)">Requirements ↗</a></p>
    <div class="tcards">${prog.groups.map(g=>`<div class="cat" style="position:static;padding:8px 0 2px" title="${esc(g.note)}">${esc(g.name)}</div>${g.courses.map(card).join("")}`).join("")}</div></div>
  <div class="tsteps">${c?`<h2>${esc(courseLabel(c.code))}: ${esc(c.title)}</h2><p class="sub">${c.concepts.length} concepts in this map · ${esc(c.text)}${c.term&&c.term!=="—"?` · latest public term: ${esc(c.term)}`:""}${c.url?` · <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" style="color:inherit">course site ↗</a>`:" · course site not verified"}</p>
    <div class="under" role="img" aria-label="Concepts by layer" style="margin:0 0 6px">${lays.map((k,l)=>k?`<span style="background:${lc(l)};flex:${k}" title="L${l}: ${k}"></span>`:"").join("")}</div>
    <div class="btnrow" style="margin:6px 0 14px"><button type="button" class="btn primary" data-rcourse="${c.code}">Study this course · ${c.concepts.reduce((s,id)=>s+N[id].rm,0)} min</button></div>
    ${c.concepts.map((id,i)=>{ const n=N[id]; return `<button type="button" class="step" style="--c:${lc(n.l)}" data-sel="${id}" aria-pressed="${state.sel===id}"><span class="rail"><span class="dot"></span></span><span class="body"><span class="sl"><span class="sn">${i+1}. ${esc(n.label)}</span><span class="tag">L${n.l} · ${esc(LAYERS[n.l].n)}</span>${markHTML(id)}</span><span class="sx">${esc(n.m)}</span></span></button>`; }).join("")}`:""}</div>`;
}

/* ---------------- atlas ---------------- */
function renderAtlas(){
  let h = `<div class="hubs"><h2 class="vh" style="font-size:18px">The hubs</h2><p>The concepts the most other things are built on. Notice how often the same few ideas (the log, hashing, consensus, the memory hierarchy, linear algebra, probability) sit under very different tools.</p><div class="chips">${hubs.map(n=>`<button type="button" class="chip hub" style="--c:${lc(n.l)}" data-sel="${n.id}" aria-pressed="${state.sel===n.id}"><span class="sw"></span>${esc(n.label)} <span class="mono" style="color:var(--muted);font-size:11px">${n.indeg}</span></button>`).join("")}</div></div>`;
  h += `<div class="hubs"><h2 class="vh" style="font-size:18px">Deep reads · ${deepList.length}</h2><p>Long reads (5–12 minutes) with history, a worked example with real numbers, and practical advice.</p><div class="chips">${deepList.map(n=>`<button type="button" class="chip" style="--c:${lc(n.l)}" data-read="${n.id}"><span class="sw"></span>${esc(n.label)} <span class="mono" style="color:var(--muted);font-size:11px">${n.rm}′</span>${markHTML(n.id)}</button>`).join("")}</div></div>`;
  LAYERS.forEach((L,l)=>{
    const cats = [...new Set(byLayer[l].map(n=>n.cat))];
    h += `<section class="asec" style="--c:${lc(l)}"><h2><span class="ln">L${l}</span>${esc(L.n)}<span class="ct">${byLayer[l].length}</span></h2><p class="desc">${esc(L.d)} <button type="button" class="essay-link" style="--c:${lc(l)};display:inline" data-essay="${l}">Read the layer essay · ${L.rm} min</button></p>` +
      cats.map(c=>`<div class="agrp"><h3>${esc(c)}</h3><div class="chips">${byLayer[l].filter(n=>n.cat===c).sort(byLabel).map(n=>`<button type="button" class="chip${hubSet.has(n.id)?" hub":""}" style="--c:${lc(l)}" data-sel="${n.id}" aria-pressed="${state.sel===n.id}"><span class="sw"></span>${esc(n.label)}${markHTML(n.id)}</button>`).join("")}</div></div>`).join("") + `</section>`;
  });
  if(hasPM()) h += `<section class="asec pm-asec" style="--c:var(--pm)"><h2><span class="ln">↓</span>Problem map<span class="ct">${pmCount().toLocaleString("en-US")}</span></h2><p class="desc">Below first principles: LeetCode problems built from the ground up. Each one names the easier problems it builds on and the technique it adds, and is pinned to the concepts above. <button type="button" class="essay-link" style="--c:var(--pm);display:inline" data-view="problems">Open the problem map</button></p></section>`;
  $("v-atlas").innerHTML = h;
}

/* ---------------- library ---------------- */
let LIB = null;
async function renderLibrary(){
  const el = $("v-library");
  if(!LIB){ el.innerHTML = `<p class="empty">Loading the library…</p>`; try{ LIB = await Store.library(); }catch(e){ el.innerHTML = `<p class="empty">Could not load the library.</p>`; return; } }
  const kinds = ["all", ...Object.keys(KIND).filter(k=>LIB.some(w=>w.k===k))];
  const q = state.libQ.trim().toLowerCase();
  const list = LIB.filter(w=>(state.libKind==="all"||w.k===state.libKind) && (!q || (w.t+" "+w.w).toLowerCase().includes(q) || w.by.some(id=>label(id).toLowerCase().includes(q))));
  el.innerHTML = `<h2 class="vh">Library</h2><p class="vsub">Every source cited in the map, grouped by work and ranked by how many concepts rely on it. ${LIB.length} works; the ones at the top give the most understanding per hour.</p>
    <div class="filters" role="group" aria-label="Kind">${kinds.map(k=>`<button type="button" data-libkind="${k}" aria-pressed="${state.libKind===k}">${k==="all"?"All":k==="docs"?"Docs":KIND[k]+"s"} <span class="mono" style="opacity:.7">${k==="all"?LIB.length:LIB.filter(w=>w.k===k).length}</span></button>`).join("")}
    <input id="libq" type="search" placeholder="Filter by title, author or concept" value="${esc(state.libQ)}" style="padding:4px 10px;border:1px solid var(--line-strong);border-radius:999px;background:var(--surface);color:var(--fg);font:inherit;font-size:12.5px;min-width:220px"></div>
    <ul class="lib">${list.slice(0,state.libN).map(w=>`<li><span class="rk">${esc(KIND[w.k]||w.k)}</span><span><a href="${esc(refURL(w))}" target="_blank" rel="noopener noreferrer">${esc(w.t)}</a>${w.u?"":` <span class="via" style="font-family:var(--font-mono);font-size:10.5px;color:var(--muted)">${w.k==="paper"?"via Scholar":"via search"}</span>`}<span class="who">${esc(w.w)}</span><span class="by">${w.by.slice(0,8).map(id=>`<button type="button" class="chip" style="--c:${lc(layerOf(id))}" ${/^L\d$/.test(id)?`data-essay="${id[1]}"`:`data-read="${id}"`}><span class="sw"></span>${esc(label(id))}</button>`).join("")}${w.by.length>8?`<span class="mono" style="font-size:11px;color:var(--muted)">+${w.by.length-8}</span>`:""}</span></span><span class="cnt">${w.by.length} concept${w.by.length===1?"":"s"}</span></li>`).join("")}</ul>
    ${list.length>state.libN?`<button type="button" class="btn" data-libmore style="margin-top:12px">Show more (${list.length-state.libN} left)</button>`:""}`;
  const li=$("libq"); li.addEventListener("input",()=>{ state.libQ=li.value; state.libN=120; const pos=li.selectionStart; renderLibrary().then(()=>{ const n=$("libq"); n.focus(); n.setSelectionRange(pos,pos); }); });
}

/* ---------------- you ---------------- */
/* ---------------- spaced review ---------------- */
const REV = { q:[], cur:null, shown:false, done:0, knew:0 };
function dueCards(){ const t=today(); return Object.entries(Store.me.review||{}).filter(([k,v])=>v[1]<=t && N[k.split("#")[0]]).sort((a,b)=>a[1][1]<b[1][1]?-1:a[1][1]>b[1][1]?1:a[1][0]-b[1][0]).map(([k])=>k); }
function reviewSummary(){
  const all = Object.values(Store.me.review||{}), due = dueCards().length;
  const boxes = [1,2,3,4,5].map(b=>all.filter(v=>v[0]===b).length);
  return {all:all.length, due, boxes};
}
async function startReview(){ REV.q = dueCards().slice(0, 20); REV.done=0; REV.knew=0; REV.missed=new Set(); return nextReview(); }
async function nextReview(){
  const el = $("review"); if(!el) return;
  if(!REV.q.length){ el.innerHTML = `<div class="rev-card"><p class="rev-meta">Session finished</p><p class="rev-q">${REV.done? `You reviewed ${REV.done} question${REV.done===1?"":"s"} and knew ${REV.knew}.` : "Nothing is due right now."}</p>${weakHTML([...(REV.missed||[])].filter(id=>N[id]), "Revisit what you missed. Where an idea below it is still unread, read that first: a missed question often means a missing foundation.")}<div class="btnrow"><button type="button" class="btn" data-revstop>Close</button></div></div>`; return; }
  const key = REV.q[0], [id, qi] = key.split("#"), r = await Store.read(id), item = (r.rd.quiz||[])[+qi];
  if(!item){ REV.q.shift(); return nextReview(); }
  const i = item.indexOf(" || "), box = Store.me.review[key][0];
  REV.cur = {key, id, qi:+qi, a:item.slice(i+4)}; REV.shown=false;
  el.innerHTML = `<div class="rev-card" style="--c:${lc(N[id].l)}"><p class="rev-meta"><span class="lpill" style="--c:${lc(N[id].l)}"><span class="sw"></span>L${N[id].l}</span> ${esc(N[id].label)} · box ${box} of 5 · ${REV.q.length} left</p><p class="rev-q">${RI(item.slice(0,i))}</p><div id="rev-a"></div><div class="btnrow" id="rev-btns"><button type="button" class="btn on" data-revshow>Show answer</button><button type="button" class="btn" data-read="${id}">Open the read</button></div></div>`;
}
function showReviewAnswer(){
  if(!REV.cur) return; REV.shown=true;
  $("rev-a").innerHTML = RP(REV.cur.a, {cls:"rev-ans"});
  $("rev-btns").innerHTML = `<button type="button" class="btn on" data-revgrade="1">I knew it</button><button type="button" class="btn" data-revgrade="0">Not yet</button>`;
}
async function gradeReview(knew){
  const c = REV.cur; if(!c) return;
  const box = Store.me.review[c.key][0], nb = knew ? Math.min(5, box+1) : 1;
  await Store.setReview(c.id, c.qi, nb, today(knew ? BOX_DAYS[nb] : 0));
  if(!knew){ logMiss(c.id); REV.missed = REV.missed||new Set(); REV.missed.add(c.id); }
  REV.q.shift(); REV.done++; if(knew) REV.knew++; else if(!REV.q.includes(c.key)) REV.q.push(c.key);
  if(!knew && REV.q.filter(k=>k===c.key).length>1) REV.q.pop();
  return nextReview();
}
function reviewHTML(){
  const s = reviewSummary();
  if(!s.all) return `<div id="review"><div class="rev-card"><p class="rev-meta">Review deck · empty</p><p class="rev-q">No questions yet.</p><p class="rev-note">When you mark a deep read as read, its five self-check questions join your review deck. Each question comes back after 1, 3, 7, 21 and then 60 days while you keep answering it correctly, and goes back to the start when you miss it. This spacing is what moves ideas into long-term memory.</p></div></div>`;
  return `<div id="review"><div class="rev-card"><p class="rev-meta">Review deck · ${s.all} questions · ${s.boxes.map((n,i)=>`box ${i+1}: ${n}`).join(" · ")}</p><p class="rev-q">${s.due? `${s.due} question${s.due===1?" is":"s are"} due today.` : "Nothing is due today. Come back tomorrow."}</p>${s.due?`<div class="btnrow"><button type="button" class="btn on" data-revstart>Start review (${Math.min(20,s.due)})</button></div>`:""}</div></div>`;
}

function renderYou(){
  const me = Store.me, prog = me.progress;
  const read = DATA.nodes.filter(n=>prog[n.id]&&prog[n.id].status==="read");
  const deepRead = deepList.filter(n=>Store.status(n.id)==="read").length;
  const secs = Object.values(me.time).reduce((s,x)=>s+x,0);
  const notes = Object.values(me.notes).reduce((s,x)=>s+x,0);
  const essays = LAYERS.filter(L=>Store.status(L.id)==="read").length;
  const started = me.recent.map(r=>r.id).filter(id=>N[id]&&Store.status(id)!=="read").slice(0,8);
  // suggestions: unread concepts directly underneath what you have read, most depended-on first
  const readSet = new Set(read.map(n=>n.id)), cand = new Map();
  read.forEach(n=>n.kids.forEach(e=>{ if(e.k==="builds"&&!readSet.has(e.t)) cand.set(e.t,(cand.get(e.t)||0)+1); }));
  const next = [...cand.entries()].sort((a,b)=>b[1]-a[1]||N[b[0]].indeg-N[a[0]].indeg).slice(0,8).map(x=>x[0]);
  const start = read.length ? next : ["kafka","spark","llm","commitlog","consensus","memhier","linalg","transistor"];
  const row = (id, extra) => { const n=N[id]; return `<button type="button" class="srow" style="--c:${lc(n.l)}" data-read="${id}"><span class="bar"></span><span><span class="sn">${esc(n.label)}</span><span class="sm">L${n.l} · ${n.rm} min${extra?" · "+extra:""}</span><span class="sr">${esc(n.m)}</span></span></button>`; };
  const fmt = s => s<60? s+" s" : s<3600? Math.round(s/60)+" min" : (s/3600).toFixed(1)+" h";
  $("v-you").innerHTML = `<h2 class="vh">Your map</h2><p class="vsub">${STANDALONE?"Saved in this browser only. Run the local server to keep progress, bookmarks and notes in a database.":"Saved in data/user.db on your computer; it survives content rebuilds."}</p>
    <div class="cards">
      <div class="card"><div class="big">${read.length}<span style="font-size:15px;color:var(--muted)"> / ${DATA.nodes.length}</span></div><div class="lbl">concepts read</div></div>
      <div class="card"><div class="big">${deepRead}<span style="font-size:15px;color:var(--muted)"> / ${deepList.length}</span></div><div class="lbl">deep reads finished</div></div>
      <div class="card"><div class="big">${essays}<span style="font-size:15px;color:var(--muted)"> / 6</span></div><div class="lbl">layer essays read</div></div>
      <div class="card"><div class="big">${fmt(secs)}</div><div class="lbl">time spent reading · ${notes} note${notes===1?"":"s"} · ${me.bookmarks.length} saved</div></div>
    </div>
    <h3 class="ysec">Reading goal</h3>${goalHTML("you")}
    <h3 class="ysec">Review</h3>${reviewHTML()}${weakHTML(weakSpots(), "Weak spots: questions you missed that are still in the first review boxes.")}
    ${hasPM()?`<h3 class="ysec">Next problems</h3><div id="pm-next" class="pm-youbox"></div>`:""}
    <h3 style="font-family:var(--font-mono);font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:500;margin:18px 0 8px">Depth reached, layer by layer</h3>
    ${LAYERS.map((L,i)=>{ const d=byLayer[i].filter(n=>readSet.has(n.id)).length; return `<div class="lprog" style="--c:${lc(i)}"><span><b>L${i}</b> ${esc(L.n)}</span><span class="track"><span class="fill" style="display:block;width:${Math.round(100*d/byLayer[i].length)}%"></span></span><span class="num">${d}/${byLayer[i].length}</span></div>`; }).join("")}
    <div style="height:18px"></div>
    ${started.length?`<h3 class="ysec">Continue reading</h3><div class="ylist">${started.map(id=>row(id, me.time[id]?fmt(me.time[id])+" so far":"")).join("")}</div>`:""}
    <h3 class="ysec">${read.length?"Next layer down from what you have read":"Good places to start"}</h3><div class="ylist">${start.map(id=>row(id, cand.get(id)?`under ${cand.get(id)} you read`:"")).join("")}</div>
    ${me.bookmarks.length?`<h3 class="ysec">Saved</h3><div class="ylist">${me.bookmarks.filter(b=>N[b.id]).map(b=>row(b.id)).join("")}</div>`:""}
    ${Object.keys(me.notes).length?`<h3 class="ysec">With your notes</h3><div class="ylist">${Object.keys(me.notes).filter(id=>N[id]).map(id=>row(id, me.notes[id]+" note"+(me.notes[id]===1?"":"s"))).join("")}</div>`:""}
    <div class="btnrow" style="margin-top:18px"><button type="button" class="btn" data-export>${STANDALONE?"Copy my data (JSON)":"Export my data (JSON)"}</button></div>`;
  if(hasPM() && window.DTSPM) window.DTSPM.fillNext($("pm-next"));
  $("v-you").querySelectorAll(".ysec").forEach(h=>h.setAttribute("style","font-family:var(--font-mono);font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:500;margin:0 0 8px"));
}

/* ---------------- reader ---------------- */
function refsHTML(refs){
  return `<ul class="refs">${refs.map(r=>`<li><span class="rk">${esc(KIND[r.k]||r.k)}</span><span><a href="${esc(refURL(r))}" target="_blank" rel="noopener noreferrer">${esc(r.t)}</a>${r.u?"":`<span class="via">${r.k==="paper"?"via Scholar":"via search"}</span>`}<span class="rw">${esc(r.w)}</span>${r.n?`<span class="rn">${esc(r.n)}</span>`:""}</span></li>`).join("")}</ul>`;
}
/* ---------- rich text (web/rich.js, content/FORMAT.md) ---------- */
const capFirst = s => /^[a-z]{2,}(?![\w`\\(])/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const RI = (t, o) => RICH ? RICH.inline(t, Object.assign({blocks:false}, o)) : esc(t);
const RP = (t, o) => RICH ? RICH.para(t, o) : `<p${o&&o.cls?` class="${o.cls}"`:""}>${esc(t)}</p>`;
function P(list, cls){ return (list||[]).map((p,i)=>RP(p, {cls: i===0 ? cls : ""})).join(""); }
// a short first sentence that names the paragraph's topic ("Average load.", "Hot keys and hot partitions.") becomes a run-in head
const ABBR = /(?:\b[A-Za-z]|\be\.g|\bi\.e|\bvs|\betc|\bapprox|\bNo|\bFig|\bSt|\bDr)\.$/;
function runin(p){
  if(p.startsWith("```") || p.startsWith("\\[")) return null;
  const m = p.match(/^([^.?!:\n]{2,72}[.?:])\s+(?=[A-Z0-9"(`\\])/); if(!m) return null;
  const h = m[1], n = h.split(/\s+/).length;
  if(n > 9 || /,\s(?!\d)/.test(h) || ABBR.test(h) || /^(Step \d|Choose|choose|People|In fact|Key idea|Rule of thumb|Warning)\b/.test(h) || /[`\\]/.test(h)) return null;
  return [h, p.slice(m[0].length)];
}
function RIN(p, o){ const r = runin(p); return r ? RP(r[1], Object.assign({}, o, {pre:`<strong class="ri">${RI(r[0])}</strong> `})) : RP(p, o); }
function PR(list){ return (list||[]).map(p=>RIN(p)).join(""); }
function termsHTML(list){ return list&&list.length ? `<dl class="terms">${list.map(t=>{const i=t.indexOf(" — "); return i<0?`<div><dt>${RI(t)}</dt></div>`:`<div><dt>${RI(t.slice(0,i))}</dt><dd>${RI(capFirst(t.slice(i+3)))}</dd></div>`;}).join("")}</dl>` : ""; }
// a deep read with a flow: shows the architecture diagram (web/arch.js) in place of its ASCII diagram
function figHTML(rd){ return rd.arch && window.DTSArch ? `<div class="ap-scene" data-rarch="1"></div>` : diagramHTML(rd.diagram); }
function diagramHTML(list){ return list&&list.length ? `<figure class="diagram"><pre tabindex="0" aria-label="Diagram">${esc(list.join("\n"))}</pre></figure>` : ""; }
// "Common misunderstandings": the first sentence (up to "In fact") is the myth, the rest is the fact
function mythFact(p){
  let myth, fact, lab = "In fact";
  const m = p.match(/^([\s\S]*?[.?!])\s+(In fact|In reality|Actually|In practice),?\s+([\s\S]*)$/);
  if(m){ myth = m[1]; fact = m[3]; lab = m[2]; }
  else { const k = p.search(/[.?!]\s+(?=[A-Z])/); if(k < 0) return `<div class="mf mf-solo">${RP(p)}</div>`; myth = p.slice(0, k+1); fact = p.slice(k+1).trim(); lab = "What is true"; }
  fact = fact.charAt(0).toUpperCase() + fact.slice(1);
  return `<div class="mf"><div class="mf-myth"><span class="mf-l"><span class="mf-x" aria-hidden="true"></span>Myth</span>${RP(myth)}</div><div class="mf-fact"><span class="mf-l"><span class="mf-ok" aria-hidden="true"></span>${esc(lab)}</span>${RP(fact)}</div></div>`;
}
function mistakesHTML(list){ return list&&list.length ? `<div class="mistakes">${list.map(mythFact).join("")}</div>` : ""; }
// "Kafka broker loss: ..." inside a paragraph: short labels at the start of a sentence become bold
function labels(p){
  if(p.includes("**") || p.startsWith("```")) return p;
  return p.replace(/(^|[.;]\s+)([A-Z][A-Za-z0-9 /'()+-]{2,44}?):(?=\s)/g, (a, pre, l) => l.split(/\s+/).length <= 6 && !/[`\\]/.test(l) ? `${pre}**${l}:**` : a);
}
function failuresHTML(list){ return list&&list.length ? `<div class="fails">${list.map(p=>{
  const r = runin(p) || (()=>{ const m = p.match(/^([A-Z][^:.`\\]{2,48}):\s+([\s\S]+)$/); return m && m[1].split(/\s+/).length <= 6 ? [m[1], m[2].charAt(0).toUpperCase() + m[2].slice(1)] : null; })();
  return r ? `<div class="fc"><h3 class="fc-t">${RI(r[0].replace(/[.:]$/,""))}</h3>${RP(labels(r[1]))}</div>` : `<div class="fc">${RP(labels(p))}</div>`; }).join("")}</div>` : ""; }
// "It depends: trade-offs": a decision card per paragraph; "Choose X when ..." sentences become the options
const CHOOSE = /^(Choose|choose|Prefer|prefer|Pick|pick)\s+([\s\S]{2,90}?)(\s+(?:when|if|for|because|unless|where|while|as long as|only when|over)\b[\s\S]*)$/;
function decisionHTML(p){
  let title = "", body = p;
  const r = runin(p); if(r && !/^(Choose|choose|Prefer|Use)\b/.test(r[0])){ title = r[0].replace(/[.:]$/,""); body = r[1]; }
  const chunks = body.split(/(?<=[.;!?])\s+(?=(?:Choose|choose|Prefer|prefer)\b)/);
  let intro = /^(Choose|choose|Prefer|prefer)\b/.test(chunks[0]) ? "" : chunks.shift();
  // a one-sentence lead before the options ("Bloom filter, cuckoo or xor filter, or an exact set.") is the card's title
  if(!title && intro && chunks.length && !/[.?!]\s/.test(intro.trim().slice(0,-1)) && intro.split(/\s+/).length <= 14){ title = intro.trim().replace(/[.:]$/,""); intro = ""; }
  const opts = chunks.map(c=>{ c = c.replace(/;$/, "."); c = c.charAt(0).toUpperCase() + c.slice(1); const m = c.match(CHOOSE);
    return `<li>${m && !/[`*\\]/.test(m[2]) ? RP(`${m[1].charAt(0).toUpperCase()+m[1].slice(1)} **${m[2]}**${m[3]}`) : RP(c)}</li>`; });
  return `<div class="dc">${title?`<h3 class="dc-t">${RI(title)}</h3>`:""}${intro?RP(intro, {cls:"dc-intro"}):""}${opts.length?`<ul class="dc-opts">${opts.join("")}</ul>`:""}</div>`;
}
function tradeoffsHTML(list){ return list&&list.length ? `<div class="tradeoffs">${list.map(decisionHTML).join("")}</div>` : ""; }
// worked examples: "Step 3: ..." paragraphs get a numbered marker on a rail; short topic sentences become run-in heads
function exampleHTML(list){
  return `<div class="example">${(list||[]).map(p=>{ const m = p.match(/^Step\s+(\d+)\s*[.:)—-]?\s+([\s\S]*)$/);
    return m ? `<div class="ex-step"><span class="ex-n" aria-hidden="true">${m[1]}</span>${RP(m[2].charAt(0).toUpperCase()+m[2].slice(1), {pre:`<span class="sr">Step ${m[1]}: </span>`})}</div>` : RIN(p); }).join("")}</div>`;
}
function quizHTML(list, id){ const inDeck = id && Store.me.review[id+"#0"]; return list&&list.length ? `<p class="stand-sum">Try to answer each one in your head first, then open it to check. ${id?(inDeck?"These questions are in your review deck; they come back in the You tab when they are due.":`<button type="button" class="btn" data-enroll="${id}" style="margin-left:4px">Add to my review deck</button>`):""}</p><ol class="quiz">${list.map(q=>{const i=q.indexOf(" || "); return `<li><details><summary>${RI(q.slice(0,i))}</summary>${RP(q.slice(i+4))}</details></li>`;}).join("")}</ol>` : ""; }
// interview questions: expandable cards, numbered, with the answer outline inside
function qaHTML(list, note){ return list&&list.length ? `${note?`<p class="stand-sum">${note}</p>`:""}<ol class="qa-list">${list.map((q,k)=>{const i=q.indexOf(" || "); return `<li class="qa-card"><details><summary><span class="qa-n" aria-hidden="true">Q${k+1}</span><span class="qa-q">${RI(q.slice(0,i))}</span><span class="qa-tg" aria-hidden="true"></span></summary><div class="qa-a"><span class="qa-l">Answer outline</span>${RP(q.slice(i+4))}</div></details></li>`;}).join("")}</ol>` : ""; }
// key terms used in the text: the first use in each section gets a dotted underline and the definition on hover, focus or tap
function termIndex(terms){
  const out = [];
  (terms||[]).forEach(t=>{ const i = t.indexOf(" — "); if(i<0) return; const label = t.slice(0,i), def = t.slice(i+3);
    label.replace(/\s*\(.*?\)\s*/g," ").trim().split(/\s+(?:and|or)\s+|\s*\/\s*|,\s*/).forEach(nm=>{ nm = nm.trim(); if(nm.length>=3 && nm.length<=40) out.push({name:nm, label, def}); }); });
  return out.sort((a,b)=>b.name.length-a.name.length);
}
function markTerms(root, terms){
  const list = termIndex(terms); if(!list.length) return;
  const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![\\w-])(${list.map(t=>reEsc(t.name)).join("|")})(?:s|es)?(?![\\w-])`, "gi");
  const byName = {}; list.forEach(t=>{ const k = t.name.toLowerCase(); byName[k] = byName[k] || t; });
  root.querySelectorAll(".rd-sec").forEach(sec=>{
    if(/^rs-(terms|deeper|notes|stands|built|side|down|here|concepts|quiz|watch)$/.test(sec.id)) return;
    const used = new Set();
    const walker = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT, {acceptNode(n){
      const p = n.parentElement; if(!p || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      return p.closest("code,pre,math,.fx,.tm,h2,h3,a,button,summary,.mf-l,.qa-l,.co-l,.ri,.dmath,figure,.srow,.sgrp,.rd-next,.sr") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }});
    const nodes = []; while(walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n=>{
      const text = n.nodeValue; re.lastIndex = 0; let m, last = 0, frag = null;
      while((m = re.exec(text))){
        const t = byName[m[1].toLowerCase()]; if(!t || used.has(t.label)) continue;
        if(/^[A-Z0-9]{2,}$/.test(t.name) && m[1]!==t.name) continue;      // all-capital terms (BPE, FSDP) match only in capitals
        used.add(t.label); frag = frag || document.createDocumentFragment();
        frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        const b = document.createElement("button"); b.type = "button"; b.className = "tm"; b.textContent = m[0];
        b.dataset.term = t.label; b.dataset.def = t.def; b.setAttribute("aria-describedby", "tm-tip");
        frag.appendChild(b); last = m.index + m[0].length;
      }
      if(frag){ frag.appendChild(document.createTextNode(text.slice(last))); n.parentNode.replaceChild(frag, n); }
    });
  });
}
const TIP = { el:null, for:null, t:null };
function tipShow(b){
  if(!TIP.el){ TIP.el = document.createElement("div"); TIP.el.id = "tm-tip"; TIP.el.className = "tm-tip"; TIP.el.setAttribute("role","tooltip"); TIP.el.hidden = true; document.body.appendChild(TIP.el); }
  clearTimeout(TIP.t); TIP.for = b;
  TIP.el.innerHTML = `<b>${esc(b.dataset.term)}</b>${RI(capFirst(b.dataset.def))}`; TIP.el.hidden = false;
  const w = Math.min(340, innerWidth - 24); TIP.el.style.maxWidth = w + "px";
  const r = b.getBoundingClientRect(), tw = TIP.el.offsetWidth, th = TIP.el.offsetHeight, above = r.top - th - 10 > 60;
  TIP.el.style.left = Math.max(12, Math.min(innerWidth - tw - 12, r.left + r.width/2 - tw/2)) + "px";
  TIP.el.style.top = (above ? r.top - th - 8 : r.bottom + 8) + "px";
  TIP.el.classList.toggle("below", !above);
  document.querySelectorAll(".tm[aria-expanded]").forEach(x=>x.removeAttribute("aria-expanded")); b.setAttribute("aria-expanded","true");
}
function tipHide(now){ clearTimeout(TIP.t); const go = ()=>{ if(TIP.el) TIP.el.hidden = true; if(TIP.for) TIP.for.removeAttribute("aria-expanded"); TIP.for = null; }; if(now) go(); else TIP.t = setTimeout(go, 150); }
const tipOpen = () => !!(TIP.el && !TIP.el.hidden);
document.addEventListener("mouseover", e=>{ const b = e.target.closest && e.target.closest(".tm"); if(b && matchMedia("(hover:hover)").matches) tipShow(b); else if(TIP.for && !(e.target.closest && e.target.closest(".tm-tip")) && document.activeElement!==TIP.for) tipHide(); });
document.addEventListener("focusin", e=>{ const b = e.target.closest && e.target.closest(".tm"); if(b) tipShow(b); else if(TIP.for) tipHide(true); });
document.addEventListener("click", e=>{ const b = e.target.closest && e.target.closest(".tm"); if(b){ if(TIP.for===b && tipOpen() && !matchMedia("(hover:hover)").matches) tipHide(true); else tipShow(b); } else if(TIP.for && !(e.target.closest && e.target.closest(".tm-tip"))) tipHide(true); });
// side table of contents with the current section (wide screens), and the current section in the reader bar
function sideTOC(el){
  const old = el.querySelector(".rd-side"); if(old) old.remove();
  const toc = el.querySelector(".rd-wrap .toc"); if(!toc) return;
  const nav = document.createElement("nav"); nav.className = "rd-side"; nav.setAttribute("aria-label", "On this page");
  nav.innerHTML = `<p class="rs-h">On this page</p><ol>${[...toc.querySelectorAll("a")].map(a=>`<li><a href="${a.getAttribute("href")}" data-jump="${a.dataset.jump}">${a.innerHTML}</a></li>`).join("")}</ol>`;
  el.appendChild(nav); spy.last = undefined;
}
function spy(){
  const el = $("reader"); if(!el || el.hidden) return;
  const secs = el.querySelectorAll(".rd-sec"); let cur = null;
  for(const s of secs){ if(s.getBoundingClientRect().top < 150) cur = s; else break; }
  const id = cur ? cur.id : null;
  if(spy.last === id) return; spy.last = id;
  el.querySelectorAll(".rd-side a").forEach(a=>{ if(a.dataset.jump===id) a.setAttribute("aria-current","location"); else a.removeAttribute("aria-current"); });
  const rc = $("rcur"); if(rc){ const h = cur && cur.querySelector("h2 .h2-t"); rc.textContent = h ? h.textContent : ""; }
}

/* step-by-step animation: "== caption" starts a frame, the following lines are its drawing */
const ANIM = {}; let animSeq = 0, animObs = null;
function animHTML(lines){
  if(!lines||!lines.length) return "";
  const frames=[]; lines.forEach(l=>{ if(l.startsWith("== ")) frames.push({c:l.slice(3).trim(), d:[]}); else if(frames.length) frames[frames.length-1].d.push(l.replace(/\s+$/,"")); });
  if(!frames.length) return "";
  const ind = Math.min(...frames.flatMap(f=>f.d.filter(x=>x.trim()).map(x=>x.match(/^ */)[0].length)).concat([99]));
  const rows = Math.max(...frames.map(f=>f.d.length));
  frames.forEach(f=>{ f.d = f.d.map(x=>x.slice(Math.min(ind, x.match(/^ */)[0].length))); while(f.d.length<rows) f.d.push(""); });
  const id = "anim"+(++animSeq); ANIM[id] = {frames, k:0, t:null, seen:false};
  return `<figure class="anim" id="${id}" tabindex="0" aria-label="Step-by-step animation, ${frames.length} frames. Left and right arrow keys step through it."><figcaption class="an-cap" aria-live="polite"><span class="an-no mono">1</span>${esc(frames[0].c)}</figcaption><div class="an-stage"><pre>${esc(frames[0].d.join("\n"))}</pre></div><div class="an-ctl"><button type="button" class="btn" data-anim="prev" disabled>← Back</button><button type="button" class="btn primary" data-anim="play" aria-pressed="false">Play</button><button type="button" class="btn" data-anim="next">Next →</button><button type="button" class="btn" data-anim="restart">Restart</button><span class="an-k mono">frame 1 of ${frames.length}</span></div><div class="an-dots" aria-hidden="true">${frames.map((f,i)=>`<span${i===0?' class="on"':""}></span>`).join("")}</div></figure>`;
}
function animShow(id, k){
  const a=ANIM[id], el=document.getElementById(id); if(!a||!el) return;
  a.k = Math.max(0, Math.min(a.frames.length-1, k)); const f=a.frames[a.k];
  el.querySelector(".an-cap").innerHTML = `<span class="an-no mono">${a.k+1}</span>${esc(f.c)}`;
  el.querySelector(".an-stage pre").textContent = f.d.join("\n");
  el.querySelector(".an-k").textContent = `frame ${a.k+1} of ${a.frames.length}`;
  el.querySelector('[data-anim="prev"]').disabled = a.k===0;
  el.querySelector('[data-anim="next"]').disabled = a.k===a.frames.length-1;
  el.querySelectorAll(".an-dots span").forEach((s,i)=>s.classList.toggle("on", i===a.k));
}
function animStop(id){ const a=ANIM[id]; if(!a) return; clearInterval(a.t); a.t=null; const b=document.querySelector(`#${id} [data-anim="play"]`); if(b){ b.textContent="Play"; b.setAttribute("aria-pressed","false"); } }
function animPlay(id){
  const a=ANIM[id]; if(!a) return; animStop(id);
  if(a.k>=a.frames.length-1) animShow(id, 0);
  const b=document.querySelector(`#${id} [data-anim="play"]`); if(b){ b.textContent="Pause"; b.setAttribute("aria-pressed","true"); }
  a.t = setInterval(()=>{ if(!document.getElementById(id)){ clearInterval(a.t); return; } if(a.k>=a.frames.length-1) return animStop(id); animShow(id, a.k+1); }, 1600);
}
function animAct(id, act){
  const a=ANIM[id]; if(!a) return;
  if(act==="play") return a.t ? animStop(id) : animPlay(id);
  animStop(id);
  if(act==="prev") animShow(id, a.k-1); else if(act==="next") animShow(id, a.k+1); else if(act==="restart") animShow(id, 0);
}
function animStopAll(){ if(window.DTSScene) window.DTSScene.stopAll(); Object.keys(ANIM).forEach(id=>{ clearInterval(ANIM[id].t); if(!document.getElementById(id)) delete ANIM[id]; }); if(animObs){ animObs.disconnect(); animObs=null; } }
function animWatch(root){
  // autoplay once when an animation scrolls into view, unless the reader asked for reduced motion
  const els = root.querySelectorAll(".anim"); if(!els.length || reduced || !("IntersectionObserver" in window)) return;
  animObs = new IntersectionObserver(es=>es.forEach(e=>{ const a=ANIM[e.target.id]; if(e.isIntersecting && a && !a.seen){ a.seen=true; animPlay(e.target.id); } }), {threshold:0.6});
  els.forEach(el=>animObs.observe(el));
}
/* animated scenes (web/scene.js) in a concept read: tabs when there is more than one, and links to the visualizers for it */
function watchHTML(id, list){
  const tabs = list.length>1 ? `<div class="sc-tabs" role="tablist" aria-label="Animations">${list.map((s,i)=>`<button type="button" role="tab" class="sc-tab" data-sctab="${i}" aria-selected="${i===0}" tabindex="${i===0?0:-1}">${esc(s.title||s.id)}</button>`).join("")}</div>` : "";
  return `<p class="stand-sum">Step through it with Back and Next (or the arrow keys), or press Play. ${list.length>1?`${list.length} animations: pick one above the drawing.`:""}</p><div class="sc-wrap" data-scenes="${id}">${tabs}<div class="sc-host" role="${list.length>1?"tabpanel":"presentation"}"></div></div><p class="sc-try" data-trycon="${id}" hidden></p>`;
}
function sceneTab(wrap, i){
  const list = (READS[wrap.dataset.scenes]||{}).scenes||[]; if(!list[i] || !window.DTSScene) return null;
  wrap.querySelectorAll(".sc-tab").forEach((b,j)=>{ b.setAttribute("aria-selected", String(j===i)); b.tabIndex = j===i?0:-1; });
  const host = wrap.querySelector(".sc-host"), old = host.firstElementChild && host.firstElementChild.__player; if(old) old.destroy();
  return window.DTSScene.mount(host, list[i], {title: list.length<=1});
}
function mountScenes(root, sceneId){
  let hit = null;
  root.querySelectorAll(".sc-wrap").forEach(w=>{ const list=(READS[w.dataset.scenes]||{}).scenes||[]; const i=Math.max(0, list.findIndex(s=>s.id===sceneId)); const p=sceneTab(w, i); if(p && list[i] && list[i].id===sceneId) hit=p; });
  fillTry(root);
  return hit;
}
function fillTry(root){
  if(!root || !window.DTSAlgo || !window.DTSAlgo.forConcept) return;
  root.querySelectorAll("[data-trycon]").forEach(p=>{ const v=window.DTSAlgo.forConcept(p.dataset.trycon); p.innerHTML = v.map(x=>`<button type="button" data-tryviz="${esc(x.id)}">Try it yourself: ${esc(x.title)}</button>`).join(""); p.hidden = !v.length; });
}
/* architecture patterns in a concept read: one tab per pattern; each panel has the pattern's text and its animated diagram */
function patternsHTML(id, list){
  const tabs = list.length>1 ? `<div class="sc-tabs" role="tablist" aria-label="Architecture patterns">${list.map((x,i)=>`<button type="button" role="tab" class="sc-tab ap-tab" data-aptab="${i}" aria-selected="${i===0}" tabindex="${i===0?0:-1}" id="apt-${i}" aria-controls="app-${i}">${esc(x.title)}</button>`).join("")}</div>` : "";
  const kinds = x => x.kinds.filter(k=>PCATI[k]).map(k=>`<button type="button" class="ap-kind" data-pkind="${esc(k)}" title="${esc(PCATI[k].s)}">${esc(PCATI[k].name)}</button>`).join("");
  const panel = (x,i) => `<div class="ap-panel" id="app-${i}" role="${list.length>1?"tabpanel":"group"}"${list.length>1?` aria-labelledby="apt-${i}"`:` aria-label="${esc(x.title)}"`}${i?" hidden":""}>
    <h3 class="ap-t">${esc(x.title)}</h3>${kinds(x)?`<p class="ap-kinds"><span class="ap-lbl">Pattern</span>${kinds(x)}</p>`:""}
    <p class="ap-when"><b>When to use it.</b> ${RI(x.when)}</p>${P(x.how)}
    <div class="ap-scene" data-apscene="${i}"></div>
    ${x.used?`<p class="ap-used"><b>Used by.</b> ${RI(x.used)}</p>`:""}${x.avoid?`<p class="ap-avoid"><b>Avoid when.</b> ${RI(x.avoid)}</p>`:""}
    ${(x.refs||[]).length?refsHTML(x.refs):""}</div>`;
  return `<p class="stand-sum">How real systems place ${esc(N[id].label)} among other components. ${list.length>1?`${list.length} patterns: pick one above. `:""}Each diagram opens with the whole system and numbered steps; then walk through it one step at a time.</p><div class="ap-wrap" data-pats="${id}">${tabs}${list.map(panel).join("")}</div>`;
}
/* hands-on practice links (content/handson/): places on the web to try the idea, free and open-source first */
const HO_KIND = {playground:"Playground", simulator:"Simulator", puzzles:"Puzzles", exercises:"Exercises", lab:"Lab", ctf:"CTF", game:"Game", dataset:"Dataset", kata:"Kata"};
const HO_ACC = {"open-source":"Open source", "free":"Free", "free-tier":"Free tier"};
function handsonHTML(list){
  const ord = {"open-source":0, "free":1, "free-tier":2};
  return `<p class="stand-sum">Places on the web to try this yourself, free and open-source first. Each opens in a new tab.</p><ul class="ho-list">${list.slice().sort((a,b)=>ord[a.access]-ord[b.access]).map(x=>`<li><a class="ho" href="${esc(x.u)}" target="_blank" rel="noopener noreferrer">
    <span class="ho-t">${esc(x.t)} <span aria-hidden="true">↗</span></span>
    <span class="ho-m"><span class="ho-k">${esc(HO_KIND[x.kind]||x.kind)}</span><span class="ho-a ${esc(x.access)}">${esc(HO_ACC[x.access]||x.access)}</span>${x.w?`<span>${esc(x.w)}</span>`:""}</span>
    <span class="ho-d">${RI(x.d)}</span></a></li>`).join("")}</ul>`;
}
function patTab(wrap, i){
  const list = (READS[wrap.dataset.pats]||{}).patterns||[]; if(!list[i]) return null;
  wrap.querySelectorAll(".ap-tab").forEach((b,j)=>{ b.setAttribute("aria-selected", String(j===i)); b.tabIndex = j===i?0:-1; });
  const cur = wrap.querySelectorAll(".ap-tab")[i], bar = cur && cur.parentNode; if(bar && bar.scrollWidth > bar.clientWidth) bar.scrollTo({left: cur.offsetLeft - 8, behavior: "auto"});
  wrap.querySelectorAll(".ap-panel").forEach((p,j)=>{ p.hidden = j!==i; });
  wrap.querySelectorAll(".ap-scene").forEach(h=>{ const old = h.firstElementChild && h.firstElementChild.__player; if(old) old.destroy(); h.innerHTML=""; });
  const host = wrap.querySelector(`[data-apscene="${i}"]`);
  if(host && window.DTSArch && list[i].arch) return window.DTSArch.mount(host, list[i].arch, {title:list[i].title});
  return host && window.DTSScene && list[i].scene ? window.DTSScene.mount(host, list[i].scene, {title:false}) : null;
}
function mountPatterns(root, at){
  const w = root.querySelector(".ap-wrap"); if(!w) return null;
  const n = ((READS[w.dataset.pats]||{}).patterns||[]).length;
  return patTab(w, at>=0 && at<n ? at : 0);
}
function sec(id, no, title, body, tag){ return body ? `<section class="rd-sec" id="rs-${id}" aria-labelledby="rh-${id}"><h2 id="rh-${id}"><span class="no">${no}</span><span class="h2-t">${title}</span>${tag?`<span class="h2-tag">${tag}</span>`:""}</h2>${body}</section>` : ""; }
function srow(id, reason, dash, meta){ const m=N[id]; return `<button type="button" class="srow" style="--c:${lc(m.l)}" data-read="${id}"><span class="bar${dash?" dash":""}"></span><span><span class="sn">${esc(m.label)}</span><span class="sm">${meta||"L"+m.l}</span>${markHTML(id)}<span class="sr">${esc(reason)}</span></span></button>`; }
function groupByLayer(list, key){
  const g=[[],[],[],[],[],[]]; list.forEach(e=>g[N[e[key]].l].push(e));
  return g.map((a,l)=>a.length?`<div class="sgrp" style="--c:${lc(l)}"><div class="sh"><span class="sw"></span>L${l} · ${esc(LAYERS[l].n)}</div>${a.map(e=>srow(e[key], e.r, e.k==="inspired")).join("")}</div>`:"").join("");
}
function ladderHTML(n){
  const u=under(n.id), upL=aboveByLayer(n.id), max=Math.max(1,...u.map(a=>a.length),...upL);
  const cells = LAYERS.map((L,l)=>{ const c = l===n.l?"this":l<n.l?(upL[l]?upL[l]+" above":""):(u[l].length?u[l].length+" below":""); const v = l===n.l?max:(l<n.l?upL[l]:u[l].length);
    return `<div class="${l===n.l?"on":""}" style="--c:${lc(l)}" title="${esc(L.n)}"><span class="ln">L${l}<i>${c}</i></span><span class="bar" style="width:${Math.max(4,Math.round(100*v/max))}%;${v?"":"opacity:.15"}"></span></div>`; }).join("");
  return `<div class="ladder" aria-hidden="true">${cells}</div><p class="ladder-cap">Stands on ${u.reduce((s,a)=>s+a.length,0)} concepts below it; ${upL.reduce((s,x)=>s+x,0)} concepts above depend on it.</p>`;
}
function actionsHTML(id, col){
  const st = Store.status(id), bm = Store.isBookmarked(id);
  return `<div class="rd-actions" style="--c:${col}"><button type="button" class="btn${st==="read"?" on":""}" data-markread="${id}" aria-pressed="${st==="read"}">${st==="read"?"✓ Read":"Mark as read"}</button><button type="button" class="btn${bm?" on":""}" data-bookmark="${id}" aria-pressed="${bm}">${bm?"★ Saved":"☆ Save"}</button><a class="btn" href="#rs-notes" data-jump="rs-notes" style="text-decoration:none">Notes${Store.me.notes[id]?" · "+Store.me.notes[id]:""}</a></div>`;
}
function notesSec(id, no){ return sec("notes", no, "Your notes", `<div class="notes" id="notes" data-owner="${id}"><p class="empty">Loading…</p></div>`); }
async function fillNotes(id){
  const box=$("notes"); if(!box) return;
  let list=[]; try{ list = await Store.notes(id); }catch(e){ box.innerHTML=`<p class="empty">Could not load notes.</p>`; return; }
  if(!$("notes")||$("notes").dataset.owner!==id) return;
  box.innerHTML = list.map(n=>`<div class="note">${esc(n.body)}<div class="nm"><span>${esc((n.updated_at||n.created_at||"").replace("T"," "))}</span><button type="button" data-delnote="${n.id}">Delete</button></div></div>`).join("") +
    `<label for="nt" style="position:absolute;left:-9999px">New note</label><textarea id="nt" placeholder="What did you learn? What will you try? Notes are ${STANDALONE?"saved in this browser":"saved in your local database"}."></textarea><div><button type="button" class="btn primary" data-addnote="${id}">Save note</button></div>`;
}
/* ---------- learner model: reading goal, review misses (kept in this browser) ---------- */
const GOALS = {learn:"Learning the idea", interview:"Interview prep", work:"Using it at work"};
const lsGet = (k, d) => { try{ const v = localStorage.getItem(k); return v==null ? d : JSON.parse(v); }catch(e){ return d; } };
const lsSet = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} };
const getGoal = () => { const g = lsGet("dts-goal", "learn"); return GOALS[g] ? g : "learn"; };
// section order for each goal; any section not listed keeps its place at the end in default order
const ORDER = {
  learn:     ["value","terms","history","intuition","how","watch","apat","example","case","stands","mistakes","tradeoffs","friction","practice","interview","designs","quiz","handson","problems","built","side","deeper"],
  interview: ["value","terms","intuition","how","watch","interview","designs","tradeoffs","mistakes","quiz","example","case","apat","stands","friction","history","practice","handson","problems","built","side","deeper"],
  work:      ["value","terms","intuition","how","watch","apat","case","practice","tradeoffs","friction","mistakes","example","designs","handson","history","stands","interview","quiz","problems","built","side","deeper"],
};
function goalHTML(where){
  const g = getGoal();
  return `<div class="goal" role="group" aria-label="What are you reading for?"><span class="goal-l">Reading for</span>${Object.entries(GOALS).map(([k,t])=>`<button type="button" class="goal-b${k===g?" on":""}" data-goal="${k}" aria-pressed="${k===g}">${t}</button>`).join("")}${where==="you"?`<span class="goal-n">Changes the order of sections in every read.</span>`:""}</div>`;
}
const missLog = () => lsGet("dts-miss", {});
function logMiss(id){ const m = missLog(); m[id] = (m[id]||0) + 1; lsSet("dts-miss", m); }
function firstUnreadBelow(id){ const e = N[id].kids.find(e=>e.k==="builds" && Store.status(e.t)!=="read"); return e ? e.t : null; }
function weakSpots(){
  const m = missLog(), rv = Store.me.review||{};
  return Object.keys(m).filter(id=>N[id] && Object.entries(rv).some(([k,v])=>k.startsWith(id+"#") && v[0]<=2)).sort((a,b)=>m[b]-m[a]).slice(0,5);
}
function weakHTML(ids, intro){
  if(!ids.length) return "";
  return `<div class="weak"><p class="weak-h">${intro}</p>${ids.map(id=>{ const b = firstUnreadBelow(id), n = N[id];
    return `<div class="weak-r"><button type="button" class="essay-link" style="--c:${lc(n.l)}" data-read="${id}">${esc(n.label)}</button>${b?`<span class="weak-b">· read first: <button type="button" class="essay-link" style="--c:${lc(N[b].l)}" data-read="${b}">${esc(N[b].label)}</button></span>`:""}</div>`; }).join("")}</div>`;
}
/* ---------- reading aids: prerequisites, predict first, quick check, case studies, designs ---------- */
function prereqHTML(downs){
  if(!downs.length) return "";
  const miss = downs.filter(e=>Store.status(e.t)!=="read"), done = downs.length - miss.length;
  if(!miss.length) return `<p class="prereq-ok">You have read all ${downs.length} ideas this one stands on directly.</p>`;
  return `<div class="prereq"><p class="prereq-h">Read first if these are new to you <span class="mono">${done} of ${downs.length} read</span></p><div class="prereq-l">${miss.slice(0,3).map(e=>{const m=N[e.t]; return `<button type="button" class="prereq-i" style="--c:${lc(m.l)}" data-read="${m.id}"><span class="nt">${esc(m.label)} <span class="mono">L${m.l} · ${m.rm} min</span></span><span class="nr">${esc(e.r||m.m)}</span></button>`;}).join("")}</div></div>`;
}
const qParts = q => { const i = q.indexOf(" || "); return [q.slice(0,i), q.slice(i+4)]; };
function predictHTML(quiz){
  if(!quiz || !quiz.length) return "";
  return `<div class="predict"><p class="predict-h">Before you read: guess first</p><p class="predict-q">${RI(qParts(quiz[0])[0])}</p><p class="predict-n">Make a guess, even a rough one. A guess made before reading helps you remember the answer when you meet it below.</p></div>`;
}
function checkpointHTML(quiz){
  if(!quiz || quiz.length < 2) return "";
  return `<div class="checkpoint"><p class="cp-h">Quick check</p><p class="predict-n">Answer from memory before you scroll on. Recalling an idea right after reading it fixes it far better than reading it again.</p><ol class="quiz">${quiz.slice(0,2).map(q=>{const [a,b]=qParts(q); return `<li><details><summary>${RI(a)}</summary>${RP(b)}</details></li>`;}).join("")}</ol></div>`;
}
function casesHTML(list){
  return `<p class="stand-sum">Real systems, from the company's own write-up. Read the problem, guess what you would build, then open the rest.</p>` + list.map(c=>{
    const [org, yr, t, prob, built, res, lesson, u] = c.split(" | ").map(x=>x.trim());
    return `<div class="case"><p class="case-m"><span class="case-org">${esc(org)}</span><span class="mono">${esc(yr)}</span></p><h3 class="case-t">${RI(t)}</h3><p><b>The problem.</b> ${RI(prob)}</p><details class="case-d"><summary>What they built and what happened</summary><p><b>What they built.</b> ${RI(built)}</p><p><b>The result.</b> ${RI(res)}</p><p class="case-l"><b>The lesson.</b> ${RI(lesson)}</p><p class="case-src"><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">Read the source ↗</a></p></details></div>`;
  }).join("");
}
function designsHTML(id){
  const list = USES[id]||[];
  return `<p class="stand-sum">System design questions where ${esc(N[id].label)} is one of the parts. Applying an idea to a new problem is the best test that you understand it.</p><div class="rd-next">${list.map(did=>{const d=DES[did]; return `<button type="button" class="ncard" data-design="${did}"><span class="nk">${esc(d.category||"")}${d.level?" · "+esc(d.level):""}${d.rm?" · "+d.rm+" min":""}</span><span class="nt">${esc(d.title)}</span></button>`;}).join("")}</div>`;
}
const pmPins = id => { const c = hasPM() && (PMS().concepts||{})[id]; return c ? c[0]+c[1] : 0; };
function nodeRead(n, r, ctx){
  const rd = r.rd, downs = n.kids.filter(e=>e.k==="builds"), insp = n.kids.filter(e=>e.k==="inspired");
  const ups = n.pars.slice().sort((a,b)=>N[a.s].l-N[b.s].l||byLabel(N[a.s],N[b.s]));
  const u = under(n.id), tot = u.reduce((s,a)=>s+a.length,0), lays = u.map((a,l)=>a.length?l:-1).filter(l=>l>=0);
  let h = `<div class="rd-eye"><span class="lpill" style="--c:${lc(n.l)}"><span class="sw"></span>L${n.l} · ${esc(LAYERS[n.l].n)}</span><span>${esc(n.cat)}</span>${n.y?`<span class="mono">${n.y.startsWith("-")?esc(n.y.slice(1))+" BCE":esc(n.y)}</span>`:""}<span class="mono">${n.rm} min read</span>${n.deep?`<span class="kind" style="margin:0">deep read</span>`:""}</div>
  <h1>${esc(n.label)}</h1><p class="rd-sub">${esc(n.m)}</p>${n.st?`<p class="status">${esc(n.st)}</p>`:""}`;
  h += actionsHTML(n.id, lc(n.l));
  if(ctx) h += `<div class="rd-ctx"><b>${esc(ctx.k)}</b>${RI(ctx.t)}</div>`;
  h += ladderHTML(n);
  if(TAUGHT[n.id]) h += `<p class="ladder-cap">Taught in ${taughtBy(n.id).map(([x, codes])=>`${esc(x.short)} ${codes.map(code=>`<button type="button" class="essay-link" style="display:inline;--c:${lc(n.l)}" data-course="${esc(code)}">${esc(courseShort(code))}</button>`).join(", ")}`).join("; ")}.</p>`;
  h += prereqHTML(downs);
  h += goalHTML("read");
  const B = {
    value:    ["Why it exists", ()=>P(rd.value,"lead")],
    terms:    rd.terms && ["Key terms", ()=>termsHTML(rd.terms)],
    history:  rd.history && ["How we got here", ()=>P(rd.history)],
    intuition:["Why it makes sense", ()=>(rd.intuition&&rd.intuition.length?RP(rd.intuition[0], {cls:"rd-quote", noCallout:true})+P(rd.intuition.slice(1)):"")],
    how:      ["How it works", ()=>predictHTML(rd.quiz) + P(rd.how) + figHTML(rd) + animHTML(rd.animation) + checkpointHTML(rd.quiz)],
    watch:    (r.scenes||[]).length && ["Watch it work", ()=>watchHTML(n.id, r.scenes)],
    apat:     (r.patterns||[]).length && ["Architecture patterns", ()=>patternsHTML(n.id, r.patterns), r.patterns.length+" pattern"+(r.patterns.length===1?"":"s")],
    example:  rd.example && ["A worked example", ()=>exampleHTML(rd.example)],
    case:     rd.case && ["Case studies", ()=>casesHTML(rd.case), rd.case.length+" real system"+(rd.case.length===1?"":"s")],
    stands:   (downs.length||insp.length) && ["What it stands on", ()=>`<p class="stand-sum">${esc(n.label)} rests directly on ${downs.length} idea${downs.length===1?"":"s"}. Counting everything beneath those, it stands on ${tot} concepts across ${lays.length} layer${lays.length===1?"":"s"} (${lays.map(l=>"L"+l).join(", ")}). Each line says what that lower layer contributes.</p>` +
      groupByLayer(downs,"t") + (insp.length?`<div class="sgrp" style="--c:var(--muted)"><div class="sh"><span class="sw"></span>Borrowed ideas (analogies, not mechanisms)</div>${insp.map(e=>srow(e.t,e.r,true)).join("")}</div>`:"")],
    mistakes: rd.mistakes && ["Common misunderstandings", ()=>mistakesHTML(rd.mistakes)],
    tradeoffs:rd.tradeoffs && ["It depends: trade-offs", ()=>tradeoffsHTML(rd.tradeoffs)],
    friction: ["Where it still hurts", ()=>P(rd.friction)],
    practice: rd.practice && ["In practice", ()=>P(rd.practice)],
    interview:rd.interview && ["In the interview", ()=>qaHTML(rd.interview, "Questions a staff-level interviewer asks about this. Say your answer out loud first, then open it to compare."), "Staff level"],
    designs:  USES[n.id] && ["Use it in a design", ()=>designsHTML(n.id), USES[n.id].length+" question"+(USES[n.id].length===1?"":"s")],
    quiz:     rd.quiz && ["Check yourself", ()=>quizHTML(rd.quiz, n.id)],
    handson:  (r.handson||[]).length && ["Practice it yourself", ()=>handsonHTML(r.handson), r.handson.length+" link"+(r.handson.length===1?"":"s")],
    problems: pmPins(n.id) && ["Problems that use this", ()=>`<div class="pm-pins" data-pmpins="${n.id}"><p class="empty">Loading the problem map…</p></div>`, pmPins(n.id).toLocaleString("en-US")+" problems"],
    built:    ups.length && ["What's built on it", ()=>`<p class="stand-sum">${ups.length} concept${ups.length===1?"":"s"} use ${esc(n.label)} directly.</p>` + groupByLayer(ups,"s")],
    side:     n.side.length && ["Neighbours", ()=>n.side.map(s=>srow(s.o, s.r, false, SIDE[s.t]||s.t)).join("")],
    deeper:   ["Go deeper", ()=>refsHTML(r.refs)],
  };
  const order = ORDER[getGoal()].concat(ORDER.learn).filter((k,i,a)=>a.indexOf(k)===i && B[k]);
  h += `<nav class="toc" aria-label="Sections">${order.map(k=>`<a href="#rs-${k}" data-jump="rs-${k}">${B[k][0]}</a>`).join("")}<a href="#rs-notes" data-jump="rs-notes">Notes</a></nav>`;
  let no=0; const NO=()=>String(++no).padStart(2,"0");
  order.forEach(k=>{ const [title, body, tag] = B[k]; h += sec(k, NO(), title, body(), tag); });
  h += notesSec(n.id, NO());
  if(downs.length) h += sec("down", "↓", "Read one layer down", `<div class="rd-next">${downs.map(e=>{const m=N[e.t]; return `<button type="button" class="ncard" style="--c:${lc(m.l)}" data-read="${m.id}"><span class="nk">L${m.l} · ${m.rm} min ${markHTML(m.id)}</span><span class="nt">${esc(m.label)}</span><span class="nr">${esc(m.m)}</span></button>`;}).join("")}</div>`);
  return h;
}
function essayRead(l, r){
  const rd = r.rd, cats = [...new Set(byLayer[l].map(n=>n.cat))], top = byLayer[l].slice().sort((a,b)=>b.indeg-a.indeg).slice(0,12);
  let h = `<div class="rd-eye"><span class="lpill" style="--c:${lc(l)}"><span class="sw"></span>Layer ${l} of 5</span><span class="mono">${LAYERS[l].rm} min read</span><span>${byLayer[l].length} concepts</span></div>
  <h1>${esc(LAYERS[l].n)}</h1><p class="rd-sub">${esc(LAYERS[l].d)}</p>${actionsHTML("L"+l, lc(l))}
  <div class="ladder" aria-hidden="true">${LAYERS.map((L,i)=>`<div class="${i===l?"on":""}" style="--c:${lc(i)}"><span class="ln">L${i}<i>${byLayer[i].length}</i></span><span class="bar" style="width:${Math.round(100*byLayer[i].length/150)}%"></span></div>`).join("")}</div>
  <nav class="toc" aria-label="Sections">${[["value","What this layer adds"],rd.terms&&["terms","Key terms"],rd.history&&["history","How we got here"],["how","How the layers below support it"],rd.example&&["example","A worked example"],["intuition","Why it makes sense"],rd.mistakes&&["mistakes","Common misunderstandings"],rd.tradeoffs&&["tradeoffs","It depends: trade-offs"],["friction","Where it still hurts"],rd.practice&&["practice","How to use this layer"],rd.interview&&["interview","In the interview"],rd.quiz&&["quiz","Check yourself"],["here","What lives here"],["deeper","Go deeper"],["notes","Notes"]].filter(Boolean).map(([id,t])=>`<a href="#rs-${id}" data-jump="rs-${id}">${t}</a>`).join("")}</nav>`;
  let no=0; const NO=()=>String(++no).padStart(2,"0");
  h += sec("value",NO(),"What this layer adds", P(rd.value,"lead"));
  if(rd.terms) h += sec("terms",NO(),"Key terms", termsHTML(rd.terms));
  if(rd.history) h += sec("history",NO(),"How we got here", P(rd.history));
  h += sec("how",NO(),"How the layers below support it", P(rd.how) + figHTML(rd) + animHTML(rd.animation));
  if(rd.example) h += sec("example",NO(),"A worked example", exampleHTML(rd.example));
  h += sec("intuition",NO(),"Why it makes sense", rd.intuition&&rd.intuition.length?RP(rd.intuition[0], {cls:"rd-quote", noCallout:true})+P(rd.intuition.slice(1)):"");
  if(rd.mistakes) h += sec("mistakes",NO(),"Common misunderstandings", mistakesHTML(rd.mistakes));
  if(rd.tradeoffs) h += sec("tradeoffs",NO(),"It depends: trade-offs", tradeoffsHTML(rd.tradeoffs));
  h += sec("friction",NO(),"Where it still hurts", P(rd.friction));
  if(rd.practice) h += sec("practice",NO(),"How to use this layer", P(rd.practice));
  if(rd.interview) h += sec("interview",NO(),"In the interview", qaHTML(rd.interview), "Staff level");
  if(rd.quiz) h += sec("quiz",NO(),"Check yourself", quizHTML(rd.quiz));
  h += sec("here",NO(),"What lives here", `<p class="stand-sum">The most depended-on concepts in this layer, then everything by area. Each opens its own read.</p><div class="sgrp" style="--c:${lc(l)}"><div class="sh"><span class="sw"></span>Most depended-on</div>${top.map(n=>srow(n.id, n.m, false, n.indeg+" use it")).join("")}</div>` +
    cats.map(c=>`<div class="agrp"><h3>${esc(c)}</h3><div class="chips">${byLayer[l].filter(n=>n.cat===c).sort(byLabel).map(n=>`<button type="button" class="chip${hubSet.has(n.id)?" hub":""}" style="--c:${lc(l)}" data-read="${n.id}"><span class="sw"></span>${esc(n.label)}${markHTML(n.id)}</button>`).join("")}</div></div>`).join(""));
  h += sec("deeper",NO(),"Go deeper", refsHTML(r.refs));
  h += notesSec("L"+l, NO());
  return h;
}
/* ---------------- system design ---------------- */
function conceptMapSVG(ids){
  // the design's concepts in rows by layer (L0 at the top), with the map's links between them
  const set = new Set(ids), PER = 3, BW = 168, BH = 26, GX = 12, LBL = 30, W = LBL + PER*BW + (PER-1)*GX + 8, RG = 22, SG = 12;
  const pos = {}; let y = 12, nodes = "", labels = "";
  for(let l=0; l<6; l++){
    const row = ids.filter(id=>N[id].l===l); if(!row.length) continue;
    labels += `<text x="2" y="${y+17}" class="lt">L${l}</text>`;
    for(let i=0; i<row.length; i+=PER){
      const chunk = row.slice(i, i+PER), wid = chunk.length*BW + (chunk.length-1)*GX, x0 = LBL + (W-LBL-8-wid)/2;
      chunk.forEach((id,j)=>{ const x = x0 + j*(BW+GX); pos[id] = {x, y}; let t = N[id].label; if(t.length>25) t = t.slice(0,24)+"…";
        nodes += `<g class="nd${Store.status(id)==="read"?" read":""}" style="--c:${lc(l)}" data-gread="${id}" tabindex="0" role="button" aria-label="${esc(N[id].label)}"><title>${esc(N[id].label)} · L${l}</title><rect x="${x}" y="${y}" width="${BW}" height="${BH}" rx="6"/><text x="${x+BW/2}" y="${y+17}" text-anchor="middle">${esc(t)}</text></g>`; });
      y += BH + SG;
    }
    y += RG - SG;
  }
  let edges = "";
  DATA.edges.forEach(e=>{ if(!set.has(e.s)||!set.has(e.t)) return; const a=pos[e.s], b=pos[e.t];
    if(a.y===b.y){ const x1=a.x+BW/2, x2=b.x+BW/2; edges += `<path class="${e.k==="inspired"?"insp":""}" d="M${x1},${a.y+BH} C${x1},${a.y+BH+16} ${x2},${b.y+BH+16} ${x2},${b.y+BH}"/>`; return; }
    const [u,d] = a.y<b.y?[a,b]:[b,a], x1=u.x+BW/2, y1=u.y+BH, x2=d.x+BW/2, y2=d.y;
    edges += `<path class="${e.k==="inspired"?"insp":""}" d="M${x1},${y1} C${x1},${(y1+y2)/2} ${x2},${(y1+y2)/2} ${x2},${y2}"/>`; });
  const H = y + 4;
  return `<div class="cmap"><svg class="ego" viewBox="0 0 ${W} ${H}" width="${W}" role="img" aria-label="Concept map: the concepts this design uses, by layer, with the links between them">${edges}${labels}${nodes}</svg></div>`;
}
function designConceptsHTML(d){
  const ids = d.concepts.filter(id=>N[id]), g=[[],[],[],[],[],[]]; ids.forEach(id=>g[N[id].l].push(id));
  const mins = ids.reduce((s,id)=>s+N[id].rm,0), read = ids.filter(id=>Store.status(id)==="read").length;
  return `<p class="stand-sum">${ids.length} concepts from the map, grouped by layer${read?` · ${read} already read`:""}. Open one to read it, then come back with Back.</p>` +
    g.map((a,l)=>a.length?`<div class="ugrp"><div class="uh" style="--c:${lc(l)}"><span class="sw"></span>L${l} · ${esc(LAYERS[l].n)}</div><div class="chips">${a.map(id=>`<button type="button" class="chip" style="--c:${lc(l)}" data-read="${id}"><span class="sw"></span>${esc(N[id].label)}${markHTML(id)}</button>`).join("")}</div></div>`:"").join("") +
    `<h3 class="cm-h">Concept map</h3><p class="stand-sum">Rows are layers, from tools (top) to first principles (bottom). Lines are the map's "built on" links between these concepts.</p>${conceptMapSVG(ids)}` +
    `<div class="btnrow" style="margin-top:10px"><button type="button" class="btn primary" data-dstudy="${d.id}">Study these concepts · ${ids.length} reads · ${mins} min</button></div>`;
}
// API and data model paragraphs: a leading call signature, {field, ...} shapes and quoted keys such as "rl:{rule_id}:{id}" read as code
function codeish(p){
  if(p.includes("`") || p.startsWith("```")) return p;
  p = p.replace(/^([a-z_][\w.]*\([^()]{0,80}\))(?=[\s:.,])/, "`$1`")
       .replace(/(\sreturns?\s+)(\{[^{}]{1,90}\})/g, "$1`$2`")
       .replace(/"([^"\s`]{2,60})"/g, (a, k) => /[:{}\/_#]/.test(k) ? "`" + k + "`" : a);
  // snake_case field names (ad_id, event_ts) outside the code spans made above
  return p.split(/(`[^`]*`)/).map((x, i) => i % 2 ? x : x.replace(/(^|[\s(,=])([a-z][a-z0-9]*(?:_[a-z0-9]+)+)(?=[\s),.;:=]|$)/g, "$1`$2`")).join("");
}
function designRead(d){
  const rd = d.rd, nc = d.concepts.filter(id=>N[id]).length;
  let h = `<div class="rd-eye"><span class="lpill" style="--c:var(--fg)"><span class="sw"></span>System design</span><span>${esc(d.category)}</span>${d.level?`<span>${esc(d.level)}</span>`:""}<span class="mono">${d.rm} min read</span><span>${nc} concepts</span></div>
  <h1>${esc(d.title)}</h1>`;
  h += `<div class="rd-actions" style="--c:var(--fg)"><button type="button" class="btn" data-dstudy="${d.id}">Study these concepts</button><a class="btn" href="#rs-concepts" data-jump="rs-concepts" style="text-decoration:none">Concepts it uses · ${nc}</a></div>`;
  const toc = [["summary","Summary"],rd.requirements&&["requirements","Requirements"],rd.estimates&&["estimates","Estimates"],rd.api&&["api","API"],rd.datamodel&&["datamodel","Data model"],rd.design&&["design","High-level design"],rd.deepdive&&["deepdive","Deep dives"],rd.tradeoffs&&["tradeoffs","Trade-offs"],rd.failures&&["failures","Failure modes"],rd.evolution&&["evolution","Evolution"],rd.followups&&["followups","Interview follow-ups"],["concepts","Concepts it uses"],d.refs&&d.refs.length&&["deeper","Sources"]].filter(Boolean);
  h += `<nav class="toc" aria-label="Sections">${toc.map(([id,t])=>`<a href="#rs-${id}" data-jump="rs-${id}">${t}</a>`).join("")}</nav>`;
  let no=0; const NO=()=>String(++no).padStart(2,"0");
  h += sec("summary", NO(), "Summary", P(rd.summary,"lead"));
  if(rd.requirements) h += sec("requirements", NO(), "Requirements", PR(rd.requirements));
  if(rd.estimates) h += sec("estimates", NO(), "Back-of-the-envelope estimates", `<div class="example estimates">${PR(rd.estimates)}</div>`);
  if(rd.api) h += sec("api", NO(), "API", `<div class="apilist">${rd.api.map(p=>{ const m=p.match(/^((?:GET|POST|PUT|PATCH|DELETE)\s+\S+?(?:\s+\([^)]{1,40}\))?)\.?\s+([A-Z][\s\S]*)$/); return m?RP(m[2], {pre:`<code class="ep">${esc(m[1])}</code> `}):RIN(codeish(p)); }).join("")}</div>`);
  if(rd.datamodel) h += sec("datamodel", NO(), "Data model", rd.datamodel.map(p=>RIN(codeish(p))).join(""));
  // a design with a flow gets the architecture diagram (web/arch.js); the ASCII drawing and text animation stay for the others
  if(rd.design||rd.diagram||rd.animation||rd.arch) h += sec("design", NO(), "High-level design", PR(rd.design) + (rd.arch && window.DTSArch ? `<div class="ap-scene" data-darch="1"></div>` : diagramHTML(rd.diagram) + animHTML(rd.animation)));
  if(rd.deepdive) h += sec("deepdive", NO(), "Deep dives", rd.deepdive.map(p=>RIN(labels(p))).join(""));
  if(rd.tradeoffs) h += sec("tradeoffs", NO(), "It depends: trade-offs", tradeoffsHTML(rd.tradeoffs));
  if(rd.failures) h += sec("failures", NO(), "Failure modes", failuresHTML(rd.failures));
  if(rd.evolution) h += sec("evolution", NO(), "Evolution: from 1,000 to 1 billion users", rd.evolution.map(p=>RIN(labels(p))).join(""));
  if(rd.followups) h += sec("followups", NO(), "Interview follow-ups", qaHTML(rd.followups, "What the interviewer asks next. Answer out loud first, then open it to compare."), "Staff level");
  h += sec("concepts", NO(), "Concepts it uses", designConceptsHTML(d));
  if(d.refs&&d.refs.length) h += sec("deeper", NO(), "Sources", refsHTML(d.refs));
  return h;
}
function renderDesign(){
  const el = $("v-design");
  if(!DESIGNS.length){ el.innerHTML = `<h2 class="vh">System design</h2><p class="vsub">No design questions yet. Add files to content/design/ and run python3 tools/build.py.</p>`; return; }
  const cats = DES_CATS.filter(c=>DESIGNS.some(d=>d.category===c)).concat([...new Set(DESIGNS.map(d=>d.category))].filter(c=>!DES_CATS.includes(c)));
  const card = d => { const ids=d.concepts.filter(id=>N[id]), g=[0,1,2,3,4,5].map(l=>ids.filter(id=>N[id].l===l).length);
    return `<button type="button" class="dcard" data-design="${d.id}"><span class="tt">${esc(d.title)}</span><span class="ts">${esc(d.level||"")} · ${d.rm} min · ${ids.length} concepts</span><span class="dsum">${esc(RICH?RICH.plain(d.summary||""):d.summary||"")}</span><span class="under" aria-hidden="true">${g.map((k,l)=>k?`<span style="background:${lc(l)};flex:${k}"></span>`:"").join("")}</span></button>`; };
  el.innerHTML = `<h2 class="vh">System design</h2><p class="vsub">${DESIGNS.length} interview question${DESIGNS.length===1?"":"s"}, each worked through: requirements, estimates with the arithmetic, API, data model, the design, deep dives, trade-offs, failure modes and the follow-up questions. Every design links to the concepts it uses, so you can study what it stands on.</p>` +
    cats.map(c=>`<h3 class="ysec">${esc(c)}</h3><div class="dgrid">${DESIGNS.filter(d=>d.category===c).map(card).join("")}</div>`).join("");
}
/* ---------------- architecture patterns: the catalog by family, with every concept that implements each pattern ---------------- */
function renderArch(){
  const el = $("v-architecture"), fam = PFAMS.includes(state.pfam) ? state.pfam : "";
  if(!PCAT.length){ el.innerHTML = `<h2 class="vh">Architecture patterns</h2><p class="vsub">No patterns yet. Add files to content/patterns/ and run python3 tools/build.py.</p>`; return; }
  const ncon = new Set(PATS.map(x=>x.concept)).size;
  // one chip per concept (a concept can implement a pattern more than once); it opens the concept's first such pattern
  const impl = c => { const by = {}; (PIMPL[c.id]||[]).forEach(x=>(by[x.concept]=by[x.concept]||[]).push(x));
    return Object.values(by).map(xs=>{ const x=xs[0], m=N[x.concept]; return `<button type="button" class="chip" style="--c:${lc(m.l)}" data-patopen="${x.concept}/${x.i}" title="${esc(xs.map(y=>y.title).join("; "))}"><span class="sw"></span>${esc(m.label)}${xs.length>1?` <span class="mono" style="color:var(--muted);font-size:11px">×${xs.length}</span>`:""}</button>`; }); };
  const card = c => { const ch = impl(c), ref = c.ref||{};
    return `<div class="dcard ap-cat${state.pkind===c.id?" on":""}" id="apc-${esc(c.id)}"><span class="tt">${esc(c.name)}</span><span class="ts">${ch.length} concept${ch.length===1?"":"s"}</span><span class="ap-sum">${esc(c.s)}</span>
      ${ref.t?`<span class="ap-src">${esc(KIND[ref.k]||ref.k||"")} · ${ref.u?`<a href="${esc(ref.u)}" target="_blank" rel="noopener noreferrer">${esc(ref.t)}</a>`:esc(ref.t)} · ${esc(ref.w||"")}</span>`:""}
      ${ch.length?`<div class="chips ap-impl">${ch.slice(0,10).join("")}${ch.length>10?`<details><summary>${ch.length-10} more</summary><div class="chips">${ch.slice(10).join("")}</div></details>`:""}</div>`:""}</div>`; };
  const other = PATS.filter(x=>!x.kinds.some(k=>PCATI[k]));
  el.innerHTML = `<h2 class="vh">Architecture patterns</h2><p class="vsub">${PCAT.length} canonical patterns in ${PFAMS.length} families, from the Azure Architecture Center, Patterns of Distributed Systems, Enterprise Integration Patterns, microservices.io and the original papers. ${PATS.length} worked patterns on ${ncon} concepts show where each one appears in real systems, with an animated diagram. Pick a concept to open its pattern.</p>
    <div class="filters" role="group" aria-label="Pattern family"><button type="button" data-pfam="" aria-pressed="${!fam}">All · ${PCAT.length}</button>${PFAMS.map(f=>`<button type="button" data-pfam="${esc(f)}" aria-pressed="${fam===f}">${esc(f)} · ${PCAT.filter(c=>c.fam===f).length}</button>`).join("")}</div>` +
    PFAMS.filter(f=>!fam||f===fam).map(f=>`<h3 class="ysec">${esc(f)}</h3><div class="dgrid">${PCAT.filter(c=>c.fam===f).map(card).join("")}</div>`).join("") +
    (other.length && !fam ? `<h3 class="ysec">Other patterns · ${other.length}</h3><div class="chips">${other.map(x=>`<button type="button" class="chip" style="--c:${lc(N[x.concept].l)}" data-patopen="${x.concept}/${x.i}"><span class="sw"></span>${esc(N[x.concept].label)}: ${esc(x.title)}</button>`).join("")}</div>` : "");
  if(state.pkind){ const t = $("apc-"+state.pkind); if(t) requestAnimationFrame(()=>t.scrollIntoView({block:"center"})); }
}
function renderAlgoView(){
  const el = $("v-algorithms");
  if(window.DTSAlgo) window.DTSAlgo.render(el, state.algo);
  else el.innerHTML = `<p class="empty">Loading the algorithms…</p>`;
}

function pathRead(ids){
  const all = ids.reduce((s,id)=>s+N[id].nr,0);
  let h = `<div class="rd-eye"><span class="lpill" style="--c:var(--fg)"><span class="sw"></span>Reading list</span><span class="mono">${ids.length} concepts · ${all} sources · about ${ids.reduce((s,id)=>s+N[id].rm,0)} min of reads</span></div>
  <h1>Your path, as a syllabus</h1><p class="rd-sub">${ids.map(id=>esc(N[id].label)).join(" → ")}</p><p class="stand-sum">Read top to bottom: each concept is built on the one after it. Start with the read for each, then pick one source per step.</p><div class="plist">`;
  ids.forEach((id,i)=>{ const n=N[id], r=READS[id]; h += `<div><div class="ph"><span class="lpill" style="--c:${lc(n.l)}"><span class="sw"></span>${i+1} · L${n.l}</span><button type="button" style="--c:${lc(n.l)}" data-read="${n.id}">${esc(n.label)}</button><span class="mono" style="color:var(--muted);font-size:11.5px">${n.rm} min ${markHTML(id)}</span></div>${r?refsHTML(r.refs):""}</div>`; });
  return h + `</div>`;
}
const R = { open:false, cur:null, hist:[], t0:0, secs:0 };
const SEQ = () => R.open && R.cur ? R.cur.seq : null;
function seqNav(){
  const q = R.cur.seq; if(!q || R.cur.type!=="node") return "";
  const i = q.ids.indexOf(R.cur.id); if(i<0) return "";
  const pv = q.ids[i-1], nx = q.ids[i+1];
  return `<div class="seqnav">${pv?`<button type="button" data-rseq="${i-1}"><span class="k">← ${esc(q.name)} · ${i}/${q.ids.length}</span><span class="t">${esc(N[pv].label)}</span></button>`:"<span></span>"}${nx?`<button type="button" class="nx" data-rseq="${i+1}"><span class="k">${esc(q.name)} · ${i+2}/${q.ids.length} →</span><span class="t">${esc(N[nx].label)}</span></button>`:"<span></span>"}</div>`;
}
const curId = () => R.cur ? (R.cur.type==="node" ? R.cur.id : R.cur.type==="layer" ? "L"+R.cur.l : null) : null;
function flushTime(){ const id=curId(); if(id&&R.t0){ const s=(performance.now()-R.t0)/1000; R.secs+=s; R.t0=document.hidden?0:performance.now(); Store.addTime(id, s); } }
document.addEventListener("visibilitychange", ()=>{ if(!R.open) return; if(document.hidden) flushTime(); else R.t0=performance.now(); });
async function renderReader(){
  const el = $("reader"), c = R.cur;
  let title, col, mins, body;
  try{
    animStopAll();
    const need = c.type==="node" ? [c.id] : c.type==="layer" ? ["L"+c.l] : c.type==="design" ? [] : c.ids;
    if(need.some(id=>!READS[id]) || (c.type==="design" && !DES_FULL[c.id])){ el.innerHTML = `<div class="rd-bar"><button type="button" class="btn" data-rback>← Back</button><span class="rt">Loading…</span></div><article class="rd-wrap"><p class="empty">Loading…</p></article>`; }
    if(c.type==="node"){ const n=N[c.id]; col=lc(n.l); title=n.label; mins=n.rm;
      el.style.setProperty("--c", col);
      const r = await Store.read(c.id); if(R.cur!==c) return;
      let ctx=null; const q=c.seq; if(q&&q.notes){ const i=q.ids.indexOf(n.id); if(i>=0&&q.notes[i]) ctx={k:q.name+" · step "+(i+1), t:q.notes[i]}; }
      body = nodeRead(n, r, ctx) + seqNav(); }
    else if(c.type==="layer"){ col=lc(c.l); title="L"+c.l+" · "+LAYERS[c.l].n; mins=LAYERS[c.l].rm; const r = await Store.read("L"+c.l); if(R.cur!==c) return;
      body = essayRead(c.l, r) + `<div class="seqnav">${c.l>0?`<button type="button" data-essay="${c.l-1}"><span class="k">↑ Layer ${c.l-1}</span><span class="t">${esc(LAYERS[c.l-1].n)}</span></button>`:"<span></span>"}${c.l<5?`<button type="button" class="nx" data-essay="${c.l+1}"><span class="k">Layer ${c.l+1} ↓</span><span class="t">${esc(LAYERS[c.l+1].n)}</span></button>`:"<span></span>"}</div>`; }
    else if(c.type==="design"){ col="var(--fg)"; const d0=DES[c.id]; title=d0.title; mins=d0.rm; const d = await Store.design(c.id); if(R.cur!==c) return; body = designRead(d); }
    else { col="var(--fg)"; title="Reading list"; mins=null; await Promise.all(c.ids.map(id=>Store.read(id))); if(R.cur!==c) return; body = pathRead(c.ids); }
  } catch(e){ body = `<p class="empty">Could not load this read: ${esc(e.message)}</p>`; }
  el.style.setProperty("--c", col);
  el.innerHTML = `<div class="rd-bar">${R.hist.length?`<button type="button" class="btn" data-rback>← Back</button>`:""}<span class="rt"><span class="rt-t">${esc(title)}</span>${mins?`<span class="mono">${mins} min</span>`:""}<span class="rd-cur" id="rcur" aria-hidden="true"></span></span>${c.type==="node"?`<button type="button" class="btn" data-rmap="${c.id}">Show in map</button>`:""}<button type="button" class="btn" data-rclose aria-label="Close reader"><span aria-hidden="true">✕</span><span class="bl"> Close</span></button><span class="rd-prog" id="rprog"></span></div><article class="rd-wrap">${body}<p class="foot">${DATA.nodes.length} concepts, ${DATA.stats.refs} sources and about ${Math.round(DATA.stats.words/1000)}k words of reading in this map. Links marked "via Scholar" or "via search" open a search for that title. Facts checked as of December 2026.</p></article>`;
  el.scrollTop = 0; updProg();
  const h1 = el.querySelector("h1"); if(h1){ h1.tabIndex=-1; try{ h1.focus({preventScroll:true}); }catch(e){} }
  const id = curId(); if(id) fillNotes(id);
  try{ const rr = c.type==="node" ? READS[c.id] : c.type==="layer" ? READS["L"+c.l] : null; if(rr && rr.rd && rr.rd.terms) markTerms(el.querySelector(".rd-wrap"), rr.rd.terms); }catch(e){}
  sideTOC(el); spy();
  if(window.DTSPM && el.querySelector("[data-pmpins]")) window.DTSPM.fillPins(el);
  animWatch(el);
  const sp = mountScenes(el, c.scene);
  if(c.scene && sp){ const w=$("rs-watch"); if(w) w.scrollIntoView({block:"start"}); try{ sp.root.focus({preventScroll:true}); }catch(e){} }
  const pp = mountPatterns(el, c.pat);
  const dh = c.type==="design" && el.querySelector("[data-darch]"), dd = dh && DES_FULL[c.id];
  const rh = el.querySelector("[data-rarch]"), rrd = rh && (c.type==="node" ? READS[c.id] : c.type==="layer" ? READS["L"+c.l] : null);
  if(rh && rrd && rrd.rd.arch){ try{ window.DTSArch.mount(rh, JSON.parse(rrd.rd.arch[0]), {title:"How the parts connect"}); }catch(e){ rh.textContent = ""; } }
  if(dh && dd && dd.rd.arch){ try{ window.DTSArch.mount(dh, JSON.parse(dd.rd.arch[0]), {title:"The request path"}); }catch(e){ dh.textContent = ""; } }
  if(c.pat!==undefined){ const w=$("rs-apat"); if(w) w.scrollIntoView({block:"start"}); const t=el.querySelector(`.ap-tab[data-aptab="${c.pat}"]`); try{ (t||(pp&&pp.root)||w).focus({preventScroll:true}); }catch(e){} }
}
function updProg(){
  const el=$("reader"), p=$("rprog"); if(!p) return;
  const m = el.scrollHeight-el.clientHeight, f = m>0 ? el.scrollTop/m : 1;
  p.style.width = Math.min(100,100*f)+"%";
  const id = curId();
  if(id && f>0.97 && Store.status(id)!=="read"){
    const spent = R.secs + (R.t0?(performance.now()-R.t0)/1000:0), need = Math.min(45, (N[id]?N[id].rm:LAYERS[+id[1]].rm)*15);
    if(spent>=need){ Store.setProgress(id,"read").then(()=>{ toast("Marked as read"); refreshMarks(); }).catch(()=>{}); }
  }
}
function hashFor(c){ return c.type==="node" ? (c.pat!==undefined ? "#pattern/"+c.id+"/"+(c.pat+1) : "#read/"+c.id) : c.type==="layer" ? "#layer/"+c.l : c.type==="design" ? "#design/"+c.id : "#reading-list"; }
const viewHash = () => state.view==="architecture" ? "#architecture"+(state.pkind?"/"+state.pkind:"") : state.view==="algorithms" && window.DTSAlgo ? window.DTSAlgo.hash(state.algo) : state.view==="problems" && window.DTSPM ? window.DTSPM.hash() : "#"+state.view;
function openRead(c, opts={}){
  flushTime();
  if(R.open && R.cur && !opts.replace) R.hist.push(R.cur);
  if(!R.open){ R.hist=[]; R.ret = document.activeElement; }
  c.seq = opts.seq!==undefined ? opts.seq : SEQ();
  R.cur = c; R.open = true; R.secs = 0; R.t0 = performance.now();
  $("reader").hidden = false; document.body.style.overflow="hidden";
  try{ history.replaceState(null,"",hashFor(c)); }catch(e){}
  const id = curId(); if(id && !Store.status(id)) Store.setProgress(id,"reading").catch(()=>{});
  renderReader();
}
function closeRead(){ flushTime(); animStopAll(); R.t0=0; R.open=false; R.hist=[]; $("reader").hidden=true; document.body.style.overflow=""; try{history.replaceState(null,"",viewHash())}catch(e){} render(false); if(R.ret&&R.ret.focus) try{R.ret.focus({preventScroll:true})}catch(e){} }
function backRead(){ if(R.hist.length){ flushTime(); R.cur=R.hist.pop(); R.secs=0; R.t0=performance.now(); try{history.replaceState(null,"",hashFor(R.cur))}catch(e){} renderReader(); } else closeRead(); }
let spyRaf = 0;
$("reader").addEventListener("scroll", ()=>{ updProg(); if(!spyRaf) spyRaf = requestAnimationFrame(()=>{ spyRaf = 0; spy(); }); if(tipOpen()){ if(document.activeElement===TIP.for) tipShow(TIP.for); else tipHide(true); } }, {passive:true});
const pathSeq = () => ({name:"Your path", ids:state.path.slice()});
function refreshMarks(){ if(R.open){ const a=$("reader").querySelector(".rd-actions"); const id=curId(); if(a&&id){ a.outerHTML = actionsHTML(id, getComputedStyle($("reader")).getPropertyValue("--c")); } } else render(false); }

/* ---------------- render ---------------- */
const VIEWS = ["explore","plan","tours","courses","design","algorithms","architecture","problems","atlas","library","you"];
function render(scrollCols){
  $("tab-problems").hidden = !hasPM();
  renderStrip();
  const v = state.view;
  document.querySelectorAll(".tabs button").forEach(b=>b.setAttribute("aria-pressed", String(b.dataset.view===v)));
  const tb = document.querySelector('.tabs button[aria-pressed="true"]'), bar = document.querySelector(".tabs");
  if(tb && bar.scrollWidth > bar.clientWidth){ const tr = tb.getBoundingClientRect(), br = bar.getBoundingClientRect(); bar.scrollTo({left: bar.scrollLeft + (tr.left - br.left) - (bar.clientWidth - tr.width)/2, behavior: "auto"}); }
  $("strip").hidden = v!=="explore"; document.querySelector(".app").classList.toggle("nostrip", v!=="explore");
  $("v-explore").hidden = v!=="explore"; $("cols").hidden = v!=="explore";
  $("v-design").hidden = v!=="design"; $("v-algorithms").hidden = v!=="algorithms"; $("v-architecture").hidden = v!=="architecture"; $("v-problems").hidden = v!=="problems";
  document.querySelector(".desk").classList.toggle("wide", v==="design"||v==="algorithms"||v==="architecture");
  document.querySelector(".desk").classList.toggle("pmv", v==="problems");
  $("v-plan").hidden = v!=="plan"; $("v-tours").hidden = v!=="tours"; $("v-courses").hidden = v!=="courses"; $("v-atlas").hidden = v!=="atlas"; $("v-library").hidden = v!=="library"; $("v-you").hidden = v!=="you";
  if(v==="explore"){ renderTrail(); renderCols(scrollCols); }
  if(v==="plan") renderPlan();
  if(v==="tours") renderTours();
  if(v==="courses") renderCourses();
  if(v==="design") renderDesign();
  if(v==="algorithms") renderAlgoView();
  if(v==="architecture") renderArch();
  if(v==="problems"){ if(window.DTSPM) window.DTSPM.render($("v-problems")); else $("v-problems").innerHTML = `<p class="empty">Loading the problem map…</p>`; }
  if(v==="atlas") renderAtlas();
  if(v==="library") renderLibrary();
  if(v==="you") renderYou();
  renderPanel();
}
function revealPanel(){ if(narrow()) $("panel").scrollIntoView({behavior:reduced?"auto":"smooth",block:"start"}); else $("panel").scrollTop = 0; }
function select(id, opts={}){ state.sel = id; state.expand = {}; render(false); if(opts.reveal!==false) revealPanel(); }
function exploreFrom(id){ state.view="explore"; state.start=N[id].l; state.filter=""; state.path=[id]; state.sel=id; state.expand={}; try{history.replaceState(null,"","#explore")}catch(e){} render(true); revealPanel(); }
function setView(v){ state.view=v; try{history.replaceState(null,"",viewHash())}catch(e){} if(v==="tours"){ state.sel = DATA.tours[state.tour].steps[state.tstep][0]; } if(v==="explore"){ state.sel = state.path[state.path.length-1]||null; } render(v==="explore"); if(["library","you","design","algorithms","architecture","problems"].includes(v)) $("main").scrollTop=0; }

document.addEventListener("click", async e=>{
  const j = e.target.closest("a[data-jump]"); if(j){ e.preventDefault(); const t=document.getElementById(j.dataset.jump); if(t) t.scrollIntoView({behavior:reduced?"auto":"smooth",block:"start"}); return; }
  const g = e.target.closest("[data-gsel]"); if(g){ return select(g.dataset.gsel); }
  const gr = e.target.closest("[data-gread]"); if(gr){ return openRead({type:"node", id:gr.dataset.gread}, {seq:null}); }
  const b = e.target.closest("button"); if(!b) return;
  const d = b.dataset;
  try{
    if(d.anim){ const f=b.closest(".anim"); if(f) animAct(f.id, d.anim); return; }
    if(d.aptab!==undefined){ const w=b.closest(".ap-wrap"); if(w){ patTab(w, +d.aptab); if(R.open && R.cur && R.cur.type==="node"){ R.cur.pat=+d.aptab; try{history.replaceState(null,"",hashFor(R.cur))}catch(e){} } } return; }
    if(d.pkind){ if(R.open) closeRead(); state.pkind=d.pkind; state.pfam=""; return setView("architecture"); }
    if(d.pfam!==undefined){ state.pfam=d.pfam; state.pkind=null; try{history.replaceState(null,"",viewHash())}catch(e){} return renderArch(); }
    if(d.patopen){ const [cid, i] = d.patopen.split("/"); if(N[cid]) return openRead({type:"node", id:cid, pat:+i}, {seq:null}); return; }
    if(d.sctab!==undefined){ const w=b.closest(".sc-wrap"); if(w) sceneTab(w, +d.sctab); return; }
    if(d.sceneopen){ const s=SCENES.find(x=>x.id===d.sceneopen); if(s) return openRead({type:"node", id:s.concept, scene:s.id}, {seq:null}); return; }
    if(d.tryviz){ if(R.open) closeRead(); state.algo.tab="viz"; state.algo.viz=d.tryviz; return setView("algorithms"); }
    if(d.design) return openRead({type:"design", id:d.design}, {seq:null});
    if(d.dstudy){ const ds=DES[d.dstudy], ids=ds.concepts.filter(id=>N[id]); return openRead({type:"node", id:ids[0]}, {seq:{name:ds.title, ids}}); }
    if(d.rclose!==undefined) return closeRead();
    if(d.rback!==undefined) return backRead();
    if(d.goal){ lsSet("dts-goal", d.goal); toast("Reading for: " + GOALS[d.goal]); if(R.open){ const y = $("reader").scrollTop; await renderReader(); $("reader").scrollTop = y; } else renderYou(); return; }
    if(d.markread){ const on = Store.status(d.markread)==="read"; await Store.setProgress(d.markread, on?"reading":"read"); toast(on?"Marked as not read":"Marked as read"); return refreshMarks(); }
    if(d.bookmark){ const on = await Store.toggleBookmark(d.bookmark); toast(on?"Saved":"Removed from saved"); return refreshMarks(); }
    if(d.addnote){ const t=$("nt"); const v=(t&&t.value||"").trim(); if(!v) return toast("Write something first"); await Store.addNote(d.addnote, v); toast("Note saved"); fillNotes(d.addnote); return refreshMarks(); }
    if(d.delnote){ const owner=$("notes").dataset.owner; await Store.delNote(owner, isNaN(+d.delnote)?d.delnote:+d.delnote); toast("Note deleted"); fillNotes(owner); return refreshMarks(); }
    if(d.export!==undefined) return Store.exportData();
    if(d.enroll){ const k = await Store.enroll(d.enroll); toast(k?`${k} questions added to your review deck`:"Already in your review deck"); b.outerHTML = `<span class="mono" style="font-size:12px;color:var(--muted)">Added. Review them in the You tab.</span>`; return; }
    if(d.revstart!==undefined) return startReview();
    if(d.revshow!==undefined) return showReviewAnswer();
    if(d.revgrade!==undefined) return gradeReview(d.revgrade==="1");
    if(d.revstop!==undefined){ REV.q=[]; return renderYou(); }
    if(d.libkind){ state.libKind=d.libkind; state.libN=120; return renderLibrary(); }
    if(d.libmore!==undefined){ state.libN+=200; return renderLibrary(); }
    if(d.read){ const inSeq = SEQ() && SEQ().ids.includes(d.read); return openRead({type:"node", id:d.read}, inSeq?{}:{seq: (!R.open && state.view==="explore" && state.path.includes(d.read)) ? pathSeq() : null}); }
    if(d.essay!==undefined) return openRead({type:"layer", l:+d.essay}, {seq:null});
    if(d.rpath!==undefined) return openRead({type:"path", ids:state.path.slice()}, {seq:pathSeq()});
    if(d.rplan!==undefined){ const pl=planLoad(); if(!pl) return; const ids=pl.ids.filter(id=>N[id]); return openRead({type:"node", id:ids[+d.rplan]}, {seq:{name:pl.title||"My plan", ids, notes:ids.map(id=>(pl.why&&pl.why[id])||"")}}); }
    if(d.planNew!==undefined){ planSave(null); planUI.err=""; return renderPlan(); }
    if(d.planClaude!==undefined) return planAsk();
    if(d.rtour!==undefined){ const t=DATA.tours[state.tour]; return openRead({type:"node", id:t.steps[+d.rtour][0]}, {seq:{name:t.title, ids:t.steps.map(s=>s[0]), notes:t.steps.map(s=>s[1])}}); }
    if(d.rseq!==undefined) return openRead({type:"node", id:SEQ().ids[+d.rseq]});
    if(d.rmap){ closeRead(); return exploreFrom(d.rmap); }
    if(d.view){ if(R.open) closeRead(); return setView(d.view); }
    if(d.program){ state.program=d.program; const p=CUR.programs.find(x=>x.id===d.program); state.course=p.groups[0].courses[0]; return render(false); }
    if(d.course){ if(R.open) closeRead(); state.course=d.course; state.program = CUR.programs.find(p=>p.groups.some(g=>g.courses.includes(d.course)) && p.id===state.program) ? state.program : (CUR.programs.find(p=>p.groups.some(g=>g.courses.includes(d.course)))||{id:state.program}).id; if(state.view!=="courses") setView("courses"); else render(false); const ts=$("v-courses").querySelector(".tsteps"); if(ts) ts.scrollTop=0; return; }
    if(d.rcourse){ const c=COURSE[d.rcourse]; return openRead({type:"node", id:c.concepts[0]}, {seq:{name:courseLabel(c.code), ids:c.concepts.slice()}}); }
    if(d.layer!==undefined){ state.view="explore"; state.start=+d.layer; state.path=[]; state.sel=null; state.filter=""; return render(true); }
    if(d.startpath){ const ids=d.startpath.split(",").filter(id=>N[id]); if(ids.length){ state.view="explore"; state.start=N[ids[0]].l; state.filter=""; state.path=ids; state.sel=ids[ids.length-1]; state.expand={}; render(true); } return; }
    if(d.col!==undefined){ const c=+d.col; state.path = state.path.slice(0,c).concat([d.id]); state.sel=d.id; state.expand={}; render(true); if(!narrow()) $("panel").scrollTop=0; return; }
    if(d.crumb!==undefined){ state.path = state.path.slice(0,+d.crumb+1); state.sel = state.path[state.path.length-1]; return render(true); }
    if(d.explore) return exploreFrom(d.explore);
    if(d.sel) return select(d.sel);
    if(d.expand!==undefined){ state.expand[d.expand]=!state.expand[d.expand]; return renderPanel(); }
    if(d.tour!==undefined){ state.tour=+d.tour; state.tstep=0; state.sel=DATA.tours[state.tour].steps[0][0]; render(false); const ts=$("v-tours").querySelector(".tsteps"); if(ts) ts.scrollTop=0; return; }
    if(d.tstep!==undefined){ state.tstep=+d.tstep; return select(DATA.tours[state.tour].steps[state.tstep][0]); }
    if(d.pick){ const id=d.pick; if(isDes(id)) return openRead({type:"design", id:id.slice(7)}, {seq:null}); if(/^L\d$/.test(id)) return openRead({type:"layer", l:+id[1]}, {seq:null}); if(d.open==="read"){ exploreFrom(id); return openRead({type:"node", id}, {seq:null}); } return exploreFrom(id); }
  } catch(err){ toast("Something went wrong: "+err.message); }
});
document.addEventListener("submit", e=>{ if(e.target.matches("[data-planform]")){ e.preventDefault(); planBuild(); } });
document.addEventListener("keydown", e=>{
  if(e.key==="Escape" && tipOpen()){ e.preventDefault(); const f = TIP.for; tipHide(true); if(f) f.focus(); return; }
  if(e.key==="Escape" && R.open && document.activeElement!==$("q")){ e.preventDefault(); return backRead(); }
  if(e.key==="Enter" && e.target.closest && e.target.closest("[data-gsel]")){ select(e.target.closest("[data-gsel]").dataset.gsel); }
  if(e.key==="Enter" && e.target.closest && e.target.closest("[data-gread]")){ openRead({type:"node", id:e.target.closest("[data-gread]").dataset.gread}, {seq:null}); }
  const atb = e.target.closest && e.target.closest(".ap-tab");
  if(atb && (e.key==="ArrowLeft"||e.key==="ArrowRight")){ e.preventDefault(); const all=[...atb.parentNode.querySelectorAll(".ap-tab")], i=(all.indexOf(atb)+(e.key==="ArrowRight"?1:all.length-1))%all.length; all[i].focus(); all[i].click(); return; }
  const tb = e.target.closest && e.target.closest(".sc-tab");
  if(tb && (e.key==="ArrowLeft"||e.key==="ArrowRight")){ e.preventDefault(); const all=[...tb.parentNode.querySelectorAll(".sc-tab")], i=(all.indexOf(tb)+(e.key==="ArrowRight"?1:all.length-1))%all.length; all[i].focus(); sceneTab(tb.closest(".sc-wrap"), i); return; }
  const an = e.target.closest && e.target.closest(".anim");
  if(an && (e.key==="ArrowLeft"||e.key==="ArrowRight") && !/INPUT|TEXTAREA/.test(e.target.tagName)){ e.preventDefault(); animAct(an.id, e.key==="ArrowLeft"?"prev":"next"); }
  if(e.key==="/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)){ e.preventDefault(); if(R.open) closeRead(); $("q").focus(); }
});

/* ---------------- swipe ---------------- */
// a horizontal swipe on a drawing presses its Back or Next button; vertical movement keeps scrolling the page
(function(){
  let t0 = null;
  const target = el => el && el.closest && el.closest(".sc-stage, #av-stage, .an-stage");
  document.addEventListener("touchstart", e=>{ const el = target(e.target); if(!el || e.touches.length!==1){ t0 = null; return; }
    const t = e.touches[0]; t0 = {el, x:t.clientX, y:t.clientY, at:Date.now(), scroll: el.scrollWidth > el.clientWidth + 1}; }, {passive:true});
  document.addEventListener("touchend", e=>{ if(!t0) return; const s = t0; t0 = null; const t = e.changedTouches[0];
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if(s.scroll || Date.now() - s.at > 700 || Math.abs(dx) < 45 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const fwd = dx < 0, el = s.el; let b = null;
    if(el.classList.contains("sc-stage")){ const r = el.closest(".scene"); b = r && r.querySelector(fwd ? '[data-sc="next"]' : '[data-sc="back"]'); }
    else if(el.id === "av-stage") b = document.querySelector(fwd ? '[data-aact="next"]' : '[data-aact="back"]');
    else { const a = el.closest(".anim"); b = a && a.querySelector(fwd ? '[data-anim="next"]' : '[data-anim="prev"]'); }
    if(b && !b.disabled) b.click(); }, {passive:true});
  document.addEventListener("touchcancel", ()=>{ t0 = null; }, {passive:true});
})();

/* ---------------- search ---------------- */
const q=$("q"), sres=$("sres"); let hits=[], hi=0, sq=0;
const snipHTML = s => esc(RICH ? RICH.plain(s) : s).replace(/\u0002/g,"<mark>").replace(/\u0003/g,"</mark>");
async function doSearch(){
  const s=q.value.trim(); if(!s){ sres.hidden=true; return; }
  const my = ++sq; const res = await Store.search(s); if(my!==sq) return;
  hits = res; hi=0;
  hits = hits.filter(h=>isDes(h.id) ? DES[h.id.slice(7)] : (N[h.id] || /^L\d$/.test(h.id)));
  sres.innerHTML = hits.length ? hits.map((h,i)=>{ const l=layerOf(h.id); return `<button type="button" data-pick="${h.id}" class="${i===hi?"hl":""}"><span class="sw" style="width:8px;height:8px;border-radius:2px;margin-top:5px;background:${l===null?"var(--fg)":lc(l)}"></span><span><span>${esc(label(h.id))}</span>${h.snippet?`<span class="snip">${snipHTML(h.snippet)}</span>`:""}</span><span class="lt">${l===null?"Design":"L"+l}${N[h.id]?" "+markHTML(h.id):""}</span></button>`; }).join("") + `<div class="hint">↵ explore · ⇧↵ read · ${STANDALONE?"searching in the page":"full-text search (SQLite FTS5)"}</div>` : `<div class="none">Nothing matches "${esc(s)}".</div>`;
  sres.hidden=false;
}
let st0; q.addEventListener("input", ()=>{ clearTimeout(st0); st0=setTimeout(doSearch, STANDALONE?40:90); });
q.addEventListener("keydown", e=>{
  if(e.key==="Escape"){ sres.hidden=true; q.blur(); return; }
  if(sres.hidden||!hits.length) return;
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); hi=(hi+(e.key==="ArrowDown"?1:hits.length-1))%hits.length; [...sres.querySelectorAll("button")].forEach((c,i)=>c.classList.toggle("hl",i===hi)); }
  if(e.key==="Enter"){ e.preventDefault(); sres.hidden=true; q.blur(); const id=hits[hi].id; if(isDes(id)) return openRead({type:"design", id:id.slice(7)}, {seq:null}); if(/^L\d$/.test(id)) return openRead({type:"layer", l:+id[1]}, {seq:null}); exploreFrom(id); if(e.shiftKey) openRead({type:"node", id}, {seq:null}); }
});
document.addEventListener("click", e=>{ if(!e.target.closest(".search")) sres.hidden=true; else if(e.target.closest("[data-pick]")){ sres.hidden=true; q.value=""; } });

/* ---------------- start + routing ---------------- */
function route(initial){
  const h = decodeURIComponent((location.hash||"").slice(1));
  const m = h.match(/^read\/(.+)$/), ml = h.match(/^layer\/([0-5])$/);
  if(m && N[m[1]]){ if(R.open && curId()===m[1]) return; if(initial) render(true); exploreFrom(m[1]); return openRead({type:"node", id:m[1]}, {seq:null}); }
  if(ml){ if(R.open && curId()==="L"+ml[1]) return; if(initial) render(true); return openRead({type:"layer", l:+ml[1]}, {seq:null}); }
  const msc = h.match(/^scene\/(.+)$/), scn = msc && SCENES.find(x=>x.id===msc[1]);
  if(scn){ if(R.open && curId()===scn.concept && R.cur.scene===scn.id) return; if(initial) render(true); exploreFrom(scn.concept); return openRead({type:"node", id:scn.concept, scene:scn.id}, {seq:null}); }
  const mpt = h.match(/^pattern\/([a-z0-9-]+)\/(\d+)$/);
  if(mpt && N[mpt[1]]){ const i=+mpt[2]-1; if(R.open && curId()===mpt[1] && R.cur.pat===i) return; if(initial) render(true); exploreFrom(mpt[1]); return openRead({type:"node", id:mpt[1], pat:i}, {seq:null}); }
  const mar = h.match(/^architecture(?:\/([a-z0-9-]+))?$/);
  if(mar){ if(R.open) closeRead(); state.view="architecture"; state.pkind = mar[1] && PCATI[mar[1]] ? mar[1] : null; render(true); return; }
  if(h==="animations"){ if(R.open) closeRead(); state.view="algorithms"; state.algo.tab="anim"; render(true); return; }
  if(h==="patterns"){ if(R.open) closeRead(); state.view="algorithms"; state.algo.tab="patterns"; render(true); return; }
  const md = h.match(/^design\/(.+)$/);
  if(md && DES[md[1]]){ if(R.open && R.cur.type==="design" && R.cur.id===md[1]) return; if(initial){ state.view="design"; render(true); } return openRead({type:"design", id:md[1]}, {seq:null}); }
  const mp = h.match(/^problems(?:\/(?:idea\/([a-z0-9-]+)|(\d+)))?$/);
  if(mp){ if(R.open) closeRead(); state.view="problems"; if(window.DTSPM) window.DTSPM.route(mp[1]?"idea":mp[2]?"prob":null, mp[1]||mp[2]); else state.pmRoute=[mp[1]?"idea":mp[2]?"prob":null, mp[1]||mp[2]]; render(true); return; }
  const ma = h.match(/^(algo|practice)\/(.+)$/);
  if(ma){ if(R.open) closeRead(); state.view="algorithms"; if(ma[1]==="algo"){ state.algo.tab="viz"; state.algo.viz=ma[2]; } else { state.algo.tab="practice"; state.algo.prob=ma[2]; } render(true); return; }
  if(VIEWS.includes(h) || initial){
    if(R.open) closeRead();
    if(VIEWS.includes(h)) state.view = h;
    if(state.view==="tours") state.sel=DATA.tours[state.tour].steps[state.tstep][0];
    if(initial && ["atlas","library","you","design","algorithms","architecture","problems"].includes(state.view)) state.sel=null;
    render(true);
  }
}
// hooks for web/algo.js (set before the first render, which may already show the Algorithms tab)
window.__dts = { state, Store, N, R, DATA, LAYERS, STANDALONE, SCENES, api, esc, lc, toast, reduced, openRead, closeRead, select, setView, render, renderPanel,
  algoReady(){ if(R.open) fillTry($("reader")); if(state.view==="algorithms" && !R.open) renderAlgoView(); },
  pmReady(){ if(state.pmRoute){ window.DTSPM.route(state.pmRoute[0], state.pmRoute[1]); state.pmRoute=null; } if(R.open && $("reader").querySelector("[data-pmpins]")) window.DTSPM.fillPins($("reader")); if(!R.open) render(false); } };
window.addEventListener("hashchange", ()=>route(false));
route(true);
})();
