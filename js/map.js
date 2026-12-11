/* =====================================================================
   map.js – canvas renderer with level-of-detail, pan/zoom, picking, PNG export.
   draw() is a pure function of (context, size, view, ratio) so the same code
   renders the screen and the high-resolution export.
   ===================================================================== */
const cv = $('#map'), cx = cv.getContext('2d');
let V = { k:1, x:0, y:0 }, dirty = true, sel = null, anim = null, mouse = [0,0], DPR = 1;
const MAXK = 30, MINK = 0.5;

function resize() { DPR = window.devicePixelRatio || 1; cv.width = cv.clientWidth * DPR; cv.height = cv.clientHeight * DPR; dirty = true; }
function fit() { const W = cv.clientWidth, H = cv.clientHeight, k = Math.min(W/CITY.w, H/CITY.h) * 0.97; return { k, x:(W - CITY.w*k)/2, y:(H - CITY.h*k)/2 }; }
function flyTo(wx, wy, k) { const W = cv.clientWidth, H = cv.clientHeight; anim = { from:{...V}, to: wx == null ? fit() : { k, x:W/2 - wx*k, y:H/2 - wy*k }, t0:performance.now() }; }
function zoomAt(px, py, f) { const nk = Math.min(MAXK, Math.max(MINK, V.k * f)); V.x = px - (px - V.x) * nk / V.k; V.y = py - (py - V.y) * nk / V.k; V.k = nk; dirty = true; }
const toWorld = (px, py) => [(px - V.x)/V.k, (py - V.y)/V.k];

/* ---------- Drawing helpers ---------- */
const path = (c, pts) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); };
const line = (c, pts, w, col, dash) => { path(c, pts); c.lineWidth = w; c.strokeStyle = col; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); };
const PAST = { low:'#f5d7c8', mid:'#f5ebc6', high:'#d4ebda' }, ROOF = { low:['#cf6f4f','#dd8a6c','#b95c3f'], mid:['#c9a041','#d9b95e','#b48b2f'], high:['#4f9a7b','#68b394','#3f866a'] };
const LAWN = '#cfe5b4', FAC_BLOCK_FILL = { park:'#b9e0a0', sports:'#b9e0a0', elem:'#e2eed0', sec:'#e2eed0', hospital:'#e4ecf6', cityhall:'#e6e0f0', recycle:'#d9d1e5', solar:'#d9d1e5', depot:'#d9d1e5' };
const PARK_PATH = (() => { const p = new Path2D(), up = [], dn = []; for (let x = -10; x <= CITY.w + 10; x += 10) { up.push([x, riverY(x) - ribbonW(x)]); dn.push([x, riverY(x) + ribbonW(x)]); }
  const pts = up.concat(dn.reverse()); p.moveTo(pts[0][0], pts[0][1]); pts.forEach(q => p.lineTo(q[0], q[1])); p.closePath();
  CITY.parks.forEach(q => { p.moveTo(q.poly[0][0], q.poly[0][1]); q.poly.forEach(t => p.lineTo(t[0], t[1])); p.closePath(); });
  CITY.districts.filter(d => d.id === 'buffer').forEach(d => d.polys.forEach(poly => { p.moveTo(poly[0][0], poly[0][1]); poly.forEach(q => p.lineTo(q[0], q[1])); p.closePath(); })); return p; })();
const rnd = (id, i) => { const x = Math.sin(id * 12.9898 + i * 78.233) * 43758.5453; return x - Math.floor(x); };

// ---- shared small props: parked cars, yard trees, bushes, rooftop solar
const CAR_COL = ['#c9505f', '#4a78b8', '#e6e8ec', '#4f5864', '#d8a53a', '#3f8f6b'];
const car = (c, x, y, l, wd, i, vert) => { c.save(); c.translate(x, y); if (vert) c.rotate(1.5708); c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(-l/2 + .05, -wd/2 + .05, l, wd); c.fillStyle = CAR_COL[Math.abs(Math.floor(i)) % 6]; c.fillRect(-l/2, -wd/2, l, wd);
  c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(-l*.16, -wd*.36, l*.36, wd*.72); c.fillStyle = 'rgba(30,40,60,.35)'; c.fillRect(l*.2, -wd*.34, l*.1, wd*.68); c.restore(); };
const yardTree = (c,x,y,r,i) => { c.fillStyle='rgba(26,49,38,.23)'; c.beginPath(); c.ellipse(x+r*.42,y+r*.35,r*1.12,r*.8,.5,0,Math.PI*2);c.fill(); const palette=['#315d49','#48785a','#65956b','#86a875']; for(let j=0;j<6;j++){const a=j*Math.PI/3+i*.13;c.fillStyle=palette[(j+Math.abs(Math.floor(i)))%4];c.beginPath();c.arc(x+Math.cos(a)*r*.36,y+Math.sin(a)*r*.36,r*.65,0,Math.PI*2);c.fill();}c.fillStyle='#a5bd86';c.beginPath();c.arc(x-r*.2,y-r*.22,r*.28,0,Math.PI*2);c.fill(); };
const bush = (c, x, y, r) => { c.fillStyle = '#5aa05a'; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); c.fillStyle = 'rgba(220,255,170,.45)'; c.beginPath(); c.arc(x - r*.3, y - r*.3, r*.5, 0, 6.3); c.fill(); };
const solar = (c, x, y, w, h) => { c.fillStyle = '#27407a'; c.fillRect(x, y, w, h); c.strokeStyle = 'rgba(190,210,245,.7)'; c.lineWidth = .025; c.beginPath(); for (let i = 1; i < 4; i++) { c.moveTo(x + w*i/4, y); c.lineTo(x + w*i/4, y + h); } c.moveTo(x, y + h/2); c.lineTo(x + w, y + h/2); c.stroke(); };
const acBox = (c, x, y, z) => { c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x - z/2 + z*.15, y - z/2 + z*.15, z, z); c.fillStyle = '#b9bfc9'; c.fillRect(x - z/2, y - z/2, z, z); c.fillStyle = '#7f8794'; c.beginPath(); c.arc(x, y, z*.3, 0, 6.3); c.fill(); };

// Houses sit inside their lot: lawn, driveway to the street, parked car, shadow, pitched roof (ridge + two slopes), chimney,
// back-yard patio / fence / trees / bushes and (on some roofs) solar panels when zoomed in
function house(c, s, b, det, fine) {
  c.save(); c.translate(s.x, s.y); c.rotate(s.ang); const w = s.w, h = s.h, rc = ROOF[b.tier][b.type === 'sf2' ? 1 : 0], sd = s.flip < 0 ? -1 : 1, id = Math.floor(s.x * 7.3 + s.y * 13.1), dl = (s.lh - h) / 2;
  if (det) {
    c.fillStyle = LAWN; c.fillRect(-s.lw/2, -s.lh/2, s.lw, s.lh);
    c.fillStyle = '#cfcabd'; c.fillRect(-w*.46, sd > 0 ? h/2 : -h/2 - dl, w*.3, dl);                       // driveway meets the street edge
    c.fillStyle = '#ded9cc'; c.fillRect(w*.14, sd > 0 ? h/2 : -h/2 - dl, w*.09, dl * .92);                  // front walk
    if (rnd(id, 1) < .72) car(c, -w*.31, sd * (h/2 + dl * .5), dl * .66, w*.2, id, true);
    if (fine) {   // back yard: patio, fence, trees, bushes
      const bd = dl, by = sd > 0 ? -h/2 - bd : h/2;
      c.fillStyle = '#d8ccb0'; c.fillRect(-w*.12, sd > 0 ? -h/2 - bd*.55 : h/2, w*.38, bd*.55);
      c.strokeStyle = '#a58c6b'; c.lineWidth = .05; c.strokeRect(-s.lw/2 + .04, by + .02, s.lw - .08, bd - .04);
      yardTree(c, -w*.56, sd * (-h/2 - bd*.5), Math.min(.34, bd*.5), id); if (rnd(id, 3) < .5) yardTree(c, w*.58, sd * (h/2 + dl*.55), .26, id + 1);
      bush(c, -w*.18, sd * (h/2 + .12), .13); bush(c, w*.3, sd * (h/2 + .12), .12);
    } else if (rnd(id, 2) < .6) yardTree(c, w*.56, sd * (-h/2 - dl*.5), Math.min(.3, dl*.5), id);
    c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(-w/2 + .17, -h/2 + .17, w, h);
  }
  c.fillStyle = rc; c.fillRect(-w/2, -h/2, w, h);
  if (det) { c.fillStyle = 'rgba(255,255,255,.17)'; c.fillRect(-w/2, -h/2, w, h/2); c.fillStyle = 'rgba(0,0,0,.13)'; c.fillRect(-w/2, 0, w, h/2);
    if (b.type === 'sf2') { c.fillStyle = ROOF[b.tier][2]; c.fillRect(-w*.12, -h/2, w*.62, h*.55); c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(-w*.12, -h/2, w*.62, h*.27); }
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = .04; c.beginPath(); c.moveTo(-w/2 + .04, 0); c.lineTo(w/2 - .04, 0); c.stroke();       // ridge
    c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = .05; c.strokeRect(-w/2, -h/2, w, h);
    if (fine) { c.fillStyle = '#7a665a'; c.fillRect(w*.26, -h*.3, w*.1, h*.2); c.fillStyle = '#a89484'; c.fillRect(w*.26, -h*.3, w*.1, h*.07);   // chimney
      if (b.tier !== 'low' && rnd(id, 5) < (b.tier === 'high' ? .5 : .26)) solar(c, -w*.36, sd > 0 ? -h*.44 : h*.06, w*.46, h*.36); } }
  c.restore();
}
// Townhomes, apartments and towers: parking, rooftop AC / solar, courtyards and plaza trees when zoomed in
function multi(c, s, b, det, fine) {
  c.save(); c.translate(s.x, s.y); c.rotate(s.ang); const w = s.w, h = s.h, dk = TIER[b.tier][1], sd = s.flip < 0 ? -1 : 1, id = Math.floor(s.x * 5.7 + s.y * 9.3);
  const cars = (n, y, l) => { for (let i = 0; i < n; i++) if (rnd(id, 20 + i) < .75) car(c, -w*.42 + (i + .5) * (w*.84 / n), y, l, l*.52, id + i, false); };
  if (b.type === 'town') { if (det) { c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(-w/2 + .3, -h/2 + .3, w, h); c.fillStyle = '#c9c4b8'; c.fillRect(-w/2, sd > 0 ? h/2 : -h/2 - .5, w, .5); cars(6, sd * (h/2 + .25), .38); } c.fillStyle = ROOF[b.tier][2]; c.fillRect(-w/2, -h/2, w, h);
    if (det) { c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(-w/2, -h/2, w, h/2); c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = .08; c.beginPath(); for (let i = 1; i < 6; i++) { c.moveTo(-w/2 + w*i/6, -h/2); c.lineTo(-w/2 + w*i/6, h/2); } c.stroke();
      c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = .05; c.strokeRect(-w/2, -h/2, w, h); for (let i = 0; i < 6; i++) { const ux = -w/2 + w*(i + .5)/6; if (rnd(id, i) < .45) acBox(c, ux, -sd*h*.22, .2); else if (fine && rnd(id, i + 9) < .4) solar(c, ux - w*.06, sd > 0 ? -h*.4 : h*.04, w*.12, h*.36); } } }
  else if (b.type === 'low') { if (det) { c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(-w/2 + .5, -h/2 + .5, w, h); parking(c, 0, sd * (h/2 + .45), w*.92, .6, det); } c.fillStyle = dk; c.fillRect(-w/2, -h/2, w, h);
    if (det) { c.fillStyle = 'rgba(255,255,255,.3)'; for (let i = 0; i < 5; i++) c.fillRect(-w/2 + .5 + i*w/5.2, -h/2 + .4, w/7, h - .8);
      c.fillStyle = '#9ccf86'; c.fillRect(-w*.28, -h*.24, w*.56, h*.48); c.fillStyle = '#e4dcc8'; c.fillRect(-w*.28, -.05, w*.56, .1); yardTree(c, -w*.12, 0, h*.12, id); yardTree(c, w*.14, h*.04, h*.1, id + 2);
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = .05; c.strokeRect(-w/2, -h/2, w, h); acBox(c, -w*.4, -h*.38, .22); acBox(c, w*.4, h*.38, .22); acBox(c, w*.4, -h*.38, .22); } }
  else if (b.type === 'mid') { if (det) { c.fillStyle = 'rgba(0,0,0,.24)'; c.fillRect(-w*.46 + .7, -h*.5 + .7, w*.92, h); parking(c, 0, sd * (h/2 + .5), w*.8, .62, det); } c.fillStyle = dk; c.fillRect(-w*.46, -h*.5, w*.92, h);
    c.fillStyle = det ? '#9ccf86' : TIER[b.tier][0]; c.fillRect(-w*.28, -h*.26, w*.56, h*.52); if (det) { c.fillStyle = '#6aa9d6'; c.beginPath(); c.arc(0, 0, h*.12, 0, 6.3); c.fill(); c.fillStyle = '#e4dcc8'; c.fillRect(-w*.28, -.04, w*.14, .08);
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = .05; c.strokeRect(-w*.46, -h*.5, w*.92, h); acBox(c, -w*.4, -h*.4, .22); acBox(c, w*.4, -h*.4, .22); acBox(c, w*.4, h*.4, .22); yardTree(c, -w*.18, h*.12, h*.1, id); } }
  else if (b.type === 'high') { const t = Math.min(w, h) * .62; if (det) { c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(-t/2 + 1.6, -t/2 + 1.6, t, t); }
    c.fillStyle = '#c8ccd4'; c.fillRect(-w*.46, -h*.4, w*.92, h*.8); c.fillStyle = dk; c.fillRect(-t/2, -t/2, t, t);
    if (det) { c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(-t*.3, -t*.3, t*.6, t*.6); c.fillStyle = dk; c.fillRect(-t*.12, -t*.12, t*.24, t*.24); c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = .05; c.strokeRect(-t/2, -t/2, t, t);
      acBox(c, -t*.32, -t*.32, .25); acBox(c, t*.32, t*.32, .25); c.strokeStyle = '#e8eef5'; c.lineWidth = .06; c.beginPath(); c.arc(t*.3, -t*.3, t*.14, 0, 6.3); c.stroke();     // rooftop helipad ring
      [[-w*.4, -h*.34], [w*.4, -h*.34], [-w*.4, h*.34], [w*.4, h*.34]].forEach((p, i) => yardTree(c, p[0], p[1], .3, id + i)); } }
  else { if (det) { c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(-w/2 + .5, -h/2 + .5, w, h*.55); cars(5, sd * (h/2 + .2), .34); } c.fillStyle = '#e8774f'; c.fillRect(-w/2, -h/2, w, h*.55); c.fillStyle = '#c95f3c'; c.fillRect(-w/2, -h/2, w*.38, h);
    if (det) { c.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 6; i++) c.fillRect(-w/2 + .5 + i*w/6.6, -h/2 + .3, w/10, h*.4); acBox(c, w*.3, -h*.08, .2); acBox(c, w*.1, -h*.08, .2); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = .05; c.strokeRect(-w/2, -h/2, w, h*.55); } }
  c.restore();
}
const hvac = (c, x, y, z, det) => { c.fillStyle = 'rgba(0,0,0,.18)'; if (det) c.fillRect(x - z/2 + z*.12, y - z/2 + z*.12, z, z); c.fillStyle = '#b4bac4'; c.fillRect(x - z/2, y - z/2, z, z);
  if (det) { c.fillStyle = '#868d99'; c.beginPath(); c.arc(x, y, z*.33, 0, 6.3); c.fill(); c.strokeStyle = '#eef1f5'; c.lineWidth = z*.07; c.beginPath(); c.moveTo(x - z*.28, y); c.lineTo(x + z*.28, y); c.moveTo(x, y - z*.28); c.lineTo(x, y + z*.28); c.stroke(); } };
const skylight = (c, x, y, w, h, det) => { c.fillStyle = det ? '#f4fbff' : '#e4f1fa'; c.fillRect(x - w/2, y - h/2, w, h); if (det) { c.strokeStyle = '#8fb4d4'; c.lineWidth = .08; c.strokeRect(x - w/2, y - h/2, w, h); c.beginPath(); c.moveTo(x, y - h/2); c.lineTo(x, y + h/2); c.stroke(); } };
const parking = (c, x, y, w, h, det, vert) => { c.fillStyle = '#cfd3da'; c.fillRect(x - w/2, y - h/2, w, h); if (det) { c.strokeStyle = '#fff'; c.lineWidth = .09; c.beginPath(); for (let t = -w/2 + .7; t < w/2; t += .75) { c.moveTo(x + t, y - h/2 + .1); c.lineTo(x + t, y + h/2 - .1); } c.stroke();
  c.fillStyle = ['#c0485a', '#4a78b8', '#ddd', '#5a6470'][0]; for (let t = -w/2 + .85; t < w/2 - .5; t += 1.5) { c.fillStyle = ['#c9505f', '#4a78b8', '#e6e8ec', '#5a6470'][Math.floor(Math.abs(Math.sin(t * 91.7 + x)) * 4)]; c.fillRect(x + t, y - h*.3, .4, h*.6); } } };
function deco(c, d, det) {
  c.save(); c.translate(d.x, d.y); c.rotate(d.ang); const w = d.w, h = d.h, sh = det ? 'rgba(0,0,0,.2)' : null;
  if (d.t === 'ware') {   // industrial: roof seams, HVAC, skylight strips, parking strip, loading bays
    const col = { whs:'#bab4c8', mfg:'#a9b1c6', ful:'#c3bed2', cold:'#c9d8e6' }[d.sub];
    if (det) { parking(c, -w*.22, -h/2 - 1.1, w*.5, 1.5, det); c.fillStyle = sh; c.fillRect(-w/2 + .9, -h/2 + .9, w, h); }
    c.fillStyle = col; c.fillRect(-w/2, -h/2, w, h);
    if (det) { c.strokeStyle = 'rgba(70,64,90,.45)'; c.lineWidth = .1; c.strokeRect(-w/2 + .35, -h/2 + .35, w - .7, h - .7);
      if (d.sub === 'mfg') { c.lineWidth = .18; c.beginPath(); for (let x = -w/2 + 1.6; x < w/2 - 1; x += 1.6) { c.moveTo(x, -h/2 + .5); c.lineTo(x + .9, h/2 - .5); } c.stroke(); }
      else { c.lineWidth = .08; c.beginPath(); for (let x = -w/2 + 2; x < w/2; x += 2) { c.moveTo(x, -h/2 + .4); c.lineTo(x, h/2 - .4); } c.stroke(); }
      for (let i = 0; i < 3; i++) skylight(c, -w*.3 + i*w*.3, -h*.15, 2.6, .9, det);
      const n = d.sub === 'cold' ? 6 : 3; for (let i = 0; i < n; i++) hvac(c, -w*.4 + i * (w*.8/(n-1 || 1)), h*.22, 1.2, det);
      if (d.sub === 'mfg') { c.fillStyle = '#8a8296'; c.fillRect(w*.38, -h*.38, .9, .9); c.fillRect(w*.3, -h*.38, .9, .9); } }
    else { c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(-w*.42, -h*.3, w*.3, h*.25); c.fillStyle = '#9d97ad'; c.fillRect(w*.1, h*.1, w*.28, h*.22); }
  } else if (d.t === 'dock') {   // truck apron with numbered loading bays and parked trailers
    c.fillStyle = '#8f8a9c'; c.fillRect(-d.w/2, -d.h/2, d.w, d.h);
    if (det) { c.fillStyle = '#4f4a62'; for (let x = -d.w/2 + 1; x < d.w/2 - .5; x += 2.2) c.fillRect(x, -d.h/2, 1.2, .55);
      c.fillStyle = '#fff'; for (let x = -d.w/2 + 1.2; x < d.w/2; x += 2.2) c.fillRect(x, -d.h/2 + .6, .4, d.h*.55);
      [-d.w*.3, d.w*.05, d.w*.32].forEach((x, i) => { c.fillStyle = '#eef0f4'; c.fillRect(x, -d.h*.1, 2, d.h*.42); c.fillStyle = ['#c9505f', '#4a78b8', '#e8a03a'][i]; c.fillRect(x + 2, -d.h*.1, .6, d.h*.42); }); }
  } else if (d.t === 'inst') {   // medical / civic: parking lot, flat roof with parapet, skylights, HVAC, entrance canopy
    const col = { hosp:'#b9cfe9', urgent:'#c3d8ef', rehab:'#bfe0d8', phd:'#c9d8e6', court:'#e2dacb', univ:'#cfd0ec', imaging:'#a9c4d6', mob:'#b5cbe8', lab:'#a7bdd8', records:'#d6d3e6', library:'#e6dcc6', commctr:'#ecd8c4', post:'#dde3ec', senior:'#e7dcee' }[d.sub];
    c.fillStyle = '#cfd3da'; c.fillRect(-w*.72, -h*.74, w*1.44, h*1.5); if (det) parking(c, 0, h*.58, w*1.3, h*.26, det);
    c.fillStyle = sh || 'rgba(0,0,0,.08)'; if (det) c.fillRect(-w*.46 + .7, -h*.5 + .1 + .7, w*.92, h*.78);
    c.fillStyle = col; c.fillRect(-w*.46, -h*.52, w*.92, h*.8); c.strokeStyle = '#8fa8cc'; c.lineWidth = det ? .25 : .15; c.strokeRect(-w*.46, -h*.52, w*.92, h*.8);
    if (det) { c.fillStyle = 'rgba(255,255,255,.4)'; c.fillRect(-w*.38, -h*.44, w*.76, h*.64);
      skylight(c, -w*.18, -h*.12, w*.26, h*.2, det); if (d.sub !== 'records') skylight(c, w*.2, -h*.12, w*.2, h*.2, det);
      hvac(c, -w*.28, h*.1, 1, det); hvac(c, w*.05, h*.1, 1, det); if (d.sub === 'lab') { hvac(c, w*.3, h*.1, 1.2, det); c.fillStyle = '#8a98aa'; for (let i = 0; i < 4; i++) c.fillRect(-w*.3 + i*.9, -h*.4, .4, .4); }
      c.fillStyle = '#9fb3cc'; c.fillRect(-w*.12, h*.28, w*.24, .55);   // entrance canopy
      if (d.sub === 'court') { c.strokeStyle = '#b9ad98'; c.lineWidth = .12; c.beginPath(); for (let i = 0; i < 6; i++) { c.moveTo(-w*.3 + i*w*.12, h*.18); c.lineTo(-w*.3 + i*w*.12, h*.32); } c.stroke(); }
      if (d.sub === 'hosp') { c.fillStyle = '#f4f7fb'; c.beginPath(); c.arc(-w*.28, -h*.3, h*.12, 0, 6.3); c.fill(); c.fillStyle = '#e63946'; c.font = `700 ${h*.2}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('H', -w*.28, -h*.3); }
      if (d.sub === 'mob' || d.sub === 'urgent' || d.sub === 'hosp') { c.fillStyle = '#e63946'; c.fillRect(w*.28 - .15, -h*.42, .3, 1.1); c.fillRect(w*.28 - .55, -h*.42 + .4, 1.1, .3); } }
  } else if (d.t === 'office') {   // downtown commercial: plaza pad, roof terrace, HVAC and glass lantern
    const col = { off:'#c7d1de', retail:'#e5d1b2', mixed:'#d6cfc6' }[d.sub];
    c.fillStyle = '#cfc7b4'; c.fillRect(-w*.58, -h*.58, w*1.16, h*1.16); if (det) { c.fillStyle = sh; c.fillRect(-w*.4 + .6, -h*.4 + .6, w*.8, h*.8); }
    c.fillStyle = col; c.fillRect(-w*.4, -h*.4, w*.8, h*.8); c.strokeStyle = 'rgba(70,70,90,.5)'; c.lineWidth = det ? .2 : .12; c.strokeRect(-w*.4, -h*.4, w*.8, h*.8);
    if (det) { skylight(c, -w*.1, -h*.1, w*.28, h*.28, det); hvac(c, w*.2, -h*.2, .9, det); hvac(c, w*.2, h*.15, .9, det); hvac(c, -w*.24, h*.24, .9, det); }
  }
  c.restore();
}
/* =====================================================================
   Earthquake overlays. quakeUnder() draws beneath buildings (shaking zones, damaged blocks, liquefaction);
   quakeOver() draws above them (fault, rupture, ripples, bridges, vulnerable structures, emergency network).
   ===================================================================== */
const LIQ_PATS = {};
function liqPat(rgb, k) { let p = LIQ_PATS[rgb]; if (!p) { const o = document.createElement('canvas'); o.width = o.height = 8; const g = o.getContext('2d'); g.strokeStyle = `rgba(${rgb},.85)`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-1, 9); g.lineTo(9, -1); g.moveTo(-1, 5); g.lineTo(5, -1); g.moveTo(3, 9); g.lineTo(9, 3); g.stroke(); p = LIQ_PATS[rgb] = cx.createPattern(o, 'repeat'); }
  if (p.setTransform) p.setTransform(new DOMMatrix().scale(1.2 / k)); return p; }
function quakeUnder(c, k, VB) {
  const Q = quakeModel(S.quakeMag);
  Q.zones.forEach(z => line(c, CITY.fault, z.r * 2, `rgba(${z.rgb},${z.a})`));                                   // Moderate -> Strong -> Severe -> Violent
  VB.forEach(b => { const cl = Q.blockCls[b.id]; if (!cl) return; path(c, b.q); c.closePath(); c.fillStyle = QK_RGBA[cl]; c.fill(); });   // damaged residential blocks
  const L = Q.liq; path(c, riverPts(0)); c.lineWidth = L.w; c.strokeStyle = `rgba(${L.rgb},${L.a})`; c.stroke(); c.strokeStyle = liqPat(L.rgb, k); c.stroke();   // liquefaction corridor
  c.lineWidth = Math.max(.8, 1.6 / k); c.strokeStyle = `rgba(${L.rgb},.85)`; c.setLineDash([6, 4]); [-1, 1].forEach(sg => { path(c, riverPts(0).map(p => [p[0], p[1] + sg * L.w / 2])); c.stroke(); }); c.setLineDash([]);
}
function quakeOver(c, k, vb, ex) {
  const Q = quakeModel(S.quakeMag), M = Q.M, t = Date.now(), kk = Math.max(k, .8), ph = (t % 1600) / 1600, sl = (t % 3200) / 3200, vis = (x, y, m = 40) => x > vb[0] - m && x < vb[2] + m && y > vb[1] - m && y < vb[3] + m;
  // fault, surface rupture, expanding shock rings, epicenter
  line(c, CITY.fault, Math.max(1.4, 2.4 / k), '#5b0a1a', [7, 4]); line(c, Q.rupture, Math.max(2.8, 4.4 / k), '#ff1744');
  const R0 = Math.min(Q.zones.length ? Q.zones[0].r : 120, 700), e = CITY.epi; for (let i = 0; i < 3; i++) { const p = (sl + i / 3) % 1; c.beginPath(); c.arc(e[0], e[1], 8 + p * R0, 0, 6.3); c.lineWidth = Math.max(1.5, 3 / k) * (1 - p * .5); c.strokeStyle = `rgba(255,255,255,${.85 * (1 - p)})`; c.stroke(); c.lineWidth = Math.max(.8, 1.4 / k); c.strokeStyle = `rgba(190,20,50,${.7 * (1 - p)})`; c.stroke(); }
  const sr = 13 / kk; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? sr * .45 : sr, a = -1.5708 + i * .6283; c.lineTo(e[0] + Math.cos(a) * r, e[1] + Math.sin(a) * r); } c.closePath(); c.fillStyle = '#ff1744'; c.fill(); c.lineWidth = 2 / kk; c.strokeStyle = '#fff'; c.stroke();
  c.font = `800 ${12 / kk}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3 / kk; c.strokeStyle = '#fff'; c.fillStyle = '#7a0c1f'; const lb = `Epicenter · M${M.toFixed(1)}`; c.strokeText(lb, e[0], e[1] + 21 / kk); c.fillText(lb, e[0], e[1] + 21 / kk);
  // priority emergency access routes along highways / arterials: green = open, amber = restricted, red = closed
  [['#16c784', 0], ['#ff9f1c', 1], ['#e11d48', 2]].forEach(([col, ci]) => { c.beginPath(); Q.segs.forEach(sg => { if (sg.cls === ci && vis(sg.a[0], sg.a[1], 60)) { c.moveTo(sg.a[0], sg.a[1]); c.lineTo(sg.b[0], sg.b[1]); } });
    c.lineWidth = Math.max(1.5, 2.6 / k); c.strokeStyle = col; c.lineCap = 'butt'; c.setLineDash(ci === 2 ? [2.2, 2.2] : [5, 3]); c.lineDashOffset = ci === 2 ? 0 : -(t / 60) % 8; c.stroke(); c.setLineDash([]); c.lineDashOffset = 0; c.lineCap = 'round'; });
  // bridges: liquefaction approach + status badge
  Q.bridges.forEach(({ b, cls }) => { if (!vis(b.x, b.y, 60)) return; c.beginPath(); c.arc(b.x, b.y, 20 + (M - 5) * 4, 0, 6.3); c.fillStyle = `rgba(${Q.liq.rgb},.2)`; c.fill(); c.lineWidth = Math.max(1, 1.8 / k); c.strokeStyle = `rgba(${Q.liq.rgb},.8)`; c.setLineDash([4, 3]); c.stroke(); c.setLineDash([]);
    const r = 11 / kk; c.beginPath(); c.arc(b.x, b.y, r, 0, 6.3); c.fillStyle = QK_COL[cls]; c.fill(); c.lineWidth = 2 / kk; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = cls === 1 ? '#3a2d00' : '#fff'; c.font = `800 ${r * 1.2}px system-ui`; c.fillText(['✓', '!', '✕', '✕✕'][cls], b.x, b.y + .3 / kk); });
  // vulnerable structures: towers & older dense apartments, heavy industry, water / waste / utility plants
  Q.vuln.forEach(v => { if (!v.cls || !vis(v.x, v.y, 12) || (k < 1.8 && v.t !== 'high' && v.cls < 3)) return; c.beginPath(); c.arc(v.x, v.y, v.r, 0, 6.3); c.fillStyle = QK_RGBA[v.cls]; c.fill(); c.lineWidth = Math.max(.35, 1.4 / Math.min(k, 6)); c.strokeStyle = QK_COL[v.cls]; if (v.t === 'high') c.setLineDash([.9, .5]); c.stroke(); c.setLineDash([]); });
  Q.ind.forEach(({ d, cls }) => { if (!cls || !vis(d.x, d.y, 30)) return; c.save(); c.translate(d.x, d.y); c.rotate(d.ang); c.fillStyle = QK_RGBA[cls]; c.fillRect(-d.w/2, -d.h/2, d.w, d.h * 1.5); c.lineWidth = Math.max(.5, 1.6 / Math.min(k, 6)); c.strokeStyle = QK_COL[cls]; c.strokeRect(-d.w/2, -d.h/2, d.w, d.h * 1.5); c.restore(); });
  Q.plants.forEach(({ f, cls }) => { if (!vis(f.x, f.y, 20)) return; c.beginPath(); c.arc(f.x, f.y, 16 / kk, 0, 6.3); c.lineWidth = 3 / kk; c.strokeStyle = cls ? QK_COL[cls] : '#2bb673'; c.setLineDash([3 / kk, 2 / kk]); c.stroke(); c.setLineDash([]); });
  // emergency response network: triage (red), fire/EMS (orange), police (blue), supply staging (gold), shelters (cyan)
  const RC = { triage:'255,59,87', fire:'255,138,31', police:'58,123,255', staging:'245,180,0', shelter:'24,182,232' };
  Q.nodes.forEach(({ f, role, imp }) => { if (!vis(f.x, f.y, 40)) return; const col = RC[role], r = 15 / kk;
    c.beginPath(); c.arc(f.x, f.y, r * 1.5, 0, 6.3); c.fillStyle = `rgba(${col},.2)`; c.fill(); c.beginPath(); c.arc(f.x, f.y, r * (1 + ph * 1.3), 0, 6.3); c.lineWidth = 2.4 / kk; c.strokeStyle = `rgba(${col},${.9 * (1 - ph)})`; c.stroke();
    if (imp) { c.beginPath(); c.arc(f.x, f.y, r * 1.2, 0, 6.3); c.lineWidth = 2 / kk; c.strokeStyle = '#7a0c1f'; c.setLineDash([3 / kk, 2 / kk]); c.stroke(); c.setLineDash([]); } });
}

// Facilities that claim a whole parcel: parks, sports, schools, hospitals, city hall, utility yards
// ---- Park recreation props (drawn in the local frame of each feature; sizes are in world units)
const PARKF = {
  soccer(c, det) { const w = 12, h = 7.4; c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(-w/2 + .25, -h/2 + .25, w, h); for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#79c474' : '#86cd80'; c.fillRect(-w/2 + i*w/6, -h/2, w/6, h); }
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = .12; c.strokeRect(-w/2, -h/2, w, h); c.beginPath(); c.moveTo(0, -h/2); c.lineTo(0, h/2); c.stroke(); c.beginPath(); c.arc(0, 0, 1.1, 0, 6.3); c.stroke();
    c.strokeRect(-w/2, -1.9, 1.6, 3.8); c.strokeRect(w/2 - 1.6, -1.9, 1.6, 3.8); if (det) { c.fillStyle = '#fff'; c.fillRect(-w/2 - .3, -.7, .3, 1.4); c.fillRect(w/2, -.7, .3, 1.4); } },
  baseball(c, det) { c.fillStyle = '#82c97c'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 9, -2.36, -.79); c.closePath(); c.fill(); c.fillStyle = '#d9bb8d'; c.save(); c.rotate(-1.5708 + .785 * 0); c.rotate(.785); c.fillRect(0, 0, 3.6, 3.6); c.restore();
    c.save(); c.rotate(.785); c.translate(0, 0); c.fillStyle = '#92d08a'; c.fillRect(.5, .5, 2.6, 2.6); c.restore(); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = .1; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(-2.36)*9, Math.sin(-2.36)*9); c.moveTo(0, 0); c.lineTo(Math.cos(-.79)*9, Math.sin(-.79)*9); c.stroke();
    c.fillStyle = '#fff'; [[0, 0], [2.55, -2.55], [0, -5.1], [-2.55, -2.55]].forEach(b => c.fillRect(b[0] - .22, b[1] - .22, .44, .44)); c.fillStyle = '#c9a56f'; c.beginPath(); c.arc(0, -2.55, .38, 0, 6.3); c.fill(); },
  tennis(c, det) { [-1.7, 1.7].forEach(dx => { c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(dx - 1.5 + .2, -3.1 + .2, 3, 6.2); c.fillStyle = '#4a86c5'; c.fillRect(dx - 1.5, -3.1, 3, 6.2); c.fillStyle = '#5fa0dd'; c.fillRect(dx - 1.1, -2.3, 2.2, 4.6); c.strokeStyle = '#fff'; c.lineWidth = .06; c.strokeRect(dx - 1.1, -2.3, 2.2, 4.6); c.beginPath(); c.moveTo(dx - 1.5, 0); c.lineTo(dx + 1.5, 0); c.moveTo(dx, -1.2); c.lineTo(dx, 1.2); c.stroke(); }); c.strokeStyle = 'rgba(60,70,80,.7)'; c.lineWidth = .08; c.strokeRect(-3.5, -3.3, 7, 6.6); },
  basket(c, det) { c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(-2.1, -1.2, 4.6, 2.6); c.fillStyle = '#d98a45'; c.fillRect(-2.3, -1.3, 4.6, 2.6); c.strokeStyle = '#fff'; c.lineWidth = .07; c.strokeRect(-2.2, -1.2, 4.4, 2.4); c.beginPath(); c.moveTo(0, -1.2); c.lineTo(0, 1.2); c.stroke(); c.beginPath(); c.arc(0, 0, .5, 0, 6.3); c.stroke(); c.strokeRect(-2.2, -.5, .9, 1); c.strokeRect(1.3, -.5, .9, 1); },
  play(c, det) { c.fillStyle = '#e6d3a8'; c.beginPath(); c.roundRect ? c.roundRect(-3.2, -2.3, 6.4, 4.6, .9) : c.rect(-3.2, -2.3, 6.4, 4.6); c.fill(); c.strokeStyle = '#c3ad7c'; c.lineWidth = .08; c.stroke();
    c.fillStyle = '#e04f4f'; c.fillRect(-2.6, -1.6, 2, .5); c.fillStyle = '#f2c230'; c.fillRect(-2.6, -1.1, .5, 1.1); c.strokeStyle = '#3b6fb6'; c.lineWidth = .12; c.beginPath(); c.moveTo(.4, -1.7); c.lineTo(2.6, -1.7); c.moveTo(.8, -1.7); c.lineTo(.8, -.6); c.moveTo(2.2, -1.7); c.lineTo(2.2, -.6); c.stroke();
    c.fillStyle = '#f08a2b'; c.beginPath(); c.arc(-1.2, 1.1, .75, 0, 6.3); c.fill(); c.fillStyle = '#7ec5f0'; c.beginPath(); c.arc(-1.2, 1.1, .35, 0, 6.3); c.fill(); c.fillStyle = '#e9d9a8'; c.fillRect(.7, .5, 1.9, 1.2); c.strokeStyle = '#b79b62'; c.lineWidth = .06; c.strokeRect(.7, .5, 1.9, 1.2); },
  pavilion(c, det) { c.fillStyle = '#d8d2c2'; c.fillRect(-2.8, -2, 5.6, 4); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(-2.1, -1.2, 4.2, 2.6); c.fillStyle = '#b4623f'; c.fillRect(-2.2, -1.4, 4.4, 2.8); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(-2.2, -1.4, 4.4, 1.4); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = .07; c.beginPath(); c.moveTo(-2.2, 0); c.lineTo(2.2, 0); c.stroke();
    c.fillStyle = '#5a4637'; [[-2.1, -1.3], [2.1, -1.3], [-2.1, 1.3], [2.1, 1.3]].forEach(p => c.fillRect(p[0] - .12, p[1] - .12, .24, .24)); c.fillStyle = '#8b6a43'; c.fillRect(-2.7, 1.55, 1.5, .4); c.fillRect(1.2, 1.55, 1.5, .4); }
};
const bench = (c, x, y, a) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-.6 + .07, -.2 + .07, 1.2, .4); c.fillStyle = '#8b6a43'; c.fillRect(-.6, -.2, 1.2, .4); c.fillStyle = '#b08a5b'; c.fillRect(-.6, -.2, 1.2, .14); c.restore(); };
function parkArt(c, p, i, k, det, fine) {
  c.fillStyle = '#a7d9a0'; path(c, p.inner); c.closePath(); c.fill();
  if (k >= .9) { line(c, p.trail, 1.15, '#bdb59f'); line(c, p.trail, .8, '#f1ede2'); }                                                      // winding paved path
  if (k >= 1.6) p.feat.forEach(f => { c.save(); c.translate(f.x, f.y); c.rotate(p.rot + (f.n === 'baseball' ? .2 : 0)); c.scale(1.8, 1.8); PARKF[f.n](c, det); c.restore(); });
  c.fillStyle = '#6fb7e8'; path(c, p.pond); c.closePath(); c.fill(); c.lineWidth = .35; c.strokeStyle = '#d9c9a2'; c.stroke(); if (det) { c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(p.pondC[0] - p.pondR*.3, p.pondC[1] - p.pondR*.25, p.pondR*.3, p.pondR*.1, p.rot, 0, 6.3); c.fill(); }
  if (k >= 1.6) { c.save(); c.translate(p.pondC[0], p.pondC[1]); c.rotate(p.rot + .5); const L = p.pondR * 1.95; c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(-L/2 + .2, -.55 + .25, L, 1.1); c.fillStyle = '#9a7a52'; c.fillRect(-L/2, -.55, L, 1.1); if (det) { c.strokeStyle = '#6e5538'; c.lineWidth = .08; c.beginPath(); for (let x = -L/2 + .8; x < L/2; x += .8) { c.moveTo(x, -.55); c.lineTo(x, .55); } c.stroke(); c.lineWidth = .14; c.beginPath(); c.moveTo(-L/2, -.55); c.lineTo(L/2, -.55); c.moveTo(-L/2, .55); c.lineTo(L/2, .55); c.stroke(); } c.restore(); }
  if (det) for (let j = 4; j < p.trail.length - 3; j += 6) { const a = p.trail[j], b = p.trail[j + 1], an = Math.atan2(b[1] - a[1], b[0] - a[0]); bench(c, a[0] - Math.sin(an) * (j % 12 ? 1 : -1), a[1] + Math.cos(an) * (j % 12 ? 1 : -1), an); }
  p.tuft.forEach(t => { const r = t[2]; c.fillStyle = 'rgba(0,0,0,.18)'; if (det) { c.beginPath(); c.arc(t[0] + r*.25, t[1] + r*.25, r, 0, 6.3); c.fill(); } c.fillStyle = ['#4e9650', '#5fa85c', '#3f8a52', '#6ab465'][Math.floor(t[3]*4) % 4]; c.beginPath(); c.arc(t[0], t[1], r, 0, 6.3); c.fill();
    if (det) { c.fillStyle = 'rgba(190,235,140,.5)'; c.beginPath(); c.arc(t[0] - r*.28, t[1] - r*.28, r*.55, 0, 6.3); c.fill(); if (r > 1.5) { c.fillStyle = 'rgba(70,130,70,.9)'; c.beginPath(); c.arc(t[0] + r*.55, t[1] + r*.15, r*.45, 0, 6.3); c.fill(); } } });
}
function facBlock(c, b, det) {
  const f = b.fac, col = CATS[FTBY[f].cat][1], w = b.bw * .92, h = b.bh * .86, id = b.id;
  c.save(); c.translate(b.cx, b.cy); c.rotate(b.ang);
  const tree = (x, y, r) => { c.fillStyle = '#4e9650'; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); if (det) { c.fillStyle = 'rgba(160,220,120,.55)'; c.beginPath(); c.arc(x - r*.25, y - r*.25, r*.6, 0, 6.3); c.fill(); } };
  const field = (x, y, fw, fh, track) => { c.fillStyle = '#7fc77a'; c.fillRect(x - fw/2, y - fh/2, fw, fh); c.strokeStyle = '#fff'; c.lineWidth = .14; c.strokeRect(x - fw/2, y - fh/2, fw, fh); if (det) { c.beginPath(); c.moveTo(x, y - fh/2); c.lineTo(x, y + fh/2); c.stroke(); }
    if (track) { c.strokeStyle = '#d98b6a'; c.lineWidth = .5; c.beginPath(); c.ellipse(x, y, fw*.62, fh*.7, 0, 0, 6.3); c.stroke(); } };
  if (f === 'park' || f === 'sports') {
    c.fillStyle = '#b9e0a0'; c.fillRect(-w/2, -h/2, w, h);
    if (f === 'sports') { field(-w*.2, 0, w*.42, h*.5, true); field(w*.28, 0, w*.2, h*.42, false); c.fillStyle = '#c9c4b8'; c.fillRect(w*.42, -h*.4, w*.07, h*.8); }
    else { const m = blob(0, 0, w*.4, h*.38, id*.7, id % 7 + 1, 32, 1), sg = id % 2 ? 1 : -1; c.fillStyle = '#a7d9a0'; path(c, m); c.closePath(); c.fill();
      const pth = () => { c.beginPath(); c.moveTo(-w*.46, h*.3*sg); c.bezierCurveTo(-w*.1, -h*.42*sg, w*.1, h*.42*sg, w*.46, -h*.3*sg); };
      c.lineCap = 'round'; pth(); c.strokeStyle = '#bdb59f'; c.lineWidth = .95; c.stroke(); pth(); c.strokeStyle = '#f1ede2'; c.lineWidth = .65; c.stroke();
      const v = id % 3, sub = (fn, x, y, a) => { c.save(); c.translate(x, y); c.rotate(a || 0); fn(c, det); c.restore(); };
      if (v === 0) { c.fillStyle = '#6fb7e8'; path(c, blob(-w*.15, h*.1, w*.15, h*.13, .3, id % 5 + 1, 20, .9)); c.closePath(); c.fill(); c.save(); c.translate(-w*.15, h*.1); c.rotate(.5); c.fillStyle = '#9a7a52'; c.fillRect(-w*.17, -.4, w*.34, .8); if (det) { c.strokeStyle = '#6e5538'; c.lineWidth = .07; c.beginPath(); for (let x = -w*.17 + .6; x < w*.17; x += .6) { c.moveTo(x, -.4); c.lineTo(x, .4); } c.stroke(); } c.restore(); sub(PARKF.pavilion, w*.22, -h*.14, 0); }
      else if (v === 1) { field(w*.14, -h*.08, w*.24, h*.28, false); sub(PARKF.play, -w*.2, h*.14, 0); }
      else { sub(PARKF.tennis, w*.16, -h*.06, 0); sub(PARKF.play, -w*.22, h*.12, 0); }
      if (det) { bench(c, -w*.36, -h*.12*sg, .6); bench(c, w*.34, h*.14*sg, -.5); }
      for (let i = 0; i < 9; i++) { const x = (rnd(id, i) - .5) * w * .84, y = (rnd(id, i + 9) - .5) * h * .78; if (Math.hypot(x/(w*.4), y/(h*.38)) < .55 && Math.hypot(x - w*.14, (y + h*.08)*1.2) < w*.2) continue; tree(x, y, .8 + rnd(id, i + 3) * .5); } }
  } else if (f === 'elem' || f === 'sec') {
    const big = f === 'sec'; c.fillStyle = '#e2eed0'; c.fillRect(-w/2, -h/2, w, h);
    c.fillStyle = '#c9c4b8'; c.fillRect(w*.18, -h*.46, w*.3, h*.36);                       // parking
    if (det) { c.strokeStyle = '#fff'; c.lineWidth = .08; c.beginPath(); for (let x = w*.2; x < w*.48; x += .9) { c.moveTo(x, -h*.44); c.lineTo(x, -h*.34); } c.stroke(); }
    field(-w*.18, h*.18, w*.5, h*.42, big); if (!big) { c.fillStyle = '#e8b05a'; c.fillRect(w*.12, h*.12, w*.3, h*.26); }  // playground
    c.fillStyle = 'rgba(0,0,0,.2)'; if (det) c.fillRect(-w*.42 + .5, -h*.42 + .5, w*(big ? .6 : .46), h*.28);
    c.fillStyle = col; c.fillRect(-w*.42, -h*.42, w*(big ? .6 : .46), h*.28); c.fillRect(-w*.42, -h*.42, w*.16, h*.5); c.fillStyle = '#9db8ee'; if (det) c.fillRect(-w*.34, -h*.34, w*(big ? .44 : .3), h*.12);
  } else if (f === 'hospital') {
    c.fillStyle = '#e4ecf6'; c.fillRect(-w/2, -h/2, w, h); c.fillStyle = '#c9c4b8'; c.fillRect(-w*.46, h*.12, w*.92, h*.3);
    c.fillStyle = 'rgba(0,0,0,.2)'; if (det) c.fillRect(-w*.4 + .6, -h*.4 + .6, w*.8, h*.46); c.fillStyle = '#f4f7fb'; c.fillRect(-w*.4, -h*.4, w*.8, h*.46); c.strokeStyle = col; c.lineWidth = .3; c.strokeRect(-w*.4, -h*.4, w*.8, h*.46);
    c.fillStyle = col; c.fillRect(-.35, -h*.34, .7, h*.34); c.fillRect(-h*.17, -h*.22, h*.34, .7);
  } else if (f === 'cityhall') {
    c.fillStyle = '#e6e0f0'; c.fillRect(-w/2, -h/2, w, h); c.fillStyle = '#d8d3c6'; c.fillRect(-w*.4, h*.1, w*.8, h*.3);
    c.fillStyle = 'rgba(0,0,0,.2)'; if (det) c.fillRect(-w*.35 + .6, -h*.38 + .6, w*.7, h*.44); c.fillStyle = '#f0ece2'; c.fillRect(-w*.35, -h*.38, w*.7, h*.44); c.fillStyle = col; c.beginPath(); c.arc(0, -h*.16, h*.2, 0, 6.3); c.fill();
  } else {   // utility yards in the industrial zone
    c.fillStyle = '#d9d1e5'; c.fillRect(-w/2, -h/2, w, h);
    if (f === 'solar') { c.fillStyle = '#2f4f8f'; for (let r = 0; r < 4; r++) for (let q = 0; q < 6; q++) { c.fillRect(-w*.45 + q*w*.155, -h*.42 + r*h*.22, w*.13, h*.16); } }
    else if (f === 'recycle') { c.fillStyle = '#7a8f6a'; c.fillRect(-w*.45, -h*.4, w*.5, h*.5); c.fillStyle = '#b08b5a'; c.beginPath(); c.arc(w*.25, -h*.1, h*.22, 0, 6.3); c.fill(); c.fillStyle = '#6aa9a0'; c.beginPath(); c.arc(w*.3, h*.25, h*.15, 0, 6.3); c.fill(); }
    else { c.fillStyle = '#9a94ab'; c.fillRect(-w*.46, -h*.2, w*.92, h*.5); c.fillStyle = '#fff'; for (let q = 0; q < 8; q++) c.fillRect(-w*.42 + q*w*.11, -h*.1, w*.06, h*.3); }
  }
  c.restore();
}
// Smaller facilities occupy one lot
function facSlot(c, s, det) {
  const col = CATS[FTBY[s.fac].cat][1], w = s.kind === 'site' ? s.w*.7 : s.w*1.45, h = s.kind === 'site' ? s.h*.7 : s.h*1.5;
  c.save(); c.translate(s.x, s.y); c.rotate(s.ang); if (det) { c.fillStyle = LAWN; c.fillRect(-w*.7, -h*.7, w*1.4, h*1.4); c.fillStyle = '#c9c4b8'; c.fillRect(-w*.7, h*.45, w*1.4, h*.25); }
  c.fillStyle = col; c.fillRect(-w/2, -h/2, w, h); c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(-w*.3, -h*.3, w*.6, h*.6); c.restore();
}
// Industrial occupational urgent-care clinics are small, dedicated medical buildings overlaid
// on industrial parcels; they are not full hospitals and do not replace the warehouse use.
function urgentClinicArt(c, f, det) {
  c.save(); c.translate(f.x, f.y);
  c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(-3.1 + .25, -2.15 + .25, 6.2, 4.3);
  c.fillStyle = '#e6f0ee'; c.fillRect(-3.1, -2.15, 6.2, 4.3);
  c.fillStyle = '#438f88'; c.fillRect(-3.1, -2.15, 6.2, .72);
  c.fillStyle = '#fff'; c.fillRect(-.34, -1.35, .68, 1.65); c.fillRect(-.82, -.88, 1.64, .68);
  if (det) {
    c.strokeStyle = '#627d7b'; c.lineWidth = .12; c.strokeRect(-3.1, -2.15, 6.2, 4.3);
    c.fillStyle = '#8db9b4'; c.fillRect(1.25, -.8, 1.2, 1.15); c.fillRect(-2.45, .65, 1.25, .95);
    c.fillStyle = '#fff'; c.fillRect(-.42, 1.05, .84, 1.1);
  }
  c.restore();
}

/* ---------- Main draw. Layers bottom to top:
   a) ground + zoning terrain, street ribbons and parcel fills
   b) river, shoreline, parks / greenway / buffer, tree canopies
   c) roads, cul-de-sacs, bridges, bike + transit corridors
   d) buildings placed inside parcels
   e) service rings, crisis overlay, facility markers, labels ---------- */
function draw(c, W, H, v, r, ex) {
  const k = v.k, L = S.layers, cr = CITY.crisis[S.crisis], pulse = (Date.now() % 1500) / 1500, det = k >= 3.5, fine = k >= 8, mid = k >= 1.1;
  const vb = [-v.x/k - 6, -v.y/k - 6, (W - v.x)/k + 6, (H - v.y)/k + 6], vis = b => !(b[2] < vb[0] || b[0] > vb[2] || b[3] < vb[1] || b[1] > vb[3]);
  c.setTransform(r,0,0,r,0,0); c.fillStyle = '#e3ebe0'; c.fillRect(0, 0, W, H);
  c.setTransform(r*k, 0, 0, r*k, r*v.x, r*v.y); c.lineJoin = 'round'; c.lineCap = 'round';
  c.save(); path(c, CITY.boundary); c.closePath(); c.fillStyle = '#e8e6d9'; c.fill(); c.clip();
  const VB = BLOCKS.filter(b => vis(b.bb));

  // (a) ground, zoning terrain, streets, parcels
  if (L.zoning) [...CITY.districts, CITY.fallback].forEach(d => { if (d.use === 'park' || !d.polys) return; c.fillStyle = d.use === 'ind' ? '#e4dcf0' : d.use === 'cbd' ? '#f9e7a6' : d.use === 'civic' ? '#dce9f7' : PAST[d.tier]; d.polys.forEach(p => { path(c, p); c.fill(); }); });
  c.lineJoin = 'miter'; c.miterLimit = 4;
  VB.forEach(b => { path(c, b.q); c.closePath(); c.lineWidth = Math.max(b.st + .7, 2.6/k); c.strokeStyle = '#a3a6a0'; c.stroke(); });                      // street casing
  VB.forEach(b => { path(c, b.q); c.closePath(); c.lineWidth = Math.max(b.st - .05, 1.7/k); c.strokeStyle = '#626d73'; c.stroke(); });                       // street surface
  c.lineJoin = 'round';
  VB.forEach(b => { path(c, b.q); c.closePath(); const lawn = det && (b.kind === 'lot' || b.kind === 'row' || (b.kind === 'site' && !b.slots.some(q => q.b)));
    c.fillStyle = b.kind === 'pocket' ? '#a9c5a0' : b.fac ? FAC_BLOCK_FILL[b.fac] || '#e8ecf2' : lawn ? LAWN : !L.zoning ? '#ece8dc' : b.kind === 'ind' ? '#dcd4e8' : b.kind === 'cbd' ? '#f2e0a3' : b.kind === 'civic' ? '#cddff2' : b.kind === 'muni' ? '#efe6d2' : b.kind === 'shop' ? '#f3e6c4' : PAST[b.d.tier]; c.fill(); });

  VB.forEach(b => { if (b.kind !== 'pocket' || b.fac) return; b.pt.forEach(t => { c.fillStyle = '#4e9650'; c.beginPath(); c.arc(t[0], t[1], t[2], 0, 6.3); c.fill(); if (det) { c.fillStyle = 'rgba(160,220,120,.55)'; c.beginPath(); c.arc(t[0] - t[2]*.25, t[1] - t[2]*.25, t[2]*.6, 0, 6.3); c.fill(); } }); });
  // (b) parks, greenway, buffer, trees, river
  if (L.parks) { c.fillStyle = '#a9c5a0'; c.fill(PARK_PATH);
    if (k > .9) TREES.forEach(t => { if (t[0] < vb[0] || t[0] > vb[2] || t[1] < vb[1] || t[1] > vb[3]) return; if(det) yardTree(c,t[0],t[1],t[2],t[0]+t[1]); else { c.fillStyle='#527c5b'; c.beginPath();c.arc(t[0],t[1],t[2],0,6.3);c.fill(); } });
    CITY.parks.forEach((p, i) => parkArt(c, p, i, k, det, fine));
    [-1, 1].forEach(sgn => line(c, riverPts(sgn * 17), .6, '#e4d3a8')); }
  line(c, riverPts(0), 22, '#d9c9a2'); line(c, riverPts(0), 18, '#286c83'); line(c, riverPts(0), 12, '#438fa3'); line(c, riverPts(2), 2.2, 'rgba(255,255,255,.35)');
  c.fillStyle = '#8a6d4a'; CITY.piers.forEach(x => c.fillRect(x - 1, riverY(x) - 14, 2, 7));

  // (c) roads, courts, bridges, bike lanes, transit
  VB.forEach(b => { if (!b.court) return; line(c, b.court, 2.9, '#a3a6a0'); line(c, b.court, 2.1, '#626d73'); c.beginPath(); c.arc(b.court[1][0], b.court[1][1], 2.4, 0, 6.3); c.fillStyle = '#a3a6a0'; c.fill(); c.beginPath(); c.arc(b.court[1][0], b.court[1][1], 1.95, 0, 6.3); c.fillStyle = '#626d73'; c.fill(); });
  const rd = (r, cas, fill, w1, w2) => { line(c, r.pts, Math.max(w1, 1.8/k), cas); line(c, r.pts, Math.max(w2, 1.1/k), fill); };
  ROADS.forEach(r => { if (r.cls === 'wf') rd(r, '#e5e2d7', '#414e58', 3.4, 2.4); else if (r.cls === 'col') rd(r, '#e5e2d7', '#414e58', 3.4, 2.6); else if (r.cls === 'art') rd(r, '#e5e2d7', '#414e58', 4.6, 3.6); });
  ROADS.forEach(r => { if (r.cls === 'hwy') { rd(r, '#d9b77d', '#293944', 6.8, 5.4); if (k > 2) line(c, r.pts, .22, '#fff', [2, 2]); } });
  if(k>1.3) ROADS.filter(r=>r.cls==='art'||r.cls==='col').forEach(r=>line(c,r.pts,.13,'#e5d7a5',[1.5,2.2]));
  BRIDGES.forEach(b => { c.save(); c.translate(b.x, b.y); c.rotate(b.ang); const hw = b.cls === 'hwy' ? 3.4 : b.cls === 'art' ? 2.6 : 1.9, len = 30; c.fillStyle = '#6f6a60'; c.fillRect(-len, -hw - .5, len*2, hw*2 + 1); c.fillStyle = b.cls === 'hwy' ? '#293944' : '#414e58'; c.fillRect(-len, -hw, len*2, hw*2);
    if (k > 2) { c.strokeStyle = '#6f6a60'; c.lineWidth = .3; c.beginPath(); c.moveTo(-len, 0); c.lineTo(len, 0); c.stroke(); c.fillStyle = '#5a554c'; for (let i = -3; i <= 3; i++) c.fillRect(i*8 - .6, -hw - 1, 1.2, 1.2), c.fillRect(i*8 - .6, hw, 1.2, 1.2); } c.restore(); });
  if (L.bike) BIKES.forEach(p => line(c, p, Math.max(.8, 1.4/k), '#1fa58a', [3, 2]));
  if (L.transit) { CITY.transit.forEach((t, i) => { if (!L['tl' + i]) return; const p = ROADBY[t.road].pts; line(c, p, Math.max(1.9, 2/k), 'rgba(255,255,255,.95)'); line(c, p, Math.max(1.25, 1.3/k), t.color); });
    STOPS.forEach(s => { if (!L['tl' + s.line]) return; const rad = Math.max(2, 3.6/k); c.beginPath(); c.arc(s.x, s.y, rad, 0, 6.3); c.fillStyle = '#fff'; c.fill(); c.lineWidth = rad*.4; c.strokeStyle = CITY.transit[s.line].color; c.stroke(); }); }

  if (cr && cr.quake) quakeUnder(c, k, VB);
  // (d) buildings inside parcels
  if (mid) VB.forEach(b => {
    if (b.fac) { if (L.parks || !['park','sports'].includes(b.fac)) facBlock(c, b, det); return; }
    if (b.kind === 'ind' || b.kind === 'civic' || b.kind === 'cbd' || b.kind === 'shop' || b.kind === 'muni') b.deco.forEach(d => { if (d.slot && d.slot.b) return; deco(c, d, det); });
    if (!L.housing) return;
    b.slots.forEach(s => { if (s.fac) return facSlot(c, s, det); const bl = s.b;
      if (!bl) return;
      if (bl.type === 'sf1' || bl.type === 'sf2') house(c, s, bl, det, fine); else multi(c, s, bl, det, fine); }); });

  if (L.health) FAC.filter(f => f.type === 'urgent').forEach(f => urgentClinicArt(c, f, det));
  if (L.metro) {
    CITY.metro.lines.forEach(ln => {
      const mp = ln.pts;
      line(c, mp, Math.max(7, 9/k), 'rgba(70,50,140,.10)');
      line(c, mp, Math.max(3.2, 4/k), 'rgba(90,70,170,.16)');
      line(c, mp, Math.max(1, 1.4/k), 'rgba(110,90,200,.65)', [5, 3]);
    });
    METRO_STOPS.forEach(m => { const r = Math.max(3, 5/k); c.beginPath(); c.arc(m.x, m.y, r * 1.8, 0, 6.3); c.fillStyle = 'rgba(90,70,170,.12)'; c.fill(); c.beginPath(); c.arc(m.x, m.y, r, 0, 6.3); c.fillStyle = 'rgba(255,255,255,.55)'; c.fill(); c.lineWidth = r*.28; c.strokeStyle = 'rgba(100,80,190,.75)'; c.setLineDash([r*.5, r*.35]); c.stroke(); c.setLineDash([]); });
  }
  // (e) rings, crisis, markers, labels
  if (L.rings) FAC.forEach(f => { const rad = CITY.rings[f.type]; if (!rad) return; const col = CATS[FTBY[f.type].cat][1];
    c.beginPath(); c.arc(f.x, f.y, rad, 0, 6.3); c.fillStyle = col + '12'; c.fill(); c.lineWidth = 1.2/k; c.strokeStyle = col + '88'; c.setLineDash([5/k, 4/k]); c.stroke(); c.setLineDash([]); });
  if (cr && cr.quake) quakeOver(c, k, vb, ex);
  if (cr && S.crisis !== 'none') {
    if (cr.flood) line(c, riverPts(0), 120, `rgba(${cr.color},.32)`);
    VB.forEach(b => { if ((cr.zones || []).includes(b.d.id)) { path(c, b.q); c.closePath(); c.fillStyle = `rgba(${cr.color},.34)`; c.fill(); } });
    FAC.filter(f => (cr.hubs || []).includes(f.type) && !(cr.flood && Math.abs(f.y - riverY(f.x)) < 62)).forEach(f => { c.beginPath(); c.arc(f.x, f.y, (14 + pulse*16) / Math.max(k, .8), 0, 6.3); c.lineWidth = 2.5/k; c.strokeStyle = `rgba(${cr.color},${1 - pulse})`; c.stroke(); }); }
  FAC.forEach(f => { const t = FTBY[f.type]; if (!L[t.cat] || f.x < vb[0] || f.x > vb[2] || f.y < vb[1] || f.y > vb[3]) return;
    const rad = 9 / Math.max(k, .7); c.beginPath(); c.arc(f.x, f.y, rad, 0, 6.3); c.fillStyle = CATS[t.cat][1]; c.fill(); c.lineWidth = 1.6/Math.max(k, .7); c.strokeStyle = '#fff'; c.stroke();
    c.fillStyle = '#fff'; c.font = `700 ${rad*(t.sym.length > 1 ? .85 : 1.1)}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t.sym, f.x, f.y + .4/Math.max(k, .7));
    if (k >= 3 && !ex) { const fz = 11 / k; c.font = `700 ${fz}px system-ui`; c.lineWidth = fz / 3.2; c.strokeStyle = 'rgba(255,255,255,.95)'; c.strokeText(f.name, f.x, f.y + rad + fz*.9); c.fillStyle = '#243447'; c.fillText(f.name, f.x, f.y + rad + fz*.9); } });
  if (sel && !ex && sel.c) { const d = sel.c; c.save(); c.translate(d.x, d.y); c.rotate(d.ang); c.lineWidth = 2.4/Math.min(k, 8); c.strokeStyle = '#111'; c.strokeRect(-d.w*.6, -d.h*.62, d.w*1.2, d.h*1.24 + (d.t === 'ware' ? d.h*.5 : 0)); c.restore(); }
  else if (sel && !ex) { const p = sel.f ? [sel.f.x, sel.f.y] : [sel.b.slot.x, sel.b.slot.y]; c.beginPath(); c.arc(p[0], p[1], (sel.f ? 14 : 8) / Math.min(k, 6), 0, 6.3); c.lineWidth = 2.6/Math.min(k, 6); c.strokeStyle = '#111'; c.stroke(); }
  const fs = 13/k; c.font = `700 ${fs}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
  if (k < 3.2) [...CITY.districts, CITY.fallback].filter(d => d.label).forEach(d => { c.lineWidth = fs/3; c.strokeStyle = 'rgba(255,255,255,.9)'; c.strokeText(d.name, d.label[0], d.label[1]); c.fillStyle = '#26384d'; c.fillText(d.name, d.label[0], d.label[1]); });
  c.restore();
  path(c, CITY.boundary); c.closePath(); c.lineWidth = 3/k; c.strokeStyle = '#2b3a55'; c.setLineDash([10/k, 5/k]); c.stroke(); c.setLineDash([]);
}

function scaleBar() {
  const U = CITY.upm, mi = [.1, .25, .5, 1, 2, 4].find(m => m * U * V.k >= 70) || 4, px = mi * U * V.k;
  $('#status').innerHTML = `<span class="sb" style="width:${px}px"></span> ${mi} mi <i></i> x ${(mouse[0]/U).toFixed(2)}, y ${(mouse[1]/U).toFixed(2)} mi <i></i> 52 sq mi <i></i> ${V.k.toFixed(1)}×`;
}

function frame(t) {
  if (anim) { const p = Math.min(1, (t - anim.t0) / 800), e = 1 - Math.pow(1 - p, 3); ['k','x','y'].forEach(q => V[q] = anim.from[q] + (anim.to[q] - anim.from[q]) * e); dirty = true; if (p >= 1) anim = null; }
  if (dirty || S.crisis !== 'none') { draw(cx, cv.width / DPR, cv.height / DPR, V, DPR); dirty = false; scaleBar(); }
  requestAnimationFrame(frame);
}

/* ---------- Input ---------- */
let drag = null, mapMulti = false, mapTap = null;
const mapPointers = new Map();
const mapPoint = e => { const r=cv.getBoundingClientRect(); return [e.clientX-r.left,e.clientY-r.top]; };
const mapPair = () => { const [a,b]=mapPointers.values(); return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,d:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))}; };
cv.addEventListener('pointerdown', e => {
  if(e.pointerType==='mouse' && e.button!==0)return;
  cv.setPointerCapture(e.pointerId); anim=null; const p=mapPoint(e); mapPointers.set(e.pointerId,p);
  if(mapPointers.size===1){mapMulti=false;drag={start:p,last:p,moved:0};}else{mapMulti=true;mapTap=null;drag=null;}
});
cv.addEventListener('pointermove', e => {
  const p=mapPoint(e); mouse=toWorld(...p);
  if(!mapPointers.has(e.pointerId)){scaleBar();return;}
  const before=mapPointers.size>=2?mapPair():null; mapPointers.set(e.pointerId,p);
  if(before){const after=mapPair();zoomAt(before.x,before.y,after.d/before.d);V.x+=after.x-before.x;V.y+=after.y-before.y;dirty=true;}
  else if(drag){drag.moved=Math.max(drag.moved,Math.hypot(p[0]-drag.start[0],p[1]-drag.start[1]));V.x+=p[0]-drag.last[0];V.y+=p[1]-drag.last[1];drag.last=p;dirty=true;}
});
function endMapPointer(e,cancel=false){
  if(!mapPointers.has(e.pointerId))return;
  const p=mapPoint(e), tap=!cancel&&!mapMulti&&drag&&drag.moved<6&&Math.hypot(p[0]-drag.start[0],p[1]-drag.start[1])<6;
  mapPointers.delete(e.pointerId);
  if(tap){const now=performance.now();if(e.pointerType!=='mouse'&&mapTap&&now-mapTap.t<320&&Math.hypot(p[0]-mapTap.p[0],p[1]-mapTap.p[1])<30){zoomAt(...p,1.7);mapTap=null;}else{pick(toWorld(...p));mapTap=e.pointerType==='mouse'?null:{t:now,p};}}
  if(mapPointers.size===1){const q=mapPointers.values().next().value;drag={start:q,last:q,moved:0};}else drag=null;
  if(cancel)mapTap=null;
}
cv.addEventListener('pointerup',e=>endMapPointer(e));
cv.addEventListener('pointercancel',e=>endMapPointer(e,true));
cv.addEventListener('lostpointercapture',e=>endMapPointer(e,true));
cv.addEventListener('wheel', e => { e.preventDefault(); const rc = cv.getBoundingClientRect(); zoomAt(e.clientX - rc.left, e.clientY - rc.top, Math.exp(-e.deltaY * .0016)); }, { passive:false });

function pick([x, y]) {
  const tol = 12 / V.k;
  const f = FAC.filter(f => S.layers[FTBY[f.type].cat]).map(f => [f, Math.hypot(f.x - x, f.y - y)]).filter(a => a[1] < tol).sort((a, b) => a[1] - b[1])[0];
  sel = null;
  let cm = null; if (!f) BLOCKS.forEach(bl => { if (bl.fac || !bl.deco.length || x < bl.bb[0] - 2 || x > bl.bb[2] + 2 || y < bl.bb[1] - 2 || y > bl.bb[3] + 2) return;
    bl.deco.forEach(d => { if (!d.info || (d.slot && (d.slot.b || d.slot.off))) return; const dx = x - d.x, dy = y - d.y, ca = Math.cos(-d.ang), sa = Math.sin(-d.ang), lx = dx*ca - dy*sa, ly = dx*sa + dy*ca, m = Math.max(.6, 6 / V.k);
      if (Math.abs(lx) <= d.w/2 + m && ly >= -d.h/2 - m && ly <= d.h/2 + m + (d.t === 'ware' ? d.h*.5 : 0)) cm = d; }); });
  if (f) sel = { f:f[0] };
  else if (cm) sel = { c:cm };
  else if (S.layers.housing) { let best = 1e9; BLOCKS.forEach(bl => { if (x < bl.bb[0] - 2 || x > bl.bb[2] + 2 || y < bl.bb[1] - 2 || y > bl.bb[3] + 2) return;
      bl.slots.forEach(s => { if (!s.b) return; const d = Math.hypot(s.x - x, s.y - y) - Math.max(s.w, s.h) / 2; if (d < Math.max(1, 9 / V.k) && d < best) { best = d; sel = { b:s.b }; } }); }); }
  showInspector(sel); dirty = true;
}

/* ---------- PNG export (4x, with title) ---------- */
function exportPNG() {
  const s = 4, m = 60, W = CITY.w*s + m*2, H = CITY.h*s + m*2 + 120, oc = document.createElement('canvas'); oc.width = W; oc.height = H;
  const c = oc.getContext('2d'); draw(c, W, H, { k:s, x:m, y:m + 80 }, 1, true);
  c.setTransform(1,0,0,1,0,0); c.fillStyle = '#16233a'; c.font = '700 56px system-ui'; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('City Plan – 52 sq mi', m, 24);
  c.font = '28px system-ui'; const t = totals(); c.fillText(`Population ${fmt(t.pop)}  ·  Households ${fmt(t.hh)}  ·  Budget ${money(S.budget)}  ·  Allocated ${money(t.alloc)}`, m, H - 90);
  oc.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'city-plan.png'; a.click(); });
}
window.addEventListener('resize', resize);
