/* =====================================================================
   model.js – state, formulas, procedural city generation.
   Static city (streets, blocks, parks) is generated ONCE.
   regen() re-allocates buildings + facility markers whenever the
   Housing & Budget tab changes.
   ===================================================================== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const fmt = n => Math.round(n).toLocaleString();
const money = m => (m < 0 ? '−' : '') + (Math.abs(m) >= 1000 ? '$' + (Math.abs(m)/1000).toFixed(2) + 'B' : '$' + (Math.round(Math.abs(m)*10)/10).toLocaleString() + 'M');

const TIER = { low:['#f3a183','#d9603b'], mid:['#f6d98d','#d9a62e'], high:['#9bd1b8','#2f9e78'] };
const TIER_LABEL = { low:'Lower-income', mid:'Middle-income', high:'Higher-income' };
const CATS = { health:['Health & Safety','#e63946'], edu:['Education & Community','#3a86ff'], gov:['Government','#6d597a'],
               env:['Environment & Utilities','#2a9d8f'], transit:['Transportation','#f4a261'] };
const AFF_SUBSIDY = 0.03;   // $M public subsidy per affordable unit (edit me)

// Housing types. size = people per household, upb = homes represented by one building, n = default unit count
const HTYPES = [
  { id:'sf1',  label:'1-story single-family',         size:3.5, upb:1,  n:9000,  max:30000 },
  { id:'sf2',  label:'2-story homes / duplexes',      size:3.6, upb:1,  n:11000, max:30000 },
  { id:'town', label:'Townhome rows',                 size:2.4, upb:6,  n:6000,  max:20000 },
  { id:'low',  label:'Low-rise apartments (≤4 fl)',   size:1.9, upb:40, n:9000,  max:30000 },
  { id:'mid',  label:'Mid-rise courtyard apartments', size:1.6, upb:80, n:5000,  max:20000 },
  { id:'high', label:'High-rise towers (11+ fl)',     size:1.3, upb:220,n:3000,  max:15000 },
  { id:'aff',  label:'Affordable housing complexes',  size:2.2, upb:60, n:5000,  max:20000 }
];
const HT = Object.fromEntries(HTYPES.map(t => [t.id, t]));
const PRESETS = {
  'Default':          [9000,11000,6000,9000,5000,3000,5000],
  'Dense core':       [5000,8000,7000,10000,8000,5000,5000],
  'Suburban':         [14000,14000,6000,6000,2000,1000,5000],
  'Affordable focus': [8000,9000,6000,9000,5000,3000,8000]
};

// [id, label, category, symbol, count, unit cost $M, share of population served]
const FT = [
  // Five hospitals form a cross-city network. Unit cost is reduced from $300M to $270M.
  ['hospital','General hospital','health','H',5,270,1],['clinic','Community health clinic','health','+',8,25,1],
  // Industrial urgent-care / occupational-accident clinics are separate from full hospitals.
  ['urgent','Industrial urgent-care / occupational clinic','health','UC',3,15,1],
  ['mental','Mental health center','health','M',3,30,1],['pharmacy','Pharmacy','health','Rx',10,3,1],
  ['fire','Fire / ambulance station','health','F',8,18,1],['police','Police station','health','P',5,25,1],
  ['homeless','Homelessness support center','health','HS',3,22,1],
  // Small unit-cost adjustments keep the complete default plan within $6.0B.
  ['elem','Elementary school','edu','E',22,25,.12],['sec','High school (secondary)','edu','S',8,70,.09],
  ['library','Public library','edu','L',5,30,1],['community','Community center','edu','C',6,24,1],
  ['sports','Sports & recreation complex','edu','R',3,60,1],['senior','Senior services center','edu','65',3,20,.16],
  ['grocery','Grocery store / market','edu','G',8,8,1],['culture','Cultural facility','edu','Cu',3,50,1],
  ['cityhall','City hall / government','gov','CH',1,120,1],['jail','Municipal detention & reentry center','gov','J',1,45,1],
  ['water','Drinking water treatment plant','env','W',2,140,1],['wastewater','Wastewater treatment','env','WW',2,160,1],
  ['recycle','Recycling & waste facility','env','Re',2,75,1],['solar','Solar installation','env','So',4,50,1],
  ['park','Park / protected green space','env','Pk',12,11,1],
  ['hub','Transit hub / terminal','transit','T',4,70,1],['depot','Transit depot','transit','D',2,60,1],
  ['roads','Roads, sidewalks & bridges','transit',null,1,250,1],['bike','Bicycle network','transit',null,1,40,1]
].map(a => ({ id:a[0], label:a[1], cat:a[2], sym:a[3], n:a[4], cost:a[5], serve:a[6] }));
const FTBY = Object.fromEntries(FT.map(f => [f.id, f]));

const defaults = () => ({
  budget: 6000,
  h: Object.fromEntries(HTYPES.map(t => [t.id, t.n])),
  tiers: { low:30, mid:45, high:25 },
  f: Object.fromEntries(FT.map(f => [f.id, { n:f.n, cost:f.cost }])),
  layers: { zoning:1, housing:1, health:1, edu:1, gov:1, env:1, transit:1, tl0:1, tl1:1, tl2:1, tl3:1, tl4:1, metro:0, bike:1, parks:1, rings:0 },
  crisis: 'none', quakeMag: 7
});
let S = defaults();

/* ---------- Formulas ---------- */
function totals() {
  let hh = 0, pop = 0;
  HTYPES.forEach(t => { hh += S.h[t.id]; pop += S.h[t.id] * t.size; });
  let fac = 0; const byCat = {};
  FT.forEach(f => { const v = S.f[f.id].n * S.f[f.id].cost; fac += v; byCat[f.cat] = (byCat[f.cat]||0) + v; });
  const housing = S.h.aff * AFF_SUBSIDY, alloc = fac + housing;
  return { hh, pop:Math.round(pop), fac, housing, alloc, rem:S.budget - alloc, byCat };
}
const servedPop = type => totals().pop * FTBY[type].serve / Math.max(1, S.f[type].n);

/* ---------- Geometry ---------- */
const riverY = x => GS * (240 + 24 * Math.sin(x / (162.5 * GS)));          // river scales with the expanded world
const ribbonW = x => (x > 410*GS && x < 640*GS) ? 11 : 18 + 10 * Math.pow(Math.sin(x / (75 * GS)), 2);   // greenway half-width
function pip(x, y, p) { let c = false; for (let i = 0, j = p.length-1; i < p.length; j = i++)
  if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0]-p[i][0]) * (y-p[i][1]) / (p[j][1]-p[i][1]) + p[i][0]) c = !c; return c; }
function segDist(x, y, a, b, c, d) { const dx = c-a, dy = d-b, t = Math.max(0, Math.min(1, ((x-a)*dx + (y-b)*dy) / (dx*dx + dy*dy || 1))); return Math.hypot(x-(a+t*dx), y-(b+t*dy)); }
const PARKD = { id:'park', use:'park', name:'Park' }, GREEN = { id:'green', use:'park', name:'Riverside Greenway' };
function districtAt(x, y) {
  for (const p of CITY.parks) if (Math.abs(x-p[0]) < p[2]*1.5 && Math.abs(y-p[1]) < p[3]*1.5 && pip(x, y, p.poly)) return PARKD;
  if (Math.abs(y - riverY(x)) < ribbonW(x)) return GREEN;
  for (const d of CITY.districts) if (d.polys.some(p => pip(x, y, p))) return d;
  return CITY.fallback;
}
const DISTRICT_BY_ID = Object.fromEntries([...CITY.districts, CITY.fallback].map(d => [d.id, d]));

// Roads (+ generated waterfront drives). Segments go into a spatial grid so distance tests stay fast.
const riverPts = off => { const p = []; for (let x = -10; x <= CITY.w + 10; x += 10) p.push([x, riverY(x) + off]); return p; };
const wfPts = sgn => { const p = []; for (let x = -10; x <= CITY.w + 10; x += 10) p.push([x, riverY(x) + sgn * (ribbonW(x) + 2.6)]); return p; };
const ROADS = CITY.roads.concat([{ id:'W1', name:'North Riverfront Drive', cls:'wf', pts:wfPts(-1) }, { id:'W2', name:'South Riverfront Drive', cls:'wf', pts:wfPts(1) }]);
const ROADBY = Object.fromEntries(ROADS.map(r => [r.id, r]));
const GRID = new Map(), GC = 24;
ROADS.forEach(r => { const hw = CITY.roadHalf[r.cls]; for (let i = 0; i < r.pts.length-1; i++) { const s = [r.pts[i][0], r.pts[i][1], r.pts[i+1][0], r.pts[i+1][1], hw];
  for (let gx = Math.floor((Math.min(s[0], s[2]) - 12) / GC); gx <= Math.floor((Math.max(s[0], s[2]) + 12) / GC); gx++)
    for (let gy = Math.floor((Math.min(s[1], s[3]) - 12) / GC); gy <= Math.floor((Math.max(s[1], s[3]) + 12) / GC); gy++) { const k = gx + ',' + gy; (GRID.get(k) || GRID.set(k, []).get(k)).push(s); } } });
const roadGap = (x, y) => { const l = GRID.get(Math.floor(x/GC) + ',' + Math.floor(y/GC)); if (!l) return 99; let m = 99; for (const s of l) { const d = segDist(x, y, s[0], s[1], s[2], s[3]) - s[4]; if (d < m) m = d; } return m; };

// Bridges where a road crosses the river
const BRIDGES = []; ROADS.forEach(r => { if (r.cls === 'wf') return;
  for (let i = 0; i < r.pts.length-1; i++) { const a = r.pts[i], b = r.pts[i+1], y1 = a[1] - riverY(a[0]), y2 = b[1] - riverY(b[0]);
    if (y1 * y2 < 0) { const t = y1 / (y1 - y2); BRIDGES.push({ x:a[0] + (b[0]-a[0])*t, y:a[1] + (b[1]-a[1])*t, ang:Math.atan2(b[1]-a[1], b[0]-a[0]), cls:r.cls, name:r.name }); } } });

function offsetPoly(pts, d) { return pts.map((p, i) => { const a = pts[Math.max(0, i-1)], b = pts[Math.min(pts.length-1, i+1)], l = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1; return [p[0] - (b[1]-a[1])/l*d, p[1] + (b[0]-a[0])/l*d]; }); }
const BIKES = CITY.bikeRoads.flatMap(id => [offsetPoly(ROADBY[id].pts, 3.4), offsetPoly(ROADBY[id].pts, -3.4)]).concat([offsetPoly(wfPts(-1), -2.4), offsetPoly(wfPts(1), 2.4)]);

// Ghost stations every ~95 units along both underground light-rail alignments.
const METRO_STOPS = []; (function () { CITY.metro.lines.forEach((ln, line) => { const p = ln.pts; let acc = 30;
  for (let i = 0; i < p.length - 1; i++) { const L = Math.hypot(p[i+1][0]-p[i][0], p[i+1][1]-p[i][1]);
    for (; acc < L; acc += 95) { const x = p[i][0] + (p[i+1][0]-p[i][0])*acc/L, y = p[i][1] + (p[i+1][1]-p[i][1])*acc/L; if (pip(x, y, CITY.boundary)) METRO_STOPS.push({ x, y, line }); }
    acc -= L;
  }
}); })();
const STOPS = []; CITY.transit.forEach((ln, li) => { const p = ROADBY[ln.road].pts; let acc = 40;
  for (let i = 0; i < p.length-1; i++) { const L = Math.hypot(p[i+1][0]-p[i][0], p[i+1][1]-p[i][1]);
    for (; acc < L; acc += 80) { const x = p[i][0] + (p[i+1][0]-p[i][0])*acc/L, y = p[i][1] + (p[i+1][1]-p[i][1])*acc/L; if (pip(x, y, CITY.boundary)) STOPS.push({ x, y, line:li }); } acc -= L; } });

/* ---------- Static city: blocks, trees, slots ---------- */
function rng(a) { return () => { a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return((t^t>>>14)>>>0)/4294967296; }; }
function quadsOverlap(a, b) { for (const P of [a, b]) for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i+1)%4], nx = p[1]-q[1], ny = q[0]-p[0]; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
  a.forEach(r => { const d = r[0]*nx + r[1]*ny; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }); b.forEach(r => { const d = r[0]*nx + r[1]*ny; b0 = Math.min(b0, d); b1 = Math.max(b1, d); });
  if (a1 < b0 || b1 < a0) return false; } return true; }

/* ---------- Commercial / medical / civic / industrial buildings (clickable, no individual budgets) ---------- */
const COMM_PFX = ['Riverbend','Cedar Ridge','Summit','Meridian','Harbor','Lakeshore','Prairie','Granite','Willow','Foxglove','Northgate','Sterling','Bluestem','Highline','Oakmont','Evergreen'];
const COMM_T = {   // [sub, name suffix, type, sq ft per worker, daily visitors per 1,000 sq ft, stories, role, weight]
  civic:[['hosp','Hospital Wing','Hospital Wing',320,9,5,'Inpatient beds, emergency department and surgical suites; the core of the city\'s trauma and surge capacity.',3],
         ['urgent','Urgent Care','Outpatient Urgent Care',300,22,2,'Walk-in treatment for minor injuries and illness that keeps the emergency department free for serious cases.',2],
         ['rehab','Rehabilitation Center','Rehabilitation Center',350,7,3,'Physical, occupational and speech therapy for patients recovering from surgery, injury or stroke.',2],
         ['phd','Public Health Department','Public Health Department',300,8,3,'Runs immunization, inspections and disease surveillance, and coordinates emergency health response.',2],
         ['court','Municipal Annex','City Courthouse / Municipal Annex',380,14,3,'Courtrooms, permits and municipal services for residents and local businesses.',2],
         ['univ','Health Training Center','University Health Training Center',340,10,3,'Teaching hospital classrooms and simulation labs that train nurses, paramedics and technicians.',2],
         ['imaging','Imaging Center','Medical Imaging Center',360,16,2,'MRI, CT and X-ray diagnostics serving hospital and outpatient referrals.',2],
         ['mob','Medical Plaza','Medical Office Building',280,11,3,'Physician suites and specialist offices clustered next to the hospital campus.',2],
         ['records','Records Annex','Civic Records Annex',420,6,2,'Permits, vital records and archives serving residents and city staff.',1.5],
         ['lab','Research Lab','Biomedical Research Lab',380,1.5,3,'Wet labs and clinical-trial space linking local hospitals to biomedical research.',.45]],
  muni:[['library','Library Branch','Public Library Branch',380,26,2,'Books, computers and study space within walking distance of homes.',2],
        ['commctr','Community Center','Neighborhood Community Center',350,30,2,'Classes, meeting rooms and gym space run by the city.',2],
        ['post','Post Office','Post Office & Services Counter',420,60,1,'Mail, passports and local government service counters.',1],
        ['senior','Senior Center','Neighborhood Senior Center',380,22,1,'Meals, programs and transit pickup for older residents.',1]],
  shop:[['retail','Local Shops','Neighborhood Shops & Cafés',350,38,1,'Small shops, cafés and services that put daily errands within walking distance of home.',3],
        ['off','Small Offices','Small Office Building',250,6,3,'Local professional offices — accountants, clinics, studios and small firms.',2],
        ['mixed','Live-Work Block','Live-Work Mixed-Use Building',330,16,3,'Ground-floor retail with apartments above, adding homes and foot traffic to the street.',2]],
  ind:[['whs','Distribution Warehouse','Regional Distribution Warehouse',1500,.2,1,'Bulk storage and regional trucking for groceries, retail and household goods.'],
       ['mfg','Manufacturing Works','Clean Manufacturing Facility',700,.15,1,'Low-emission light manufacturing and assembly supplying local and regional firms.'],
       ['ful','Fulfillment Center','Logistics Fulfillment Center',900,.3,2,'Sorting and last-mile delivery hub with many loading bays and steady truck traffic.'],
       ['cold','Cold Storage','Cold-Storage Depot',1100,.15,1,'Refrigerated storage that keeps food and medicine supply chains steady.']],
  cbd:[['off','Office Building','Downtown Office Building',260,7,6,'Professional offices and headquarters that anchor the downtown job base.'],
       ['retail','Retail Block','Retail & Services Block',400,30,2,'Shops, restaurants and personal services drawing shoppers from across the city.'],
       ['mixed','Mixed-Use Building','Mixed-Use Commercial Building',330,14,4,'Ground-floor retail with offices above, keeping downtown active through the day.']] };
const hr = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };
function mkComm(d, kind, x, y, w, h, ang, extra) {
  const T = COMM_T[kind], tw = T.reduce((a, e) => a + (e[7] || 1), 0); let pk = hr(x, y) * tw, t = T[T.length - 1]; for (const e of T) { pk -= (e[7] || 1); if (pk <= 0) { t = e; break; } }
  const  ft = 5280 / CITY.upm, foot = w * h * ft * ft;
  return Object.assign({ x, y, w, h, ang, t:kind === 'ind' ? 'ware' : (kind === 'cbd' || kind === 'shop') ? 'office' : 'inst', sub:t[0], info:{ name:COMM_PFX[Math.floor(hr(y, x + 3) * COMM_PFX.length)] + ' ' + t[1], type:t[2], zone:d.name, kind,
    workers:Math.max(10, Math.round(foot * t[5] / t[3] / 10) * 10), visitors:Math.max(5, Math.round(foot / 1000 * t[4] / 5) * 5), footprint:Math.round(foot / 100) * 100, dims:[Math.round(w * ft), Math.round(h * ft)], floors:t[5], desc:t[6] } }, extra || {});
}
const LW_MID = 2.46, LW_HI = 3.2;   // lot widths (world units): tuned so default homes ~fill the lots
const BLOCKS = [], LOTS = [], ROWS = [], SITES = [], TREES = [];
(function genBlocks() {
  const R = rng(11), hash = new Map(), CELL = 8, TB = { low:.15, mid:.5, high:.85 };
  const hput = (o, cx, cy) => { const k = Math.floor(cx/CELL) + ',' + Math.floor(cy/CELL); (hash.get(k) || hash.set(k, []).get(k)).push(o); };
  const hnear = (cx, cy, r, fn) => { const gx = Math.floor(cx/CELL), gy = Math.floor(cy/CELL), n = Math.ceil(r/CELL); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const l = hash.get((gx+a) + ',' + (gy+b)); if (l) for (const o of l) if (fn(o)) return true; } return false; };

  const courtCounts = { afford:0, midres:0, suburb:0, senior:0, infill:0, mixed:0 }, courtCenters = [];
  // One parcel: street-bounded block `q` (4 corners) filled according to its district style `c`
  function makeBlock(d, c, q, cx, cy, bw, bh, filler, pocket) {
    const bb = [Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1]))], ang = Math.atan2(q[1][1]-q[0][1], q[1][0]-q[0][0]);
    const blk = { id:BLOCKS.length, q, bb, d, ang, cx, cy, bw, bh, st:c.st, kind:null, slots:[], deco:[], fac:null, court:null, tb:null, filler:!!filler }; BLOCKS.push(blk);
    const P = (fu, fv) => [q[0][0]*(1-fu)*(1-fv) + q[1][0]*fu*(1-fv) + q[2][0]*fu*fv + q[3][0]*(1-fu)*fv, q[0][1]*(1-fu)*(1-fv) + q[1][1]*fu*(1-fv) + q[2][1]*fu*fv + q[3][1]*(1-fu)*fv];
    const ok = (p, m) => roadGap(p[0], p[1]) > m;
    if (pocket) { blk.kind = 'pocket'; blk.pt = [[.3,.35],[.68,.3],[.5,.68],[.2,.72],[.8,.7]].map(f => { const p = P(f[0], f[1]); return [p[0], p[1], Math.max(.55, Math.min(bw, bh) * (.12 + R()*.1))]; }); return blk; }
    if (d.use === 'ind') { blk.kind = 'ind'; const w = bw*.86, h = bh*.52; blk.deco.push(mkComm(d, 'ind', cx, cy - bh*.12, w, h, ang), { x:cx, y:cy + bh*.34, w:w*.6, h:bh*.16, ang, t:'dock' }); return blk; }
    if (d.use === 'civic') { blk.kind = 'civic'; [.25,.75].forEach(f => { const p = P(f, .5); blk.deco.push(mkComm(d, 'civic', p[0], p[1], bw*.34, bh*.55, ang)); }); return blk; }
    if (d.use === 'cbd') { blk.kind = 'cbd'; const p = P(.5, .5), s = { kind:'site', cbd:true, x:p[0], y:p[1], ang, w:bw*.72, h:bh*.7, blk }; blk.slots.push(s); SITES.push(s); blk.deco.push(mkComm(d, 'cbd', p[0], p[1], bw*.72, bh*.7, ang, { slot:s })); return blk; }
    if (d.use === 'mixed') { const r0 = R();   // mixed-use neighbourhood: housing blocks interleaved with shops/offices and a few small civic buildings
      if (r0 < .26) { blk.kind = 'shop'; [.27, .73].forEach(f => { const p = P(f, .5); blk.deco.push(mkComm(d, 'shop', p[0], p[1], bw*.4, bh*.56, ang)); }); return blk; }
      if (r0 < .34) { blk.kind = 'muni'; const p = P(.5, .5); blk.deco.push(mkComm(d, 'muni', p[0], p[1], bw*.5, bh*.6, ang)); return blk; } }
    // Transitional blocks: where two neighbourhood types meet, mix in townhomes / small apartments and blend the income score
    const nb = []; [[14,0],[-14,0],[0,14],[0,-14]].forEach(o => { const e = districtAt(cx+o[0], cy+o[1]); if (e.use === 'cbd' || e.use === 'civic') nb.push('mid'); else if (e.use === 'res' && e.tier !== d.tier) nb.push(e.tier); });
    let m = c.mix || d.cfg.mix; if (d.use !== 'mixed') m = [1 - (m[1] + m[2]) * .29, m[1] * .29, m[2] * .29];   // half-length blocks => thin out townhome rows / apartment sites
    if (filler) m = [.9, .06, .04]; if (nb.length) { m = [.7, .16, .14]; blk.tb = (TB[d.tier] + nb.reduce((a, t) => a + TB[t], 0) / nb.length) / 2; }
    const r = R(); blk.kind = r < m[0] ? 'lot' : r < m[0] + m[1] ? 'row' : 'site';
    if (blk.kind === 'lot') {
      // Courts (cul-de-sacs) only appear in leftover wedges, where a dead-end street nests into the gap; never inside regular house grids
      // Preserve the original random stream so unrelated block generation stays stable.
      const oldCourt = (filler && bw >= 7 && R() < .4) || (!filler && bw >= 6.5 && ['suburb', 'midres', 'senior', 'infill'].includes(d.id) && R() < .17);
      const cap = { afford:8, midres:10, suburb:12, senior:6, infill:3, mixed:3 }[d.id] || 0;
      const candidate = oldCourt || (d.id === 'afford' && bw >= 6.5 && hr(cx, cy) < .12);
      if (cap && candidate && courtCounts[d.id] < cap && !courtCenters.some(p => Math.hypot(p[0]-cx,p[1]-cy) < 55)) {
        blk.court = [P(.5, 0), P(.5, .58)]; courtCounts[d.id]++; courtCenters.push([cx,cy]);
      }
      const lw = d.tier === 'high' ? LW_HI : LW_MID, n = Math.floor(bw / lw), lh = bh/2;
      for (let row = 0; row < 2; row++) for (let a = 0; a < n; a++) { const p = P((a + .5)/n, row ? .75 : .25);
        if (!ok(p, lh/2)) continue;
        if (blk.court && (segDist(p[0], p[1], blk.court[0][0], blk.court[0][1], blk.court[1][0], blk.court[1][1]) < 2.9 || Math.hypot(p[0]-blk.court[1][0], p[1]-blk.court[1][1]) < 4.1)) continue;
        const s = { kind:'lot', x:p[0], y:p[1], ang, w:lw*.7, h:lh*.44, flip:row ? 1 : -1, lw:lw*.96, lh:lh*.96, blk }; blk.slots.push(s); LOTS.push(s); } }
    else if (blk.kind === 'row') { for (let row = 0; row < 2; row++) for (let a = 0; a < 2; a++) { const p = P(.25 + a*.5, row ? .72 : .28); if (!ok(p, 2.6)) continue;
        const s = { kind:'row', x:p[0], y:p[1], ang, w:bw*.44, h:bh*.34, flip:row ? 1 : -1, blk }; blk.slots.push(s); ROWS.push(s); } }
    else { const p = P(.5, .5); if (ok(p, 3)) { const s = { kind:'site', x:p[0], y:p[1], ang, w:bw*.74, h:bh*.7, blk }; blk.slots.push(s); SITES.push(s); } }
    return blk;
  }

  // ---- Pass 1: street grids per district. Residential blocks are half-length so a local street runs between every small block
  [...CITY.districts, CITY.fallback].forEach(d => { if (d.use === 'park') return;
    const c = d.cfg, bwE = (d.use === 'res' || d.use === 'mixed') ? c.bw * .5 : c.bw, sx = bwE + c.st, sy = c.bh + c.st, ca = Math.cos(c.rot), sa = Math.sin(c.rot);
    const T = (u, v) => { let x = CITY.w/2 + u*ca - v*sa, y = CITY.h/2 + u*sa + v*ca; if (c.A) { x += c.A*Math.sin(y/c.L); y += c.A*.6*Math.sin(x/c.L); } return [x, y]; };
    const N = Math.ceil(CITY.w * .9 / Math.min(sx, sy));
    for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
      const u = i*sx, v = j*sy, q = [T(u,v), T(u+bwE,v), T(u+bwE,v+c.bh), T(u,v+c.bh)];
      const cx = (q[0][0]+q[2][0])/2, cy = (q[0][1]+q[2][1])/2;
      if (cx < 0 || cx > CITY.w || cy < 0 || cy > CITY.h || districtAt(cx, cy) !== d) continue;
      let bad = roadGap(cx, cy) < (d.use === 'ind' ? 4 : 1.8);
      for (const fu of [0, 1]) { for (const fv of [0, 1]) { const p = [q[0][0]*(1-fu)*(1-fv) + q[1][0]*fu*(1-fv) + q[2][0]*fu*fv + q[3][0]*(1-fu)*fv, q[0][1]*(1-fu)*(1-fv) + q[1][1]*fu*(1-fv) + q[2][1]*fu*fv + q[3][1]*(1-fu)*fv]; if (!pip(p[0], p[1], CITY.boundary) || districtAt(p[0], p[1]).use === 'park') { bad = true; break; } } if (bad) break; }
      if (bad) continue;
      const sq = q.map(p => [cx + (p[0]-cx)*.9, cy + (p[1]-cy)*.9]);
      if (hnear(cx, cy, 40, o => Math.hypot(o.cx-cx, o.cy-cy) < 40 && quadsOverlap(sq, o.q))) continue;
      hput({ q:sq, cx, cy, ang:Math.atan2(q[1][1]-q[0][1], q[1][0]-q[0][0]) }, cx, cy);
      makeBlock(d, c, q, cx, cy, bwE, c.bh, false);
    }
  });

  // ---- Pass 2: fill every gap, corner and edge. Occupancy raster: blocks (+street gap), roads, parks / river, outside the city
  const RW = Math.ceil(CITY.w) + 2, RH = Math.ceil(CITY.h) + 2, occ = new Uint8Array(RW * RH), cell = (x, y) => { const i = Math.floor(x), j = Math.floor(y); return i < 0 || j < 0 || i >= RW || j >= RH ? 1 : occ[j*RW + i]; };
  const markQuad = (q, pad) => { const x0 = Math.floor(Math.min(...q.map(p => p[0])) - pad), x1 = Math.ceil(Math.max(...q.map(p => p[0])) + pad), y0 = Math.floor(Math.min(...q.map(p => p[1])) - pad), y1 = Math.ceil(Math.max(...q.map(p => p[1])) + pad);
    for (let j = Math.max(0, y0); j <= Math.min(RH-1, y1); j++) for (let i = Math.max(0, x0); i <= Math.min(RW-1, x1); i++) { if (occ[j*RW + i]) continue; const x = i + .5, y = j + .5; let hit = pip(x, y, q);
      for (let e = 0; e < 4 && !hit; e++) hit = segDist(x, y, q[e][0], q[e][1], q[(e+1)%4][0], q[(e+1)%4][1]) < pad; if (hit) occ[j*RW + i] = 1; } };
  for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) { const x = i + .5, y = j + .5; if (!pip(x, y, CITY.boundary) || roadGap(x, y) < .8 || districtAt(x, y).use === 'park') occ[j*RW + i] = 1; }
  BLOCKS.forEach(b => markQuad(b.q, b.st * 1.05));
  const roadAng = (x, y) => { let best = 1e9, a = 0; for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) { const l = GRID.get((Math.floor(x/GC)+gx) + ',' + (Math.floor(y/GC)+gy)); if (l) for (const s of l) { const dd = segDist(x, y, s[0], s[1], s[2], s[3]); if (dd < best) { best = dd; a = Math.atan2(s[3]-s[1], s[2]-s[0]); } } } return [a, best]; };
  const fits = q => { for (const fu of [.04, .27, .5, .73, .96]) for (const fv of [.04, .27, .5, .73, .96]) { const x = q[0][0]*(1-fu)*(1-fv) + q[1][0]*fu*(1-fv) + q[2][0]*fu*fv + q[3][0]*(1-fu)*fv, y = q[0][1]*(1-fu)*(1-fv) + q[1][1]*fu*(1-fv) + q[2][1]*fu*fv + q[3][1]*(1-fu)*fv; if (cell(x, y)) return false; } return true; };
  const place = (q, pocket) => { const cx = (q[0][0]+q[2][0])/2, cy = (q[0][1]+q[2][1])/2, d = districtAt(cx, cy); if (d.use === 'park' || !d.cfg) return false;
    const c = { ...d.cfg, st:Math.min(d.cfg.st, 2.3) }, bw = Math.hypot(q[1][0]-q[0][0], q[1][1]-q[0][1]), bh = Math.hypot(q[3][0]-q[0][0], q[3][1]-q[0][1]);
    markQuad(q, c.st * 1.05); makeBlock(d, c, q, cx, cy, bw, bh, true, pocket || d.use === 'ind' && false); return true; };
  // road-aligned rectangles, big to small (angled rowhomes / corner apartments hugging diagonals and curves)
  [[11, 6.2, 1.1], [8, 5, .9], [5.8, 3.8, .8], [4, 2.8, .7]].forEach(([w, h, step], si) => {
    for (let y = 1; y < CITY.h; y += step) for (let x = 1; x < CITY.w; x += step) { if (occ[Math.floor(y)*RW + Math.floor(x)]) continue;
      const [ra, rd] = roadAng(x, y); let ang = ra, nb = null; if (rd > 5) { let bd = 30; hnear(x, y, 28, o => { const dd = Math.hypot(o.cx-x, o.cy-y); if (dd < bd) { bd = dd; nb = o; } return false; }); if (nb) ang = nb.ang; }
      for (const a2 of [ang, ang + 1.5708]) { const ca = Math.cos(a2), sa = Math.sin(a2), hw = (a2 === ang ? w : h) / 2, hh = (a2 === ang ? h : w) / 2;
        const q = [[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]].map(p => [x + p[0]*ca - p[1]*sa, y + p[0]*sa + p[1]*ca]); if (fits(q) && place(q, si === 3 && R() < .35)) break; } } });
  // wedges: connected leftover regions become trapezoid / triangle parcels (or pocket parks when small)
  const seen = new Uint8Array(RW * RH);
  for (let j = 0; j < RH; j++) for (let i = 0; i < RW; i++) { if (occ[j*RW + i] || seen[j*RW + i]) continue;
    const st = [[i, j]], pts = []; seen[j*RW + i] = 1; while (st.length && pts.length < 4000) { const [a, b] = st.pop(); pts.push([a + .5, b + .5]); [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx, dy]) => { const na = a+dx, nb = b+dy; if (na < 0 || nb < 0 || na >= RW || nb >= RH || occ[nb*RW + na] || seen[nb*RW + na]) return; seen[nb*RW + na] = 1; st.push([na, nb]); }); }
    if (pts.length < 12) continue;
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length; let sxx = 0, syy = 0, sxy = 0; pts.forEach(p => { sxx += (p[0]-mx)**2; syy += (p[1]-my)**2; sxy += (p[0]-mx)*(p[1]-my); });
    const th = .5 * Math.atan2(2*sxy, sxx - syy), ca = Math.cos(th), sa = Math.sin(th), pr = pts.map(p => [(p[0]-mx)*ca + (p[1]-my)*sa, -(p[0]-mx)*sa + (p[1]-my)*ca]);
    const ext = f => pr.reduce((b, p, idx) => f(p) < f(pr[b]) ? idx : b, 0), pick = [ext(p => p[0] + p[1]), ext(p => p[0] - p[1]), ext(p => -p[0] - p[1]), ext(p => -p[0] + p[1])].map(k => pr[k]);
    for (const sh of [.92, .8, .66]) { const q = pick.map(p => [mx + (p[0]*ca - p[1]*sa) * sh, my + (p[0]*sa + p[1]*ca) * sh]);
      const area = Math.abs((q[2][0]-q[0][0])*(q[3][1]-q[1][1]) - (q[3][0]-q[1][0])*(q[2][1]-q[0][1])) / 2; if (area < 9) break;
      if (fits(q) && place(q, area < 40)) break; } }
  BLOCKS.forEach(b => { b.q = b.q; });
  // Tree canopies, only where the whole canopy sits inside a park and clear of roads
  const inPark = (x, y) => districtAt(x, y).use === 'park';
  for (let x = 0; x < CITY.w; x += 2.6) for (let y = 0; y < CITY.h; y += 2.6) { const px = x + R()*2.4, py = y + R()*2.4, rr = (districtAt(px, py).id === 'buffer' ? 2.1 : 1.5) + R()*1.2;
    if (inPark(px, py) && inPark(px+rr, py) && inPark(px-rr, py) && inPark(px, py+rr) && inPark(px, py-rr) && pip(px, py, CITY.boundary) && roadGap(px, py) > rr + .4) TREES.push([px, py, rr, R()]); }
})();
(function () { const R = rng(5); [LOTS, ROWS, SITES].forEach(a => { for (let i = a.length-1; i > 0; i--) { const j = Math.floor(R()*(i+1)); [a[i], a[j]] = [a[j], a[i]]; } }); })();

/* ---------- Facilities first: they claim parcels (whole blocks or single lots) ---------- */
const FAC = [];
const PARK_SITES = [].concat(CITY.parks.map(p => ({ x:p[0], y:p[1], name:p[4] })),
  [60,140,250,380,470,580,650,740].map(x => ({ x:x*SX, y:riverY(x*SX) + (x % 2 ? 7 : -7), name:'Riverside Greenway' })),
  [[535,470],[535,580]].map(p => ({ x:p[0]*SX, y:p[1]*SY, name:'Green Buffer' })));
const BLOCK_TYPES = ['elem','sec','hospital','park','sports','cityhall','recycle','solar','depot','jail'];   // whole-block services
const ELIG = {
  hospital:['civic','cbd','mixed','senior','afford','midres','infill','suburb'],
  urgent:['ind'], jail:['cbd'], cityhall:['cbd'], culture:['cbd','civic'],
  homeless:['afford','cbd','midres','infill'], senior:['senior','midres','infill','afford'],
  recycle:['ind'], solar:['ind'], depot:['ind']
};
const FIRST = { cityhall:DISTRICT_BY_ID.cbd.label, hub:DISTRICT_BY_ID.cbd.label };
function candidatesFor(type, taken) {
  if (type === 'hub') return STOPS;
  if (type === 'urgent') return BLOCKS.filter(b => b.d.id === 'ind' && b.kind === 'ind' && !taken.has(b)).map(b => ({ x:b.cx, y:b.cy, blk:b, zoneId:'ind' }));
  if (type === 'water') return PARK_SITES.filter(p => p.x < 150 || p.x > 880);
  if (type === 'wastewater') return PARK_SITES.filter(p => p.x < 100 || p.x > 880);
  const ids = ELIG[type], okd = b => !ids || ids.includes(b.d.id);
  if (BLOCK_TYPES.includes(type)) {
    const kinds = ELIG[type] && ids[0] === 'ind' ? ['ind'] : ['lot','row','site','cbd','civic'];
    let c = BLOCKS.filter(b => !taken.has(b) && !b.fac && kinds.includes(b.kind) && okd(b)).map(b => ({ x:b.cx, y:b.cy, blk:b }));
    if (type === 'park' || type === 'sports') c = c.concat(PARK_SITES);
    return c;
  }
  return LOTS.concat(SITES).filter(s => !s.fac && !s.off && okd(s.blk)).map(s => ({ x:s.x, y:s.y, slot:s }));
}
let DEM = null;   // residential demand points, grouped by district for equitable facility allocation
function demandModel() {
  if (DEM) return DEM;
  const CS = 12, xs = [], ys = [], ws = [], zoneIds = [], grid = new Map(), zoneWeights = {};
  BLOCKS.forEach(b => {
    if ((b.d.use !== 'res' && b.d.use !== 'mixed') || !['lot','row','site'].includes(b.kind)) return;
    const w = b.kind === 'lot' ? b.slots.length : b.kind === 'row' ? b.slots.length * 3 : 8;
    if (!w) return;
    const i = xs.length;
    xs.push(b.cx); ys.push(b.cy); ws.push(w); zoneIds.push(b.d.id);
    zoneWeights[b.d.id] = (zoneWeights[b.d.id] || 0) + w;
    const k = Math.floor(b.cx / CS) + ',' + Math.floor(b.cy / CS);
    (grid.get(k) || grid.set(k, []).get(k)).push(i);
  });
  return (DEM = {
    xs, ys, ws, zoneIds, zoneWeights,
    near(x, y, r, fn) {
      for (let gx = Math.floor((x-r)/CS); gx <= Math.floor((x+r)/CS); gx++)
        for (let gy = Math.floor((y-r)/CS); gy <= Math.floor((y+r)/CS); gy++) {
          const l = grid.get(gx + ',' + gy);
          if (l) for (const i of l) if (Math.hypot(xs[i]-x, ys[i]-y) <= r) fn(i);
        }
    }
  });
}
function nearestDemandZone(x, y, D = demandModel()) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < D.xs.length; i++) {
    const d = (D.xs[i]-x)**2 + (D.ys[i]-y)**2;
    if (d < bd) { bd = d; best = i; }
  }
  return best >= 0 ? D.zoneIds[best] : 'infill';
}
function candidateZone(p, D = demandModel()) {
  const id = p.zoneId || (p.blk && p.blk.d && p.blk.d.id) || (p.slot && p.slot.blk && p.slot.blk.d.id);
  if (id && D.zoneWeights[id]) return id;
  if (p._zoneId) return p._zoneId;
  p._zoneId = nearestDemandZone(p.x, p.y, D);
  return p._zoneId;
}
// Allocate facility counts by the share of residential parcel capacity in each district,
// guaranteeing one site per represented neighborhood whenever the requested count permits.
function zoneQuotas(n, zones, weights) {
  const q = Object.fromEntries(zones.map(z => [z, 0]));
  if (!n || !zones.length) return q;
  let left = n;
  if (n >= zones.length) { zones.forEach(z => q[z]++); left -= zones.length; }
  while (left-- > 0) {
    let best = zones[0], score = -Infinity;
    zones.forEach(z => { const v = (weights[z] || 1) / (q[z] + 1); if (v > score) { score = v; best = z; } });
    q[best]++;
  }
  return q;
}
// Select each service inside its district quota, maximizing uncovered local demand and spacing.
// This keeps suburban, senior, affordable, middle-income and mixed-use areas represented.
function pickCover(c, n, r, first) {
  const D = demandModel(), unc = Float32Array.from(D.ws), picks = [], used = new Set();
  const groups = new Map();
  c.forEach(p => { const z = candidateZone(p, D); if (!groups.has(z)) groups.set(z, []); groups.get(z).push(p); });
  // Bound per-zone candidate scans for responsive Live Server redraws while preserving
  // even spatial coverage across every neighborhood.
  groups.forEach((list, z) => {
    const limit = 260, step = Math.max(1, Math.ceil(list.length / limit));
    if (step > 1) groups.set(z, list.filter((_, i) => i % step === 0));
  });
  const zonePool = [...groups.keys()].filter(z => (D.zoneWeights[z] || 0) > 0);
  const priority = ['senior','afford','midres','suburb','mixed','infill'];
  const zones = n < zonePool.length ? priority.filter(z => zonePool.includes(z)).slice(0, n) : zonePool;
  if (!zones.length) return c.slice(0, n);
  const weights = Object.fromEntries(zones.map(z => [z, D.zoneWeights[z] || 1]));
  const quota = zoneQuotas(n, zones, weights);
  const cover = p => D.near(p.x, p.y, r, i => { unc[i] = 0; });
  const spacing = (p, placed) => { let m = 1e9; for (const q of placed) { const d = Math.hypot(p.x-q.x, p.y-q.y); if (d < m) m = d; } return m; };
  if (first) {
    const z = candidateZone(first, D);
    picks.push(first); used.add(first); if (quota[z] > 0) quota[z]--;
    cover(first);
  }
  const chooseFrom = zone => {
    const list = groups.get(zone) || [];
    let best = null, bestScore = -Infinity;
    const placed = picks.concat(FAC);
    for (const p of list) {
      if (used.has(p)) continue;
      let local = 0, nearby = 0;
      D.near(p.x, p.y, r, i => { if (!unc[i]) return; nearby += unc[i]; if (D.zoneIds[i] === zone) local += unc[i]; });
      const sep = Math.min(spacing(p, placed), r * 2);
      let score = local + nearby * .12 + sep * .04;
      if (FAC.some(q => Math.abs(q.x-p.x) < 24 && Math.abs(q.y-p.y) < 24)) score *= .55;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  };
  zones.forEach(zone => {
    while (quota[zone] > 0 && picks.length < n) {
      const p = chooseFrom(zone);
      if (!p) break;
      picks.push(p); used.add(p); quota[zone]--; cover(p);
    }
  });
  // If a zone lacks enough eligible parcels, redistribute its remaining allocation by unmet demand.
  while (picks.length < n) {
    let bestZone = null, bestNeed = -Infinity;
    zones.forEach(z => {
      const available = (groups.get(z) || []).some(p => !used.has(p));
      if (!available) return;
      const need = (weights[z] || 1) / (picks.filter(p => candidateZone(p, D) === z).length + 1);
      if (need > bestNeed) { bestNeed = need; bestZone = z; }
    });
    if (!bestZone) break;
    const p = chooseFrom(bestZone);
    if (!p) break;
    picks.push(p); used.add(p); cover(p);
  }
  return picks;
}
function nearestPatternPicks(c, targets) {
  const remaining = new Set(c), picks = [];
  targets.forEach(target => {
    let pool = [...remaining];
    if (target.zone) pool = pool.filter(p => candidateZone(p) === target.zone);
    if (!pool.length && target.zone) pool = [...remaining];
    if (!pool.length) return;
    pool.sort((a, b) => Math.hypot(a.x-target.x, a.y-target.y) - Math.hypot(b.x-target.x, b.y-target.y));
    const best = pool[0];
    remaining.delete(best);
    picks.push({ ...best, name:target.name, targetZone:target.zone || candidateZone(best) });
  });
  return { picks, remaining:[...remaining] };
}
function hospitalCrossTargets() {
  const rightX = CITY.w * .82;
  return [
    { x:CITY.w*.50, y:CITY.h*.50, name:'Central General Hospital' },
    { x:CITY.w*.50, y:CITY.h*.17, name:'North General Hospital', zone:'mixed' },
    { x:CITY.w*.50, y:CITY.h*.83, name:'South General Hospital', zone:'midres' },
    { x:CITY.w*.18, y:CITY.h*.50, name:'West General Hospital', zone:'senior' },
    // Keep the eastern hospital on the north / suburban-ring side of the river.
    { x:rightX, y:Math.max(30, riverY(rightX) - 55*GS), name:'Suburban East General Hospital', zone:'suburb' }
  ];
}
function industrialUrgentTargets() {
  return [
    { x:CITY.w*.73, y:CITY.h*.66, name:'Industrial Occupational Clinic 1' },
    { x:CITY.w*.83, y:CITY.h*.77, name:'Industrial Occupational Clinic 2' },
    { x:CITY.w*.93, y:CITY.h*.87, name:'Industrial Occupational Clinic 3' }
  ];
}
function placeFacilities() {
  FAC.length = 0;
  const taken = new Set();
  BLOCKS.forEach(b => { b.fac = null; b.urgentCare = false; b.slots.forEach(s => { s.off = false; s.fac = null; }); });
  FT.forEach(t => {
    if (!t.sym) return;
    const n = Math.min(S.f[t.id].n, 80), c = candidatesFor(t.id, taken);
    if (!c.length || !n) return;
    let picks = [], remaining = c;
    if (t.id === 'hospital') {
      const result = nearestPatternPicks(c, hospitalCrossTargets().slice(0, Math.min(n, 5)));
      picks = result.picks; remaining = result.remaining;
      if (picks.length < n) picks = picks.concat(pickCover(remaining, n-picks.length, CITY.cover.hospital));
    } else if (t.id === 'urgent') {
      const result = nearestPatternPicks(c, industrialUrgentTargets().slice(0, n));
      picks = result.picks;
    } else {
      const f0 = FIRST[t.id], first = f0 ? c.slice().sort((a, b) => Math.hypot(a.x-f0[0], a.y-f0[1]) - Math.hypot(b.x-f0[0], b.y-f0[1]))[0] : null;
      const cr = CITY.cover[t.id];
      if (cr && n > 1) picks = pickCover(c, n, cr, f0 ? first : null);
      else {
        picks = first ? [first] : [c[Math.floor(c.length*.37)]];
        const md = c.map(p => Math.hypot(p.x-picks[0].x, p.y-picks[0].y));
        while (picks.length < n) {
          let bi = -1;
          md.forEach((d, i) => { if (!usedCandidate(c[i], picks) && (bi < 0 || d > md[bi])) bi = i; });
          if (bi < 0 || md[bi] < 3) break;
          const next = c[bi]; picks.push(next);
          c.forEach((p, i) => { md[i] = Math.min(md[i], Math.hypot(p.x-next.x, p.y-next.y)); });
        }
      }
    }
    picks.forEach((p, i) => {
      if (p.blk && t.id === 'urgent') { p.blk.urgentCare = true; taken.add(p.blk); }
      else if (p.blk) { p.blk.fac = t.id; taken.add(p.blk); p.blk.slots.forEach(s => s.off = true); }
      if (p.slot) { p.slot.fac = t.id; p.slot.off = true; }
      const zone = p.blk?.d?.id || p.slot?.blk?.d?.id || p.zoneId || (t.id === 'urgent' ? 'ind' : candidateZone(p));
      FAC.push({ type:t.id, x:p.x, y:p.y, zone, name:p.name || (t.id === 'hospital' ? `General hospital ${i+1}` : t.label + ' ' + (i+1)) });
    });
  });
}
function usedCandidate(p, picks) { return picks.includes(p); }

/* ---------- Live allocation: housing counts -> buildings on the map ---------- */
const BLD = [], BTYPE = { sf1:'1-story single-family home', sf2:'2-story home / duplex', town:'Townhome row', low:'Low-rise apartments', mid:'Mid-rise courtyard apartments', high:'High-rise tower', aff:'Affordable housing complex' };
function allocateHousing() {
  BLD.length = 0; [LOTS, ROWS, SITES].forEach(a => a.forEach(s => s.b = null));
  // Interleave parcel slots by each district's share of available capacity. This avoids
  // assigning nearly all homes to the first district in the generation list while still
  // allocating proportionally to the number of usable parcels in each zone.
  const spreadByZone = slots => {
    const groups = new Map();
    slots.forEach(s => { const id = s.blk.d.id; if (!groups.has(id)) groups.set(id, []); groups.get(id).push(s); });
    const ordered = [];
    groups.forEach((items, id) => items.forEach((slot, i) => ordered.push({ slot, progress:(i + .5) / items.length, id })));
    ordered.sort((a, b) => a.progress - b.progress || a.id.localeCompare(b.id));
    return ordered.map(o => o.slot);
  };
  const lots = spreadByZone(LOTS.filter(s => !s.off)), rows = spreadByZone(ROWS.filter(s => !s.off));
  const put = (slots, type, n, count) => { for (let i = 0; i < n; i++) { const units = Math.round(count*(i+1)/n) - Math.round(count*i/n), s = slots[i];
      s.b = { type, units, pop:Math.max(1, Math.round(units * HT[type].size + ((type === 'sf1' || type === 'sf2') ? ((i * 7919) % 3) - 1 : 0))), zone:s.blk.d, slot:s }; BLD.push(s.b); } };
  const sfTot = S.h.sf1 + S.h.sf2 || 1, nSf = Math.min(lots.length, Math.ceil(S.h.sf1/HT.sf1.upb) + Math.ceil(S.h.sf2/HT.sf2.upb)), n1 = Math.round(nSf * S.h.sf1 / sfTot);
  put(lots, 'sf1', n1, S.h.sf1); put(lots.slice(n1), 'sf2', nSf - n1, S.h.sf2);
  put(rows, 'town', Math.min(rows.length, Math.ceil(S.h.town / HT.town.upb)), S.h.town);
  let sites = SITES.filter(s => !s.off); const dc = s => Math.hypot(s.x - CITY.w/2, s.y - CITY.h/2);
  const pick = (type, sorter) => { sites.sort(sorter); const n = Math.min(sites.length, Math.ceil(S.h[type] / HT[type].upb)); put(sites, type, n, S.h[type]); sites = sites.slice(n); };
  pick('high', (a, b) => (b.cbd ? 1 : 0) - (a.cbd ? 1 : 0) || dc(a) - dc(b)); pick('mid', (a, b) => dc(a) - dc(b));
  pick('aff', (a, b) => (b.blk.d.id === 'afford' ? 1 : 0) - (a.blk.d.id === 'afford' ? 1 : 0)); sites = spreadByZone(sites.filter(s => !s.cbd)); pick('low', () => 0);
  // income tiers: rank buildings by neighborhood desirability, then cut by the household percentages
  const base = { low:.15, mid:.5, high:.85 }, R = rng(3), total = BLD.reduce((a, b) => a + b.units, 0) || 1;
  BLD.forEach(b => { b.score = (b.slot.blk.tb != null ? b.slot.blk.tb : (base[b.zone.tier] || .5)) + (R() - .5) * .45; });
  const aff = BLD.filter(b => b.type === 'aff'); aff.forEach(b => b.tier = 'low');
  const rest = BLD.filter(b => b.type !== 'aff').sort((a, b) => a.score - b.score);
  const lowQuota = Math.max(0, total * S.tiers.low/100 - aff.reduce((a, b) => a + b.units, 0)), midQuota = total * S.tiers.mid/100; let acc = 0;
  rest.forEach(b => { b.tier = acc < lowQuota ? 'low' : acc < lowQuota + midQuota ? 'mid' : 'high'; acc += b.units; });
}

/* ---------- Coverage (equity indicator) ---------- */
let COVERAGE = [];
function computeCoverage() {
  const pts = (...ts) => FAC.filter(f => ts.includes(f.type)).map(f => [f.x, f.y]), tr = STOPS.map(s => [s.x, s.y]).concat(pts('hub'));
  const sample = BLD.filter((_, i) => i % 3 === 0), tot = sample.reduce((a, b) => a + b.pop, 0) || 1;
  const cov = (P, r) => sample.reduce((a, b) => a + (P.some(p => Math.hypot(p[0]-b.slot.x, p[1]-b.slot.y) <= r) ? b.pop : 0), 0) / tot;
  COVERAGE = [['Elementary ≤.5 mi', cov(pts('elem'), 50*GS)], ['High school ≤.9 mi', cov(pts('sec'), 90*GS)], ['Clinics ≤1 mi', cov(pts('clinic','hospital'), 100*GS)], ['Transit ≤0.5 mi', cov(tr, 50*GS)], ['Grocery ≤0.75 mi', cov(pts('grocery'), 75*GS)]];
}

/* =====================================================================
   Earthquake model (M5.0 - M9.0). Shaking is an attenuation curve (MMI-style intensity, ~I..XI) measured from the fault
   line, plus a soft-soil bonus near the river. Everything is recomputed when the magnitude or the city changes.
   ===================================================================== */
const QK_BANDS = [['Moderate', 5, '255,216,74', .1], ['Strong', 6.5, '255,150,30', .11], ['Severe', 8, '236,70,40', .13], ['Violent', 9.2, '178,14,48', .18]];
const QK_ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'], qkRoman = m => QK_ROMAN[Math.max(0, Math.min(11, Math.round(m) - 1))];
const QK_NAMES = { 5:'Moderate', 5.5:'Moderate', 6:'Strong', 6.5:'Strong', 7:'Major', 7.5:'Major', 8:'Great', 8.5:'Great', 9:'Great – catastrophic' };
const QK_CLS = ['None', 'Inspect', 'Damaged', 'Severe damage'], QK_COL = ['#2bb673', '#f2c230', '#ff8a1f', '#d7263d'], QK_RGBA = ['', 'rgba(242,194,48,.2)', 'rgba(255,138,31,.28)', 'rgba(215,38,61,.36)'];
const qkKm = u => u / CITY.upm * 1.609, qkCls = m => m < 6.2 ? 0 : m < 7.4 ? 1 : m < 8.8 ? 2 : 3;
let QK_F = null;
function qkMMI(x, y, M) { let d = 1e9; const f = QK_F || (QK_F = CITY.fault.filter((p, i) => i % 3 === 0 || i === CITY.fault.length - 1)); for (let i = 0; i < f.length - 1; i++) d = Math.min(d, segDist(x, y, f[i][0], f[i][1], f[i+1][0], f[i+1][1]));
  const depth = Number(S.seismicDepth || 12), epic = qkKm(Math.hypot(x-CITY.epi[0],y-CITY.epi[1])); return Math.min(11, 1.45*M + 2.0 - 3.6*Math.log10(Math.hypot(qkKm(d)*.65+epic*.35,depth*.45)+2) + Math.max(0,1-Math.abs(y-riverY(x))/(70*GS))*.85); }
const QK_FRAG = { sf1:0, sf2:.15, town:.3, low:.7, mid:.55, high:.45, aff:.8 }, QK_FRAGZ = { afford:.25, midres:.1, infill:.1, cbd:.1, suburb:-.2 };
const QK_ROLE = { hospital:'triage', clinic:'triage', urgent:'triage', fire:'fire', police:'police', hub:'staging', depot:'staging', elem:'shelter', sec:'shelter', community:'shelter' };
let QK = null;
function quakeModel(M) {
  if (QK && QK.M === M) return QK; const Q = { M }, t0 = 1.45 * M - .648; Q.peak = qkMMI(CITY.epi[0], CITY.epi[1], M);
  Q.zones = QK_BANDS.map(b => { const r = Math.pow(10, .4771 + (t0 - b[1]) / 4) - 3; return r > 0 ? { name:b[0], rgb:b[2], a:b[3], r:r / 1.609 * CITY.upm, km:r } : null; }).filter(Boolean);
  const li = M < 6.5 ? 0 : M < 8 ? 1 : 2; Q.liqLvl = li; Q.liq = { w:36 + (M - 5) * 22, rgb:['186,150,230', '150,70,210', '100,20,150'][li], a:[.22, .28, .36][li], name:['Mild liquefaction watch', 'High liquefaction risk', 'Extreme shoreline / bridge hazard'][li] };
  // surface rupture along the fault (Wells & Coppersmith-style length), centred on the epicenter
  const f = CITY.fault; let ei = 0; f.forEach((p, i) => { if (Math.hypot(p[0]-CITY.epi[0], p[1]-CITY.epi[1]) < Math.hypot(f[ei][0]-CITY.epi[0], f[ei][1]-CITY.epi[1])) ei = i; });
  const half = Math.pow(10, .69 * M - 3.22) / 2 / 1.609 * CITY.upm; Q.rupture = [f[ei]]; let a = 0, b = 0;
  for (let i = ei; i > 0 && a < half; i--) { a += Math.hypot(f[i][0]-f[i-1][0], f[i][1]-f[i-1][1]); Q.rupture.unshift(f[i-1]); } for (let i = ei; i < f.length - 1 && b < half; i++) { b += Math.hypot(f[i+1][0]-f[i][0], f[i+1][1]-f[i][1]); Q.rupture.push(f[i+1]); }
  // bridges: shaking + soft-soil approach penalty
  Q.bridges = BRIDGES.map(br => { const m = qkMMI(br.x, br.y, M) + li * .3; return { b:br, m, cls:m < 6.9 ? 0 : m < 8 ? 1 : m < 9.3 ? 2 : 3 }; });
  Q.nInsp = Q.bridges.filter(x => x.cls === 1).length; Q.nClosed = Q.bridges.filter(x => x.cls === 2).length; Q.nCollapse = Q.bridges.filter(x => x.cls === 3).length;
  // roads: priority routes keep open (green) / restricted (amber) / closed (red) by local shaking
  Q.segs = []; Q.roadClosed = 0; Q.roadInsp = 0;
  ROADS.forEach(r => { if (r.cls === 'wf') return; for (let i = 0; i < r.pts.length - 1; i += 2) { const p = r.pts[i], q = r.pts[Math.min(i + 2, r.pts.length - 1)], mx = (p[0]+q[0])/2, my = (p[1]+q[1])/2; if (!pip(mx, my, CITY.boundary)) continue;
    const m = qkMMI(mx, my, M), cl = m < 7.6 ? 0 : m < 9 ? 1 : 2, len = Math.hypot(q[0]-p[0], q[1]-p[1]) / CITY.upm; if (cl === 2) Q.roadClosed += len; else if (cl === 1) Q.roadInsp += len;
    if (r.cls === 'hwy' || r.cls === 'art') Q.segs.push({ a:p, b:q, cls:cl }); } });
  // buildings: displaced households, vulnerable multi-family structures
  Q.vuln = []; Q.dispHH = 0; Q.dispPop = 0; let pop = 0, hit = 0;
  BLD.forEach(b => { const s = b.slot, m = qkMMI(s.x, s.y, M), sc = m + (QK_FRAG[b.type] || 0) + (b.type === 'high' && M >= 7.5 ? .5 : 0) + (QK_FRAGZ[b.zone.id] || 0), fr = sc < 7.2 ? 0 : Math.min(1, Math.pow((sc - 7.2) / 4.2, 2));
    Q.dispHH += b.units * fr; Q.dispPop += b.pop * fr; pop += b.pop; if (m >= 8) hit += b.pop; if (QK_FRAG[b.type] >= .45) { const cl = qkCls(sc); Q.vuln.push({ x:s.x, y:s.y, r:Math.max(s.w, s.h) * .8, cls:cl, t:b.type }); } });
  Q.utilPct = pop ? hit / pop : 0;
  Q.blockCls = new Uint8Array(BLOCKS.length); BLOCKS.forEach(b => { if (b.fac || (b.d.use !== 'res' && b.d.use !== 'mixed') || !['lot', 'row', 'site'].includes(b.kind)) return; Q.blockCls[b.id] = qkCls(qkMMI(b.cx, b.cy, M) + (QK_FRAGZ[b.d.id] || 0) + (b.kind === 'site' ? .45 : b.kind === 'row' ? .25 : 0)); });
  Q.ind = []; BLOCKS.forEach(b => { if (b.kind !== 'ind' || b.fac) return; b.deco.forEach(d => { if (d.t === 'ware') Q.ind.push({ d, cls:qkCls(qkMMI(d.x, d.y, M) + .45) }); }); });
  Q.plants = FAC.filter(f => ['water', 'wastewater', 'recycle', 'solar'].includes(f.type)).map(f => ({ f, cls:qkCls(qkMMI(f.x, f.y, M) + .35) }));
  Q.nodes = []; Q.impaired = {}; Q.byRole = {}; FAC.forEach(f => { const role = QK_ROLE[f.type]; if (!role || (role === 'shelter' && M < 6)) return; const m = qkMMI(f.x, f.y, M), imp = m >= 9 && f.type !== 'hub';
    Q.nodes.push({ f, role, imp }); Q.byRole[role] = (Q.byRole[role] || 0) + 1; if (imp) Q.impaired[f.type] = (Q.impaired[f.type] || 0) + 1; });
  // hospital surge: injuries ~5% of displaced people vs. surge capacity (hospitals + clinic triage)
  Q.injuries = Q.dispPop * .05; Q.surgeCap = Math.max(0,S.f.hospital.n-(Q.impaired.hospital||0)) * 450 + Math.max(0,S.f.clinic.n-(Q.impaired.clinic||0)) * 45 + Math.max(0,S.f.urgent.n-(Q.impaired.urgent||0)) * 35; Q.surge = Q.injuries / Math.max(1, Q.surgeCap);
  // resilience package sized for this magnitude (bridges, hospitals, fire stations, water plants, older apartments)
  const fac = Math.max(.4, Math.min(1.7, (M - 4) / 3)); Q.retrofit = fac * (BRIDGES.length * 38 + S.f.hospital.n * 55 + S.f.fire.n * 9 + (S.f.water.n + S.f.wastewater.n) * 40 + (S.h.low + S.h.aff + S.h.mid + S.h.high) * .02);
  return (QK = Q);
}
function regen() { QK = null; placeFacilities(); allocateHousing(); computeCoverage(); }
regen();
