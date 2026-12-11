/* =====================================================================
   config.js – ALL static city data lives here. Edit freely.
   World units: 100 units = 1 mile.  800 x 650 units = 8.0 x 6.5 mi = 52 sq mi
   ===================================================================== */
const CITY = {
  w: 800, h: 650, areaSqMi: 52,
  boundary: [[14,26],[300,6],[560,16],[796,26],[796,624],[560,644],[300,634],[14,624]],

  /* Districts, checked in PRIORITY ORDER (first polygon hit wins). Anything uncovered becomes `fallback`.
     cfg = street-grid style: bw/bh block size, st street width, rot rotation (rad), A/L = curve amplitude/wavelength
     (curved suburban streets), mix = share of blocks that are [single-family lots, townhome rows, apartment sites]. */
  districts: [
    { id:'buffer', name:'Green Buffer', use:'park', polys:[ [[508,372],[562,372],[562,650],[508,650]], [[562,372],[800,358],[800,390],[562,398]] ] },
    { id:'ind',    name:'Industrial & Logistics Zone', use:'ind', tier:'mid', polys:[ [[562,398],[800,390],[800,650],[562,650]] ], cfg:{ bw:32,bh:17,st:3.4,rot:0 }, label:[680,520] },
    { id:'cbd',    name:'Central Business District', use:'cbd', tier:'mid', polys:[ [[330,255],[508,250],[508,372],[330,372]] ], cfg:{ bw:8.5,bh:7.5,st:1.8,rot:0 }, label:[420,318] },
    { id:'civic',  name:'Medical & Civic Hub', use:'civic', tier:'mid', polys:[ [[392,184],[448,184],[448,244],[392,244]] ], cfg:{ bw:16,bh:9.5,st:2.2,rot:.08 }, label:[420,213] },
    // V6: the old hub footprint outside the compact campus becomes ordinary mixed-use neighborhoods (housing, shops, offices, civic)
    { id:'mixed',  name:'Mixed-Use Neighborhoods', use:'mixed', tier:'mid', polys:[ [[330,60],[508,60],[508,245],[330,245]] ], cfg:{ bw:13,bh:7.4,st:1.9,rot:.08,A:5,L:46,mix:[.45,.35,.2] }, label:[420,98] },
    { id:'afford', name:'Affordable Housing District', use:'res', tier:'low', polys:[ [[0,372],[260,372],[260,610],[0,610]] ], cfg:{ bw:14.4,bh:6.6,st:1.6,rot:-.22,A:3,L:60,mix:[.4,.2,.4] }, label:[140,490] },
    { id:'midres', name:'Middle-Income Neighborhoods', use:'res', tier:'mid', polys:[ [[220,0],[330,0],[330,245],[220,245]], [[260,372],[508,372],[508,606],[260,606]] ], cfg:{ bw:15.2,bh:6.8,st:1.7,rot:.05,A:3,L:60,mix:[.68,.14,.18] }, label:[400,520] },
    { id:'suburb', name:'Higher-Income Suburban Ring', use:'res', tier:'high', polys:[ [[545,0],[800,0],[800,250],[545,250]], [[545,250],[800,250],[800,398],[562,398],[562,372],[545,372]] ], cfg:{ bw:15.6,bh:7.4,st:1.9,rot:.23,A:6,L:62,mix:[1,0,0] }, label:[670,150] },
    { id:'senior', name:'Senior & Accessible District', use:'res', tier:'mid', polys:[ [[0,0],[220,0],[220,372],[0,372]] ], cfg:{ bw:14.8,bh:6.8,st:1.7,rot:.1,A:6,L:52,mix:[.55,.18,.27] }, label:[170,150] }
  ],
  fallback: { id:'infill', name:'Mixed-Income Infill', use:'res', tier:'mid', cfg:{ bw:15.2,bh:6.8,st:1.7,rot:.05,A:3,L:60,mix:[.68,.14,.18] } },

  // Elliptical parks [x, y, rx, ry, name]
  parks: [ [430,470,40,27,'Grand Meadow Park'], [680,135,38,27,'Highland Park'], [190,548,32,22,'Southside Commons'], [245,105,27,19,'Senior Garden Park'] ],
  piers: [110,265,355,470,590,690],

  /* Roads: cls hwy | art | col (collector). Control points are smoothed into curves and the whole
     design is then stretched to the 10 x 5.2 mi world (see bottom of file). Transit and bike lanes follow these. */
  roads: [
    { id:'R1', name:'I-420 Expressway',      cls:'hwy', pts:[[385,0],[390,110],[416,230],[450,330],[465,440],[445,560],[440,650]] },
    { id:'R2', name:'Crosstown Expressway',  cls:'hwy', pts:[[0,215],[140,208],[290,218],[420,236],[560,205],[700,215],[800,190]] },
    { id:'R3', name:'Southern Beltway',      cls:'art', pts:[[0,412],[170,396],[330,414],[480,398],[600,392],[800,396]] },
    { id:'R4', name:'Westside Avenue',       cls:'art', pts:[[205,0],[196,190],[210,300],[194,420],[212,540],[206,650]] },
    { id:'R5', name:'Eastside Avenue',       cls:'art', pts:[[655,0],[642,200],[654,310],[640,430],[656,540],[650,650]] },
    { id:'R6', name:'Industrial Parkway',    cls:'art', pts:[[540,0],[534,230],[548,300],[536,400],[538,520],[535,650]] },
    { id:'R7', name:'North Boulevard',       cls:'art', pts:[[0,104],[120,96],[300,116],[420,104],[540,110],[700,94],[800,102]] },
    { id:'R8', name:'South Boulevard',       cls:'art', pts:[[0,520],[110,534],[200,524],[420,530],[620,516],[800,526]] },
    { id:'D1', name:'Ralston Diagonal',      cls:'art', pts:[[20,30],[150,118],[260,192],[350,262],[420,346],[470,420],[500,520]] },
    { id:'D2', name:'Cherry Creek Diagonal', cls:'art', pts:[[40,610],[150,520],[250,436],[330,372],[430,292],[520,204],[640,96],[780,24]] },
    { id:'C1', name:'Highland Loop',         cls:'col', pts:[[560,60],[610,70],[680,120],[720,190],[700,240]] },
    { id:'C2', name:'Westridge Drive',       cls:'col', pts:[[44,102],[78,170],[62,214],[40,250]] },
    { id:'C3', name:'Maple Curve',           cls:'col', pts:[[226,404],[262,446],[282,490],[248,524]] },
    { id:'C4', name:'Orchard Way',           cls:'col', pts:[[330,414],[354,456],[346,496],[322,526]] },
    { id:'C5', name:'Aspen Connector',       cls:'col', pts:[[548,300],[590,278],[626,252],[647,238]] }
  ],
  roadHalf: { hwy:3.1, art:2.1, col:1.5, wf:1.6 },
  transit: [
    { name:'Red Line',   color:'#e63946', road:'R2' }, { name:'Blue Line',  color:'#1d6fe0', road:'R1' },
    { name:'Green Line', color:'#1f9d55', road:'R4' }, { name:'Gold Line',  color:'#e6a100', road:'R5' }, { name:'Purple Line',color:'#8e44ad', road:'D2' }
  ],
  bikeRoads: ['R4','R5','R7','R8'],

  // Walk / travel-time rings (world units; 100 = 1 mile)
  rings: { elem:50, sec:80, clinic:100, urgent:80, hospital:150, grocery:75, hub:50 },

  jumps: [
    ['Whole city', null, null, null],
    ['Central Business District / Mixed-Income Core', 420, 320, 4.2],
    ['Lower-Income / Affordable Housing', 175, 490, 4],
    ['Higher-Income Suburban Ring', 670, 150, 4],
    ['Senior & Accessible District', 200, 160, 4],
    ['Waterfront & Parks', 600, 290, 3.6],
    ['Industrial & Logistics Zone', 680, 520, 3.6],
    ['Medical & Civic Hub', 420, 213, 7]
  ],

  crisis: {
    none:   { label:'None' },
    heat:   { label:'Extreme Heat', zones:['afford','cbd','midres','infill','ind'], color:'255,80,60', hubs:['community','library','senior'], msg:'Low-canopy, high-heat areas tinted. Cooling centers highlighted.' },
    flood:  { label:'Flooding', flood:true, color:'40,120,255', hubs:['community','elem'], msg:'Floodplain along the river. Shelters outside it highlighted.' },
    health: { label:'Public Health Surge', zones:['senior','afford'], color:'200,40,160', hubs:['hospital','clinic','urgent','mental'], msg:'Highest-need districts tinted. Hospitals, neighborhood clinics and industrial urgent-care sites pulse.' },
    power:  { label:'Transit / Power Disruption', zones:['ind','cbd','civic'], color:'255,160,0', hubs:['solar','hub','depot'], msg:'Industrial, CBD and civic grids at risk. Solar, hubs and depots highlighted.' },
    quake:  { label:'Earthquake (M5.0 – M9.0)', quake:true }
  },

  landUse: [ ['Housing',22,'#f6d98d'],['Business / CBD',4.5,'#f2c744'],['Industry & logistics',6.5,'#cdc3dd'],['Transportation',6,'#ffb45e'],['Parks & green space',9.5,'#bfe3a8'],['Public services',3.5,'#c9dcf0'] ],

  demo: {
    age:   [['Children (under 18)',21],['Working-age adults (18–64)',63],['Older adults (65+)',16]],
    race:  [['White (non-Hispanic)',58],['Hispanic or Latino',18],['Black or African American',12],['Asian',8],['Two or more / other',4]],
    lang:  [['English only',80],['Language other than English',20]],
    edu:   [['High school / equivalent',25],['Some college / associate',28],["Bachelor's or higher",36],['Less than high school',11]],
    hh:    [['Married with children',22],['Married without children',28],['Single-parent',9],['Living alone',29],['Other non-family / multi-generational',12]],
    medianIncome: 72500, poverty: 11.5
  }
};

/* ---------- Shape the design into the final world ----------
   Everything above is authored in an 800 x 650 design space. Here roads are smoothed into curves and the
   whole layout is stretched to 1000 x 520 units (10 x 5.2 mi = 52 sq mi) so it fills a widescreen map view.
   Buildings and street grids are generated afterwards in the stretched space, so they are never distorted. */
/* GS = map-expansion factor (V4). The design is scaled up uniformly so the world is bigger and more open; the
   official area stays 52 sq mi, so 1 mile = CITY.upm world units (= 100 * GS). */
const GS = 1.4, SX = 1.25 * GS, SY = 0.8 * GS;
// Organic closed shape (park outlines, ponds): radius wobbles with a few harmonics, then rotated
const blob = (cx, cy, rx, ry, rot, seed, n = 56, amp = 1) => { const f = [seed*1.7 + .3, seed*2.3 + 1.1, seed*3.1 + 2.2], o = [], ca = Math.cos(rot), sa = Math.sin(rot);
  for (let i = 0; i < n; i++) { const t = i / n * 6.28318, r = 1 + amp * (.16*Math.sin(2*t + f[0]) + .11*Math.sin(3*t + f[1]) + .07*Math.sin(5*t + f[2])), u = rx*r*Math.cos(t), v = ry*r*Math.sin(t); o.push([cx + u*ca - v*sa, cy + u*sa + v*ca]); } return o; };
(function shapeCity() {
  const P = p => [p[0] * SX, p[1] * SY], smooth = (pts, n = 9) => { const o = [], g = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
    for (let i = 0; i < pts.length - 1; i++) for (let t = 0; t < n; t++) { const u = t / n, u2 = u*u, u3 = u2*u, p0 = g(i-1), p1 = g(i), p2 = g(i+1), p3 = g(i+2);
      o.push([0,1].map(k => .5 * ((2*p1[k]) + (-p0[k] + p2[k])*u + (2*p0[k] - 5*p1[k] + 4*p2[k] - p3[k])*u2 + (-p0[k] + 3*p1[k] - 3*p2[k] + p3[k])*u3))); }
    o.push(pts[pts.length-1]); return o; };
  CITY.w = 800 * SX; CITY.h = 650 * SY; CITY.upm = 100 * GS;
  [...CITY.districts, CITY.fallback].forEach(d => { if (d.cfg && d.use !== 'ind') d.cfg.st *= 1.45; });   // wider local streets: blocks spaced out so every block has a clear street around it
  CITY.boundary = CITY.boundary.map(P);
  [...CITY.districts, CITY.fallback].forEach(d => { if (d.polys) d.polys = d.polys.map(poly => poly.map(P)); if (d.label) d.label = P(d.label); });
  // Parks keep the [x, y, rx, ry, name] array form, plus organic outline / meadow / pond / sports field / winding trail
  CITY.parks = CITY.parks.map((q, i) => { const x = q[0]*SX, y = q[1]*SY, rx = q[2]*1.3*GS, ry = q[3]*1.2*GS, rot = (i - 1.5) * .35, a = [x, y, rx, ry, q[4]];
    a.poly = blob(x, y, rx, ry, rot, i + 1, 60, 1); a.inner = blob(x, y, rx*.72, ry*.7, rot, i + 8, 48, 1.1);
    a.pond = blob(x - rx*.22, y + ry*.18, rx*.22, ry*.17, rot + .5, i + 3, 28, .9); a.field = [x + rx*.3, y - ry*.26, rx*.3, ry*.3, rot];
    a.trail = []; for (let t = 0; t <= 1.001; t += 1/28) { const u = (t - .5) * 1.5 * rx, v = Math.sin(t*6.2 + i)*ry*.32 + Math.sin(t*11 + i)*ry*.06; a.trail.push([x + u*Math.cos(rot) - v*Math.sin(rot), y + u*Math.sin(rot) + v*Math.cos(rot)]); }
    // Recreation features (centre as fraction of the meadow, clearance radius). Each park gets its own mix.
    const PF = { soccer:[.30,-.28,8], baseball:[-.36,-.30,9], tennis:[.42,.30,5.2], basket:[.14,.44,3.6], play:[-.58,.12,4.6], pavilion:[-.02,-.52,4.4] },
      SETS = [['soccer','baseball','tennis','play','pavilion'], ['soccer','basket','play','pavilion','tennis'], ['baseball','tennis','basket','play','pavilion'], ['pavilion','play','basket']];
    const cr = Math.cos(rot), sr = Math.sin(rot), W = (u, v) => [x + (u*rx)*cr - (v*ry)*sr, y + (u*rx)*sr + (v*ry)*cr];
    a.rot = rot; a.feat = SETS[i % 4].map(n => { const f = PF[n], pt = W(f[0], f[1]); return { n, x:pt[0], y:pt[1], r:f[2] * 1.8 }; });
    a.pondC = W(-.22, .18); a.pondR = Math.max(rx*.22, ry*.17);
    a.tuft = []; for (let j = 0, n = 0; j < 160 && n < 26; j++) { const r1 = Math.abs(Math.sin((i+1)*12.9 + j*7.7)), r2 = Math.abs(Math.sin((i+2)*4.1 + j*3.3)), r3 = Math.abs(Math.sin((i+3)*9.7 + j*5.1)), t = r1*6.28, rr = .3 + r2*.62, tx = x + Math.cos(t)*rx*rr*.98, ty = y + Math.sin(t)*ry*rr*.98, tr = .8 + r3*1.5;
      if (a.feat.some(f => Math.hypot(tx - f.x, ty - f.y) < f.r + tr) || Math.hypot(tx - a.pondC[0], ty - a.pondC[1]) < a.pondR*1.35 + tr || a.trail.some(q => Math.hypot(tx - q[0], ty - q[1]) < tr + 1)) continue; a.tuft.push([tx, ty, tr, r3]); n++; }
    return a; });
  CITY.piers = CITY.piers.map(x => x * SX);
  Object.keys(CITY.rings).forEach(k => CITY.rings[k] *= GS);
  CITY.cover = { elem:50, sec:90, clinic:100, urgent:80, hospital:150, pharmacy:45, grocery:75, fire:85, police:105, park:60, library:110, community:80, mental:160, homeless:160, senior:100, sports:140, culture:220 }; Object.keys(CITY.cover).forEach(k => CITY.cover[k] *= GS);
  const nearOn = (pt, self) => { let b = null, bd = 1e9; CITY.roads.forEach(o => { if (o === self || o.cls === 'col') return; for (let i = 0; i < o.pts.length - 1; i++) { const a = o.pts[i], c2 = o.pts[i+1], dx = c2[0]-a[0], dy = c2[1]-a[1], t = Math.max(0, Math.min(1, ((pt[0]-a[0])*dx + (pt[1]-a[1])*dy) / (dx*dx + dy*dy))), q = [a[0] + dx*t, a[1] + dy*t], d = Math.hypot(q[0]-pt[0], q[1]-pt[1]); if (d < bd) { bd = d; b = q; } } }); return bd < 40 ? b : null; };
  CITY.roads.forEach(r => { if (r.cls !== 'col') return; [0, r.pts.length - 1].forEach(i => { const q = nearOn(r.pts[i], r); if (q) r.pts[i] = q; }); });
  CITY.roads.forEach(r => { r.pts = smooth(r.pts).map(P); });
  // Underground light rail (ghost layer): two diagonal cross-city lines meeting near downtown.
  // Line 1 runs top-right to bottom-left; Line 2 runs top-left to bottom-right.
  CITY.metro = { name:'Underground Light Rail', lines:[
    { name:'Line 1', pts:smooth([[780,28],[660,120],[540,220],[420,325],[300,430],[170,535],[20,620]], 8).map(P) },
    { name:'Line 2', pts:smooth([[20,28],[155,125],[280,225],[420,325],[550,425],[675,525],[780,620]], 8).map(P) }
  ] };
  // Earthquake fault (design space -> world): a NW-SE strike-slip fault crossing the river near downtown; epicenter sits on it
  CITY.fault = smooth([[230,-40],[320,150],[430,300],[470,330],[540,430],[640,600],[700,700]], 8).map(P); CITY.epi = P([470,330]);
  CITY.jumps = CITY.jumps.map(j => j[1] == null ? j : [j[0], j[1]*SX, j[2]*SY, j[3]]);
})();
