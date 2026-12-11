/* =====================================================================
   ui.js – side panel, HUD, inspector, Housing & Budget tab, Summary tab,
   Save/Load. Everything calls refresh() after state changes.
   ===================================================================== */
const LAYERS = [['zoning','Zoning & income tiers'],['housing','Housing & buildings'],['health','Health & safety'],['edu','Education & community'],
  ['gov','Government'],['env','Environment & utilities'],['transit','Transit routes (surface)'],['bike','Bike network'],['parks','Parks & buffers'],['rings','Service-radius rings']];
const bar = (pct, col) => `<span class="bar"><i style="width:${Math.min(100, pct)}%;background:${col || '#55765b'}"></i></span>`;

/* ---------- Map side panel ---------- */
function buildPanel() {
  $('#panel').innerHTML = `
    <h3>Jump to</h3><select id="jump">${CITY.jumps.map((j, i) => `<option value="${i}">${j[0]}</option>`).join('')}</select>
    <h3>Layers</h3>${LAYERS.map(l => `<label class="chk"><input type="checkbox" data-l="${l[0]}" ${S.layers[l[0]] ? 'checked' : ''}>${l[1]}</label>` + (l[0] === 'transit' ? `<div class="sublines">${CITY.transit.map((t, i) => `<label class="chk sub"><input type="checkbox" data-l="tl${i}" ${S.layers['tl' + i] ? 'checked' : ''}><i style="background:${t.color}"></i>${t.name}</label>`).join('')}</div><label class="chk"><input type="checkbox" data-l="metro" ${S.layers.metro ? 'checked' : ''}>Underground light rail</label>` : '')).join('')}
    <h3>Crisis simulation</h3><select id="crisis">${Object.entries(CITY.crisis).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select>
    <div id="quakeCtl" ${S.crisis === 'quake' ? '' : 'hidden'}>
      <div class="qk-top"><b id="qkLabel"></b><small id="qkName"></small></div>
      <input type="range" id="qkMag" min="5" max="9" step="0.5">
      <div class="qk-ticks"><span>5.0</span><span>6.0</span><span>7.0</span><span>8.0</span><span>9.0</span></div>
      <div class="qk-presets">${[5, 6, 7, 8, 9].map(m => `<button data-m="${m}">M${m}.0</button>`).join('')}</div>
    </div>
    <h3>Legend</h3><div class="legend">${Object.values(TIER_LABEL).map((n, i) => `<span><i style="background:${TIER[['low','mid','high'][i]][0]}"></i>${n}</span>`).join('')}
    ${Object.values(CATS).map(c => `<span><i class="dot" style="background:${c[1]}"></i>${c[0]}</span>`).join('')}</div>`;
  $('#jump').onchange = e => { const j = CITY.jumps[e.target.value]; flyTo(j[1], j[2], j[3]); };
  $('#crisis').value = S.crisis;
  $('#crisis').onchange = e => { S.crisis = e.target.value; const b = $('#banner'), cr = CITY.crisis[S.crisis]; b.hidden = !cr.msg; b.textContent = cr.msg || ''; syncQuakeCtl(); dirty = true; };
  $('#qkMag').oninput = e => setQuakeMag(+e.target.value);
  $$('#quakeCtl [data-m]').forEach(bt => bt.onclick = () => setQuakeMag(+bt.dataset.m));
  syncQuakeCtl();
  $$('#panel [data-l]').forEach(i => i.onchange = () => { S.layers[i.dataset.l] = i.checked ? 1 : 0; dirty = true; });
}

/* ---------- HUD (top right) ---------- */
function updateHUD() {
  const t = totals(), over = t.rem < 0, pct = Math.min(100, t.alloc / Math.max(1, S.budget) * 100);
  const ring = (p, col) => `<svg viewBox="0 0 36 36" class="ring"><circle cx="18" cy="18" r="15.5" fill="none" stroke="#e2eae0" stroke-width="4"/><circle cx="18" cy="18" r="15.5" fill="none" stroke="${col}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${Math.min(100, p) * .974} 100" transform="rotate(-90 18 18)"/></svg>`;
  $('#hud').innerHTML = `
    <div class="hud-top"><div class="hud-ring">${ring(pct, over ? '#d64545' : '#36734c')}<b>${Math.round(pct)}%</b></div>
      <div class="hud-budget"><label for="hudBudget">Capital budget</label><div class="money"><span>$</span><input id="hudBudget" type="number" value="${S.budget}" min="0" step="100"><span>M</span></div></div></div>
    <div class="hud-stats"><div><small>Allocated</small><b>${money(t.alloc)}</b></div><div><small>Remaining</small><b class="${over ? 'bad' : 'ok'}">${money(t.rem)}</b></div>
      <div class="badge ${over ? 'bad' : 'ok'}">${over ? 'Over budget' : 'On budget'}</div></div>
    <div class="hud-kpis"><div><small>Population</small><b>${fmt(t.pop)}</b></div><div><small>Households</small><b>${fmt(t.hh)}</b></div><div><small>Land area</small><b>52 sq mi</b></div></div>
    <div class="hud-cov"><small>Service coverage</small>${COVERAGE.map(c => `<div class="cov"><span>${c[0]}</span>${bar(c[1] * 100, '#55765b')}<b>${Math.round(c[1] * 100)}%</b></div>`).join('')}</div>`;
  $('#hudBudget').onchange = e => { S.budget = Math.max(0, +e.target.value || 0); refresh(); };
}

/* ---------- Inspector card ---------- */
function showInspector(sel0) {
  const el = $('#inspector'); el.hidden = !sel0; if (!sel0) return;
  if (sel0.f) { const f = sel0.f, t = FTBY[f.type], cat = CATS[t.cat], T = totals(), st = S.f[f.type];
    el.innerHTML = `<button class="x" onclick="sel=null;showInspector(null);dirty=true">×</button><h4>${f.name}</h4><span class="tag" style="background:${cat[1]}">${cat[0]}</span>
      <dl><dt>Facility type</dt><dd>${t.label}</dd><dt>Population served</dt><dd>≈ ${fmt(servedPop(f.type))}</dd><dt>Unit budget</dt><dd>${money(st.cost)}</dd>
      <dt>Citywide (${st.n})</dt><dd>${money(st.n * st.cost)}</dd><dt>${cat[0]} sector</dt><dd>${money(T.byCat[t.cat] || 0)}</dd></dl>`;
  } else if (sel0.c) { const d = sel0.c, i = d.info, ind = i.kind === 'ind', col = (i.kind === 'civic') ? '#3a86ff' : i.kind === 'ind' ? '#7b6f9c' : '#c9a041';
    el.innerHTML = `<button class="x" onclick="sel=null;showInspector(null);dirty=true">×</button><h4>${i.name}</h4><span class="tag" style="background:${col}">${i.type}</span>
      <dl><dt>District</dt><dd>${i.zone}</dd><dt>Daily workers</dt><dd>≈ ${fmt(i.workers)}</dd><dt>${ind ? 'Daily truck / visitor trips' : 'Daily visitors'}</dt><dd>≈ ${fmt(i.visitors)}</dd>
      <dt>Footprint</dt><dd>${fmt(i.footprint)} sq ft <small>(≈ ${fmt(i.dims[0])} × ${fmt(i.dims[1])} ft)</small></dd><dt>Stories</dt><dd>${i.floors}</dd></dl>
      <p class="muted">${i.desc}</p><p class="muted">Estimates only. Commercial, medical-office and industrial buildings carry no individual budget; budgets belong to public facilities and sectors.</p>`;
  } else { const b = sel0.b, sf = b.type === 'sf1' || b.type === 'sf2', t = HT[b.type];
    el.innerHTML = `<button class="x" onclick="sel=null;showInspector(null);dirty=true">×</button><h4>${BTYPE[b.type]}</h4><span class="tag" style="background:${TIER[b.tier][1]}">${TIER_LABEL[b.tier]}</span>
      <dl><dt>Housing units</dt><dd>${fmt(b.units)}</dd><dt>Residents</dt><dd>${fmt(b.pop)}</dd><dt>District</dt><dd>${b.zone.name}</dd></dl>
      ${sf && b.units > 1 ? `<p class="muted">The map has fewer lots than homes requested, so this icon stands for ${b.units} homes.</p>` : ''}<p class="muted">Individual homes carry no budget; only public facilities and sectors do.</p>`; }
  const tag = el.querySelector('.tag');
  el.style.setProperty('--inspect-accent', tag ? tag.style.backgroundColor : '#55765b');
  el.classList.remove('inspect-enter'); void el.offsetWidth; el.classList.add('inspect-enter');
}

/* ---------- Housing & Budget tab (built once; outputs refreshed live) ---------- */
function buildPlan() {
  const groups = Object.keys(CATS).map(cat => `<tr class="grp"><td colspan="3">${CATS[cat][0]}</td><td class="num" id="cat_${cat}"></td></tr>` +
    FT.filter(f => f.cat === cat).map(f => `<tr><td>${f.label}</td>
      <td><input class="n" type="number" min="0" ${f.id === 'urgent' ? 'max="3"' : f.id === 'hospital' ? 'max="5"' : ''} data-fc="${f.id}" value="${S.f[f.id].n}"></td>
      <td><input class="n" type="number" min="0" step="1" data-fk="${f.id}" value="${S.f[f.id].cost}"></td>
      <td class="num" id="sub_${f.id}"></td></tr>`).join('')).join('');
  $('#planTab').innerHTML = `<div class="cols">
    <div class="card"><h2>Housing mix</h2>
      <div class="presets">${Object.keys(PRESETS).map(p => `<button data-preset="${p}">${p}</button>`).join('')}</div>
      ${HTYPES.map(t => `<div class="hrow"><label>${t.label}<small>${t.size} people / unit</small></label>
        <input type="range" min="0" max="${t.max}" step="100" data-h="${t.id}" value="${S.h[t.id]}">
        <input class="n" type="number" min="0" data-h="${t.id}" value="${S.h[t.id]}"></div>`).join('')}
      <div class="totals" id="hTotals"></div>
      <h3>Household income tiers (%)</h3>
      <div class="tiers">${['low','mid','high'].map(k => `<label>${TIER_LABEL[k]}<input class="n" type="number" min="0" max="100" data-tier="${k}" value="${S.tiers[k]}"></label>`).join('')}</div>
      <div id="tierOut" class="muted"></div>
      <p class="muted">Changes here rebuild the buildings and facility markers on the map. If you request more homes than the map has lots, each house icon stands for a few homes.</p>
    </div>
    <div class="card"><h2>Budget &amp; facilities</h2>
      <div class="budgetline"><label>Total capital budget ($M) <input class="n wide" type="number" id="planBudget" value="${S.budget}" min="0" step="100"></label>
        <button id="resetCosts">Reset costs</button></div>
      <div class="totals" id="bTotals"></div>
      <p class="muted placenote">${placeNote()}</p>
      <table class="tbl"><thead><tr><th>Facility</th><th>Count</th><th>Unit cost ($M)</th><th class="num">Subtotal</th></tr></thead><tbody>${groups}
      <tr class="grp"><td colspan="3">Affordable housing subsidy (${AFF_SUBSIDY * 1000}K / unit)</td><td class="num" id="affSub"></td></tr></tbody></table>
    </div></div>`;
}
function updatePlan() {
  const t = totals(), over = t.rem < 0;
  $('#hTotals').innerHTML = `<b>${fmt(t.hh)}</b> households · <b>${fmt(t.pop)}</b> residents · ${(t.pop / Math.max(1,t.hh)).toFixed(2)} per household`;
  const sp = ['low','mid','high'].reduce((a, k) => a + S.tiers[k], 0);
  $('#tierOut').textContent = `Tier total ${sp}%` + (sp === 100 ? ' ✓' : ' — should equal 100%') + ' · ' + ['low','mid','high'].map(k => `${fmt(t.hh * S.tiers[k] / 100)} ${TIER_LABEL[k].toLowerCase()}`).join(' / ');
  $('#bTotals').innerHTML = `Allocated <b>${money(t.alloc)}</b> · Remaining <b class="${over ? 'bad' : 'ok'}">${money(t.rem)}</b> <span class="badge ${over ? 'bad' : 'ok'}">${over ? 'Over budget' : 'On budget'}</span>`;
  FT.forEach(f => $('#sub_' + f.id).textContent = money(S.f[f.id].n * S.f[f.id].cost));
  Object.keys(CATS).forEach(c => $('#cat_' + c).textContent = money(t.byCat[c] || 0));
  $('#affSub').textContent = money(t.housing);
}
// One delegated listener handles every input on the tab
$('#planTab').addEventListener('input', e => {
  const d = e.target.dataset, v = Math.max(0, +e.target.value || 0);
  if (d.h) { S.h[d.h] = v; $$(`#planTab [data-h="${d.h}"]`).forEach(i => { if (i !== e.target) i.value = v; }); }
  else if (d.fc) { S.f[d.fc].n = d.fc === 'urgent' ? Math.min(3, v) : d.fc === 'hospital' ? Math.min(5, v) : v; e.target.value = S.f[d.fc].n; }
  else if (d.fk) S.f[d.fk].cost = v; else if (d.tier) S.tiers[d.tier] = v;
  else if (e.target.id === 'planBudget') S.budget = v;
  if (d.h || d.fc || d.tier) scheduleRegen();
  refresh();
});
$('#planTab').addEventListener('click', e => {
  const p = e.target.dataset.preset;
  if (p) { HTYPES.forEach((t, i) => S.h[t.id] = PRESETS[p][i]); buildPlan(); scheduleRegen(); refresh(); }
  if (e.target.id === 'resetCosts') { FT.forEach(f => S.f[f.id].cost = f.cost); buildPlan(); refresh(); }
});

/* ---------- Summary tab ---------- */
const table = (title, rows, pop) => `<div class="card"><h2>${title}</h2><table class="tbl">${rows.map(r =>
  `<tr><td>${r[0]}</td><td>${bar(r[1] * (r[3] ? 1 : 1), r[2])}</td><td class="num">${pop ? fmt(pop * r[1] / 100) : r[1] + '%'}${pop ? ` <small>(${r[1]}%)</small>` : ''}</td></tr>`).join('')}</table></div>`;
function updateSummary() {
  const t = totals(), D = CITY.demo, pop = t.pop, rows = a => a.map(r => [r[0], r[1]]);
  $('#sumTab').innerHTML = `<div class="grid">
    <div class="card"><h2>Land use (52 sq mi)</h2><table class="tbl">${CITY.landUse.map(l => `<tr><td>${l[0]}</td><td>${bar(l[1] / 52 * 100 * 2.2, l[2])}</td><td class="num">${l[1]} sq mi <small>(${(l[1] / 52 * 100).toFixed(1)}%)</small></td></tr>`).join('')}</table></div>
    <div class="card"><h2>Housing</h2><table class="tbl">${HTYPES.map(h => `<tr><td>${h.label}</td><td>${bar(S.h[h.id] / Math.max(1,t.hh) * 100 * 2.5)}</td><td class="num">${fmt(S.h[h.id])}</td></tr>`).join('')}
      <tr class="grp"><td>Total households</td><td></td><td class="num">${fmt(t.hh)}</td></tr><tr class="grp"><td>Total residents</td><td></td><td class="num">${fmt(pop)}</td></tr></table></div>
    ${table('Age', rows(D.age), pop)}${table('Race & ethnicity', rows(D.race), pop)}${table('Home language', rows(D.lang), pop)}
    ${table('Education (adults 25+)', rows(D.edu))}${table('Household types', rows(D.hh), t.hh)}
    <div class="card"><h2>Income &amp; poverty</h2><table class="tbl"><tr><td>Median household income</td><td class="num">$${fmt(D.medianIncome)}</td></tr>
      <tr><td>Poverty rate</td><td class="num">${D.poverty}% (≈ ${fmt(pop * D.poverty / 100)} residents)</td></tr></table></div>
    <div class="card"><h2>Budget by sector</h2><table class="tbl">${Object.keys(CATS).map(c => `<tr><td>${CATS[c][0]}</td><td>${bar((t.byCat[c] || 0) / Math.max(1,S.budget) * 100 * 1.5, CATS[c][1])}</td><td class="num">${money(t.byCat[c] || 0)}</td></tr>`).join('')}
      <tr><td>Affordable housing subsidy</td><td></td><td class="num">${money(t.housing)}</td></tr>
      <tr class="grp"><td>Allocated / Remaining</td><td></td><td class="num">${money(t.alloc)} / ${money(t.rem)}</td></tr></table></div></div>`;
}

/* ---------- Refresh, tabs, save/load ---------- */
let regenTimer = null;
function scheduleRegen() {   // debounce, show "Updating city map…" while buildings/markers are regenerated
  $('#busy').hidden = false; clearTimeout(regenTimer);
  regenTimer = setTimeout(() => { setTimeout(() => { regen(); sel = null; showInspector(null); updateHUD(); $('#busy').hidden = true; dirty = true; }, 20); }, 260);
}
function refresh() { updateHUD(); updatePlan(); if ($('#sumTab').classList.contains('on')) updateSummary(); if ($('#planBudget') && document.activeElement.id !== 'planBudget') $('#planBudget').value = S.budget; dirty = true; }
$$('.tab').forEach(b => b.onclick = () => {
  $$('.tab').forEach(x => x.classList.toggle('on', x === b)); $$('.page').forEach(p => p.classList.toggle('on', p.id === b.dataset.t));
  if (b.dataset.t === 'mapTab') resize(); if (b.dataset.t === 'sumTab') updateSummary(); refresh();
});
$('#save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type:'application/json' })); a.download = 'city-config.json'; a.click(); };
$('#load').onclick = () => $('#file').click();
$('#file').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()), base = defaults();
  S = { ...base, ...d, h:{ ...base.h, ...d.h }, f:{ ...base.f, ...d.f }, tiers:{ ...base.tiers, ...d.tiers }, layers:{ ...base.layers, ...d.layers } };
  regen(); buildPanel(); buildPlan(); refresh(); } catch (err) { alert('Could not read that file: ' + err.message); } e.target.value = ''; };
$('#png').onclick = exportPNG;
$('#zin').onclick = () => zoomAt(cv.clientWidth / 2, cv.clientHeight / 2, 1.5);
$('#zout').onclick = () => zoomAt(cv.clientWidth / 2, cv.clientHeight / 2, 1 / 1.5);
$('#reset').onclick = () => { $('#jump').value = 0; flyTo(null); };

/* ---------- Boot ---------- */
buildPanel(); buildPlan(); resize(); V = fit(); updateHUD(); refresh(); requestAnimationFrame(frame);


/* ---------- Earthquake controls + Impact & City Response card ---------- */
function setQuakeMag(m) { S.quakeMag = Math.max(5, Math.min(9, Math.round(m * 2) / 2)); syncQuakeCtl(); dirty = true; }
function syncQuakeCtl() {
  const on = S.crisis === 'quake', m = S.quakeMag, box = $('#quakeCtl'); if (box) box.hidden = !on;
  if (box && on) { $('#qkMag').value = m; $('#qkLabel').textContent = 'M' + m.toFixed(1); $('#qkName').textContent = QK_NAMES[m] + ' earthquake'; $$('#quakeCtl [data-m]').forEach(b => b.classList.toggle('on', +b.dataset.m === m)); }
  updateQuake();
}
const fmtN = n => Math.round(n).toLocaleString('en-US');
function updateQuake() {
  const el = $('#quakeCard'); if (!el) return; const on = S.crisis === 'quake'; el.hidden = !on; if (!on) return;
  const M = S.quakeMag, Q = quakeModel(M), t = totals(), ti = M < 6 ? 0 : M < 7 ? 1 : M < 8 ? 2 : M < 9 ? 3 : 4, hh = Math.max(1,t.hh), f = S.f, mi = u => u.toFixed(1);
  const dispPct = Q.dispHH / hh * 100, nBr = Q.bridges.length, shel = (f.elem.n || 0) + (f.sec.n || 0) + (f.community.n || 0), apt = S.h.low + S.h.mid + S.h.high + S.h.aff, aptPct = apt / (apt + S.h.sf1 + S.h.sf2 + S.h.town) * 100;
  const impH = Q.impaired.hospital || 0, impF = (Q.impaired.fire || 0) + (Q.impaired.police || 0), cost = Q.retrofit, remain = t.rem;
  const sev = Q.peak >= 9.2 ? 'Violent' : Q.peak >= 8 ? 'Severe' : Q.peak >= 6.5 ? 'Strong' : 'Moderate';
  const act = [
    [`Issue citywide alert; crews sweep the <em>${Q.nInsp + Q.nClosed + Q.nCollapse} flagged bridge(s)</em> and river-edge utilities.`, `Fire/EMS from the <em>${f.fire.n} stations</em> on standby; <em>${f.clinic.n} neighborhood clinics</em> and <em>${f.urgent.n} industrial urgent-care clinics</em> absorb minor injuries so hospitals run normally.`, `Community centers open as information and charging points; no mass sheltering needed.`],
    [`Emergency operations center activates; <em>${f.hospital.n} hospitals</em> go to surge level 1 (elective surgery paused).`, `Fire/EMS deployed from <em>${f.fire.n} stations</em>; police direct traffic around <em>${mi(Q.roadInsp)} mi</em> of inspected arterials.`, `Riverbank is watched for liquefaction; <em>${Q.nClosed + Q.nCollapse} bridge(s)</em> restricted until engineers clear them. Community centers and some schools open as shelters.`],
    [`<em>Hospital trauma surge</em> activated across the five-point hospital network: ${f.hospital.n} hospitals expand ER capacity; ${f.clinic.n} neighborhood clinics and ${f.urgent.n} industrial urgent-care clinics divert minor cases.`, `<em>Fire/EMS</em> deployed from all ${f.fire.n} stations with ${f.police.n} police stations securing intersections and shelters.`, `Emergency supplies move from the <em>Industrial &amp; Logistics Zone</em> to staging at transit hubs along reinforced arterials (green routes).`, `Riverbank <em>liquefaction zones are isolated</em>; ${Q.nClosed + Q.nCollapse} of ${nBr} bridges closed for inspection. ${shel} schools &amp; community centers open as temporary shelters.`],
    [`Regional mutual-aid requested; <em>all ${f.hospital.n} hospitals</em> in full trauma surge with outdoor triage tents, helicopter transfers for the worst cases.`, `Fire/EMS prioritise search-and-rescue in the Severe/Violent zones; ${impF + impH ? `<em>${impF + impH} response facilities</em> are themselves impaired and backfilled from neighbours.` : 'all response stations remain operational.'}`, `River corridor <em>evacuated</em>; ${nBr - Q.nInsp} of ${nBr} bridges unusable, so supply convoys use the few open arterial links from the Industrial Zone.`, `All ${shel} schools &amp; community centers open as shelters; water and wastewater plants shut down for inspection.`],
    [`Catastrophic event: state and federal assistance; <em>parks become field hospitals</em> and open-air shelters.`, `Most bridges assumed lost: <em>${Q.nCollapse} of ${nBr}</em> at collapse risk; temporary crossings and air/boat transport restore river access.`, `Fire/EMS overwhelmed in the Violent zone (${impF + impH} response facilities impaired); neighbourhood volunteers and the National Guard support triage.`, `Citywide shelter operation; water, power and wastewater out for weeks, with <em>${Math.round(Q.utilPct * 100)}%</em> of residents affected.`]
  ][ti];
  const tr = [
    [`<em>Cheap insurance:</em> a targeted retrofit package (~$${fmtN(cost)}M) covers the few vulnerable bridges and clinics — ${(cost / Math.max(1,S.budget) * 100).toFixed(1)}% of the current capital budget.`, `Low-magnitude events rarely justify stricter building codes; money is better spent on inspection capacity and preparedness drills.`, `Siting new housing near the river is still fine at this level, but keeping it out of the liquefaction corridor costs nothing today.`],
    [`<em>Upfront cost:</em> resilience package ≈ $${fmtN(cost)}M (${(cost / Math.max(1,S.budget) * 100).toFixed(0)}% of current capital budget); leaves $${fmtN(remain)}M — about ${fmtN(cost / (f.elem.cost || 30))} fewer elementary schools if fully funded.`, `<em>Density vs safety:</em> ${aptPct.toFixed(0)}% of homes are apartments/towers; efficient for land and transit, but older mid-rises need retrofits.`, `Reinforcing the ${nBr} bridges keeps both ambulances and commuters moving but competes with transit and amenity spending.`],
    [`<em>Upfront cost:</em> seismic retrofit &amp; bridge reinforcement ≈ <em>$${fmtN(cost)}M</em> (${(cost / Math.max(1,S.budget) * 100).toFixed(0)}% of current capital budget) vs. $${fmtN(remain)}M currently unallocated — roughly ${fmtN(cost / (f.elem.cost || 30))} elementary schools or ${fmtN(cost / (f.clinic.cost || 20))} clinics forgone.`, `<em>Density vs safety:</em> ${aptPct.toFixed(0)}% of homes are in apartments/towers. Dense housing is efficient but concentrates risk; base isolation and ductile frames add cost per unit.`, `<em>Siting:</em> keeping homes and hospitals out of the riverbank liquefaction corridor protects lives but removes prime waterfront land.`, `<em>Redundancy:</em> extra arterial links and a second river crossing cut closure risk yet draw from transit and park budgets.`],
    [`<em>Upfront cost:</em> a package sized for M${M.toFixed(1)} ≈ <em>$${fmtN(cost)}M</em> (${(cost / Math.max(1,S.budget) * 100).toFixed(0)}% of current capital budget) — more than the $${fmtN(remain)}M left, so some housing or amenities must be cut or phased.`, `<em>Density vs safety:</em> long-period shaking threatens towers; ${aptPct.toFixed(0)}% of homes are multi-family. Retrofits or lower-rise zoning cost housing capacity.`, `Hardening hospitals, fire stations and the Industrial supply route is worth more than retrofitting every building; protect the response network first.`, `Expect ${fmtN(Q.dispHH)} displaced households — shelter and temporary housing capacity is a budget line in itself.`],
    [`<em>Cannot be fully prevented:</em> even a $${fmtN(cost)}M package (${(cost / Math.max(1,S.budget) * 100).toFixed(0)}% of current capital budget) lowers losses rather than eliminating them.`, `<em>Density vs safety:</em> with ${fmtN(Q.dispHH)} households displaced (${dispPct.toFixed(0)}%), the trade-off tilts toward lower-rise, wider-spaced housing and bigger setbacks from the river.`, `Money spent on pre-planned recovery (temporary housing, stockpiles, redundant bridges) competes directly with new housing and amenities today.`, `Decision for planners: accept a smaller city with a safer footprint, or a larger one that relies on rapid outside aid.`]
  ][ti];
  el.innerHTML = `<div class="qh"><span class="mag">M${M.toFixed(1)}</span><b>${QK_NAMES[M]} Earthquake</b><button id="qkMin" title="Collapse / expand">${el.classList.contains('min') ? '▾' : '▴'}</button></div>
  <div class="qb"><div class="zones">${Q.zones.map(z => `<span style="background:rgba(${z.rgb},.55)">${z.name}</span>`).join('')}</div>
  <h5>Estimated impact</h5><dl>
    <dt>Shaking severity</dt><dd>${sev} <small>MMI ${qkRoman(Q.peak)} at the epicenter</small></dd>
    <dt>Displaced households</dt><dd>≈ ${fmtN(Q.dispHH)} <small>${dispPct.toFixed(1)}% of ${fmtN(hh)} households</small></dd>
    <dt>Bridges</dt><dd>${Q.nInsp} inspect · ${Q.nClosed} closed · ${Q.nCollapse} collapse risk <small>of ${nBr} river crossings</small></dd>
    <dt>Roads</dt><dd>${mi(Q.roadClosed)} mi closed · ${mi(Q.roadInsp)} mi to inspect</dd>
    <dt>Hospital surge load</dt><dd class="${Q.surge > 1 ? 'bad' : Q.surge > .5 ? '' : 'ok'}">${Math.round(Q.surge * 100)}% of surge capacity <small>≈ ${fmtN(Q.injuries)} injured vs ${fmtN(Q.surgeCap)} surge beds</small></dd>
    <dt>Utility disruption</dt><dd>${Math.round(Q.utilPct * 100)}% of residents <small>water / power / wastewater</small></dd>
    <dt>Response sites impaired</dt><dd>${impH + impF} <small>of ${f.hospital.n} hospitals, ${f.fire.n} fire/EMS and ${f.police.n} police sites; ${f.urgent.n} industrial urgent-care clinics add triage capacity</small></dd></dl>
  <h5>How the city handles it</h5><ul>${act.map(a => `<li>${a}</li>`).join('')}</ul>
  <h5>Key planning trade-offs</h5><ul>${tr.map(a => `<li>${a}</li>`).join('')}</ul>
  <div class="key"><span><i style="background:#ff3b57"></i>Triage</span><span><i style="background:#ff8a1f"></i>Fire/EMS</span><span><i style="background:#3a7bff"></i>Police</span><span><i style="background:#f5b400"></i>Staging</span><span><i style="background:#18b6e8"></i>Shelter</span><span><i style="background:#16c784"></i>Open route</span><span><i style="background:#e11d48"></i>Closed</span></div></div>`;
  $('#qkMin').onclick = () => { el.classList.toggle('min'); updateQuake(); };
}
const _uh = updateHUD; updateHUD = function () { _uh(); if (S.crisis === 'quake') updateQuake(); };

// Plain-language explanation of how facilities are sited (radii come from CITY.cover, in miles)
function placeNote() { const m = k => (CITY.cover[k] / CITY.upm).toFixed(2).replace(/0$/, ''); return `<b>How sites are placed:</b> facilities are distributed by a neighborhood-weighted grid and then spaced by service radius. Senior &amp; Accessible, Affordable Housing, Middle-Income, Higher-Income Suburban, Mixed-Use and Infill areas all receive a fair share; the suburban ring is explicitly included. Typical service radii: elementary ${m('elem')} mi, high school ${m('sec')} mi, pharmacy ${m('pharmacy')} mi, grocery ${m('grocery')} mi, clinic ${m('clinic')} mi, urgent care ${m('urgent')} mi, fire/EMS ${m('fire')} mi, police ${m('police')} mi and parks ${m('park')} mi. Five hospitals form a cross-city network, with the eastern site on the suburban-ring side of the river; three occupational urgent-care clinics are inside the Industrial &amp; Logistics Zone. Costs and the $${fmt(S.budget)}M budget update live.`; }

// Map panel visibility controls, independent of the removed Strategy workspace.
for(const [id,target] of [['toggleLayers','panel'],['toggleStats','hud']]) document.getElementById(id).onclick=()=>{const e=document.getElementById(target);e.classList.toggle('studio-collapsed');document.getElementById(id).setAttribute('aria-expanded',String(!e.classList.contains('studio-collapsed')));};
