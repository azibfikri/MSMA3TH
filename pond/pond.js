/* Pond Routing — Steps 1–8 (full MSMA pond workflow) */

const STORAGE_KEY_1 = 'msma-pond-step1';
const STORAGE_KEY_2 = 'msma-pond-step2';
const STORAGE_KEY_3 = 'msma-pond-step3';
const STORAGE_KEY_4 = 'msma-pond-step4';
const STORAGE_KEY_5 = 'msma-pond-step5';
const STORAGE_KEY_6 = 'msma-pond-step6';
const STORAGE_KEY_7 = 'msma-pond-step7';
const STORAGE_KEY_8 = 'msma-pond-step8';

const G_ACCEL = 9.81;

const EXAMPLE_OUTLET = {
  type: 'Square',
  B: '1.5',
  height: '1',
  Co: '0.6',
  Hc: '1',
  invert: '31',
  dt: '60'
};

/** POST 100-yr duration multipliers used in Step 4 volume table (workbook) */
const VOL_MULTS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

/** Aiza grading plan water-surface areas (from linked CAD/grading sheet) */
const EXAMPLE_GRADING = {
  baseElev: '31',
  shape: 'Irregular graded basin (Aiza)',
  stages: [
    { stage: '0', area: '8625' },
    { stage: '0.5', area: '8880.3' },
    { stage: '1', area: '10039.5' },
    { stage: '1.5', area: '10156.8' },
    { stage: '2', area: '11378.1' },
    { stage: '2.5', area: '11543.7' },
    { stage: '3', area: '12816.06' }
  ]
};

/** Workbook Table 2.11-style guidance → recommended pond area % of catchment */
const TABLE_211 = {
  // ratio band keys matched by pickRatioBand()
  Low: { lt2: [3, 5], mid: [4, 7], gt: [5, 8] },
  Moderate: { lt2: [4, 6], mid: [5, 8], gt: [6, 10] },
  'Moderate-High': { lt2: [5, 7], mid: [6, 9], gt: [7, 11] },
  High: { lt2: [5, 7], mid: [6, 9], gt: [7, 12] }
};

const EXAMPLE_REACHES = {
  pre: [
    { reach: 'AB', Lo: '82', nStar: '0.045', So: '3.66', L: '914', n: '0.05', Sd: '0.011', R: '0.11' },
    { reach: 'AC', Lo: '90', nStar: '0.045', So: '3.33', L: '920', n: '0.05', Sd: '0.049', R: '0.11' },
    { reach: 'Ad', Lo: '72', nStar: '0.045', So: '4.17', L: '761', n: '0.05', Sd: '0.053', R: '0.11' }
  ],
  post: [
    { reach: 'AB', Lo: '82', nStar: '0.035', So: '3.66', L: '914', n: '0.011', Sd: '0.009', R: '0.15' },
    { reach: 'AC', Lo: '90', nStar: '0.035', So: '16.67', L: '920', n: '0.011', Sd: '0.024', R: '0.15' },
    { reach: 'Ad', Lo: '72', nStar: '0.035', So: '13.89', L: '761', n: '0.011', Sd: '0.026', R: '0.15' }
  ]
};

const EXAMPLE_IDF = {
  stationId: '3116004',
  K: '73.602',
  theta: '0.33',
  n: '0.874',
  x: '0.164',
  areaHa: '38.761',
  cPreLo: '0.3',
  cPreHi: '0.4',
  cPostLo: '0.65',
  cPostHi: '0.7'
};

const PRE_ARIS = [5, 20, 50, 100];
const POST_DURATION_MAP = {
  5: [1, 1.5, 2, 2.5],
  20: [1, 1.5, 2, 2.5],
  50: [1, 1.5, 2, 2.5],
  100: [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]
};

let currentStep = 1;
let inflowChart = null;
let stageStorageChart = null;
let stageDischargeChart = null;
let routeChart = null;
let selectedPostKey = null;
let lastStep2Rows = { pre: [], post: [] };
let lastStageStorage = [];
let lastStageDischarge = [];
let lastRouteRows = [];

/* ── math helpers ─────────────────────────────────────────── */

function overlandTo(nStar, Lo, SoPct) {
  if (!(nStar > 0 && Lo > 0 && SoPct > 0)) return NaN;
  return 107 * nStar * Math.pow(Lo, 1 / 3) / Math.pow(SoPct, 1 / 5);
}

function channelTd(n, L, R, Sd) {
  if (!(n > 0 && L > 0 && R > 0 && Sd > 0)) return NaN;
  return n * L / (60 * Math.pow(R, 2 / 3) * Math.sqrt(Sd));
}

/** MSMA IDF: i = K · ARI^x / (d + θ)^n  (d in hours, i in mm/hr) */
function idfIntensity(K, ARI, dHr, theta, n, x) {
  if (!(K > 0 && ARI > 0 && dHr > 0 && theta >= 0 && n > 0)) return NaN;
  return K * Math.pow(ARI, x) / Math.pow(dHr + theta, n);
}

/** Rational: Q = C · i · A / 360  (m³/s) */
function rationalQ(C, i, Aha) {
  if (!(C > 0 && i > 0 && Aha > 0)) return NaN;
  return C * i * Aha / 360;
}

function fmt(v, d = 3) {
  return Number.isFinite(v) ? v.toFixed(d) : '—';
}

function num(elOrVal) {
  if (elOrVal && elOrVal.tagName) return parseFloat(String(elOrVal.value).trim());
  return parseFloat(String(elOrVal ?? '').trim());
}

function durationLabel(mult) {
  if (mult === 1) return 'tc';
  return `${mult}tc`;
}

/* ── Step navigation ──────────────────────────────────────── */

function goToStep(step) {
  currentStep = step;
  for (const s of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const panel = document.getElementById(`panelStep${s}`);
    const tab = document.getElementById(`tabStep${s}`);
    if (panel) {
      panel.hidden = step !== s;
      panel.classList.toggle('active', step === s);
    }
    if (tab) {
      tab.classList.toggle('active', step === s);
      tab.setAttribute('aria-current', step === s ? 'step' : 'false');
    }
  }

  const sub = document.getElementById('stepSub');
  if (step === 1) {
    sub.innerHTML = 'Step 1 — Pre &amp; post development time of concentration (t<sub>c</sub>)';
  } else if (step === 2) {
    sub.innerHTML = 'Step 2 — Compute pond inflow hydrograph (IDF + Rational)';
    recalcStep2();
  } else if (step === 3) {
    sub.innerHTML = 'Step 3 — Outflow limits &amp; pond area percentage';
    recalcStep3();
  } else if (step === 4) {
    sub.innerHTML = 'Step 4 — Preliminary estimate of pond volume';
    recalcStep4();
  } else if (step === 5) {
    sub.innerHTML = 'Step 5 — Pond grading plan (shape &amp; stage areas)';
    recalcStep5();
  } else if (step === 6) {
    sub.innerHTML = 'Step 6 — Stage–storage relationship';
    recalcStep6();
  } else if (step === 7) {
    sub.innerHTML = 'Step 7 — Stage–discharge &amp; storage indicator';
    recalcStep7();
  } else {
    sub.innerHTML = 'Step 8 — Route inflow hydrograph through the pond';
    recalcStep8();
  }
  history.replaceState(null, '', `#step${step}`);
}

/* ── Step 1 ───────────────────────────────────────────────── */

function emptyRow(label) {
  return { reach: label || '', Lo: '', nStar: '', So: '', L: '', n: '', Sd: '', R: '' };
}

function readRow(tr) {
  const g = (name) => {
    const el = tr.querySelector(`[data-f="${name}"]`);
    if (!el) return '';
    if (el.tagName === 'INPUT') {
      const v = el.value.trim();
      if (name === 'reach') return v;
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : '';
    }
    return el.textContent;
  };
  return {
    reach: g('reach'),
    Lo: g('Lo'),
    nStar: g('nStar'),
    So: g('So'),
    L: g('L'),
    n: g('n'),
    Sd: g('Sd'),
    R: g('R')
  };
}

function computeRow(row) {
  const to = overlandTo(row.nStar, row.Lo, row.So);
  const td = channelTd(row.n, row.L, row.R, row.Sd);
  const tc = Number.isFinite(to) && Number.isFinite(td) ? to + td : NaN;
  return { ...row, to, td, tc };
}

function buildRow(tbody, data, phase) {
  const tr = document.createElement('tr');
  tr.dataset.phase = phase;
  const fields = [
    ['reach', data.reach, 'text'],
    ['Lo', data.Lo, 'number'],
    ['nStar', data.nStar, 'number'],
    ['So', data.So, 'number'],
    ['to', '', 'out'],
    ['L', data.L, 'number'],
    ['n', data.n, 'number'],
    ['Sd', data.Sd, 'number'],
    ['R', data.R, 'number'],
    ['td', '', 'out'],
    ['tc', '', 'out']
  ];

  for (const [name, val, kind] of fields) {
    const td = document.createElement('td');
    if (kind === 'out') {
      const span = document.createElement('span');
      span.dataset.f = name;
      span.className = 'pond-out';
      span.textContent = '—';
      td.appendChild(span);
    } else {
      const input = document.createElement('input');
      input.dataset.f = name;
      input.type = 'text';
      if (kind === 'number') {
        input.inputMode = 'decimal';
        input.autocomplete = 'off';
      }
      input.value = val === '' || val == null ? '' : String(val);
      input.addEventListener('input', () => recalcStep1());
      td.appendChild(input);
    }
    tr.appendChild(td);
  }

  const delTd = document.createElement('td');
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn-icon';
  del.title = 'Remove reach';
  del.textContent = '×';
  del.addEventListener('click', () => {
    tr.remove();
    recalcStep1();
  });
  delTd.appendChild(del);
  tr.appendChild(delTd);
  tbody.appendChild(tr);
}

function fillTable(tableId, rows, phase) {
  const tbody = document.querySelector(`#${tableId} tbody`);
  tbody.innerHTML = '';
  rows.forEach((r) => buildRow(tbody, r, phase));
}

function rowsFromTable(tableId) {
  return [...document.querySelectorAll(`#${tableId} tbody tr`)].map(readRow);
}

function governing(computed) {
  let best = null;
  for (const r of computed) {
    if (!Number.isFinite(r.tc)) continue;
    if (!best || r.tc > best.tc) best = r;
  }
  return best;
}

function getTcState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_1);
    if (raw) {
      const data = JSON.parse(raw);
      if (Number.isFinite(data.governingPreTcMin) || Number.isFinite(data.governingPostTcMin)) {
        return data;
      }
    }
  } catch (_) { /* ignore */ }
  return recalcStep1();
}

function recalcStep1() {
  const pre = rowsFromTable('tablePre').map(computeRow);
  const post = rowsFromTable('tablePost').map(computeRow);

  const paint = (tableId, computed) => {
    const trs = document.querySelectorAll(`#${tableId} tbody tr`);
    const gov = governing(computed);
    trs.forEach((tr, i) => {
      const c = computed[i];
      tr.querySelector('[data-f="to"]').textContent = fmt(c.to);
      tr.querySelector('[data-f="td"]').textContent = fmt(c.td);
      tr.querySelector('[data-f="tc"]').textContent = fmt(c.tc);
      tr.classList.toggle('is-governing', gov && c === gov);
    });
    return gov;
  };

  const gPre = paint('tablePre', pre);
  const gPost = paint('tablePost', post);

  document.getElementById('tcPre').textContent = gPre ? `${fmt(gPre.tc)} min` : '—';
  document.getElementById('tcPost').textContent = gPost ? `${fmt(gPost.tc)} min` : '—';
  document.getElementById('reachPre').textContent = gPre ? (gPre.reach || '—') : '—';
  document.getElementById('reachPost').textContent = gPost ? (gPost.reach || '—') : '—';

  return {
    pre,
    post,
    governingPreTcMin: gPre ? gPre.tc : null,
    governingPostTcMin: gPost ? gPost.tc : null,
    governingPreReach: gPre ? gPre.reach : null,
    governingPostReach: gPost ? gPost.reach : null
  };
}

function saveStep1(announce = true) {
  const state = recalcStep1();
  const payload = {
    savedAt: new Date().toISOString(),
    pre: rowsFromTable('tablePre'),
    post: rowsFromTable('tablePost'),
    governingPreTcMin: state.governingPreTcMin,
    governingPostTcMin: state.governingPostTcMin,
    governingPreReach: state.governingPreReach,
    governingPostReach: state.governingPostReach
  };
  localStorage.setItem(STORAGE_KEY_1, JSON.stringify(payload));
  if (announce) document.getElementById('msg').textContent = 'Step 1 saved on this device.';
  return payload;
}

function loadExample1(announce = true) {
  fillTable('tablePre', EXAMPLE_REACHES.pre, 'pre');
  fillTable('tablePost', EXAMPLE_REACHES.post, 'post');
  recalcStep1();
  if (announce) document.getElementById('msg').textContent = 'Loaded Aiza workbook example.';
}

function clearRows() {
  fillTable('tablePre', [emptyRow('AB')], 'pre');
  fillTable('tablePost', [emptyRow('AB')], 'post');
  recalcStep1();
  document.getElementById('msg').textContent = 'Cleared.';
}

function loadSavedStep1() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_1);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.pre?.length || data.post?.length) {
        fillTable('tablePre', data.pre?.length ? data.pre : [emptyRow('AB')], 'pre');
        fillTable('tablePost', data.post?.length ? data.post : [emptyRow('AB')], 'post');
        document.getElementById('msg').textContent = 'Restored last Step 1 save.';
        recalcStep1();
        return;
      }
    }
  } catch (_) { /* ignore */ }
  loadExample1(false);
}

/* ── Step 2 ───────────────────────────────────────────────── */

function readIdfInputs() {
  return {
    stationId: document.getElementById('stationId').value.trim(),
    K: num(document.getElementById('idfK')),
    theta: num(document.getElementById('idfTheta')),
    n: num(document.getElementById('idfN')),
    x: num(document.getElementById('idfX')),
    areaHa: num(document.getElementById('areaHa')),
    cPreLo: num(document.getElementById('cPreLo')),
    cPreHi: num(document.getElementById('cPreHi')),
    cPostLo: num(document.getElementById('cPostLo')),
    cPostHi: num(document.getElementById('cPostHi'))
  };
}

function applyIdfInputs(data) {
  const map = {
    stationId: 'stationId',
    K: 'idfK',
    theta: 'idfTheta',
    n: 'idfN',
    x: 'idfX',
    areaHa: 'areaHa',
    cPreLo: 'cPreLo',
    cPreHi: 'cPreHi',
    cPostLo: 'cPostLo',
    cPostHi: 'cPostHi'
  };
  for (const [k, id] of Object.entries(map)) {
    if (data[k] != null && data[k] !== '') document.getElementById(id).value = String(data[k]);
  }
}

function cForAri(ari, phase, inp) {
  const hi = ari >= 10;
  if (phase === 'pre') return hi ? inp.cPreHi : inp.cPreLo;
  return hi ? inp.cPostHi : inp.cPostLo;
}

function buildDischargeRows(tcState, inp) {
  const tcPreHr = tcState.governingPreTcMin / 60;
  const tcPostHr = tcState.governingPostTcMin / 60;
  const pre = [];
  const post = [];

  for (const ari of PRE_ARIS) {
    const C = cForAri(ari, 'pre', inp);
    const dHr = tcPreHr;
    const i = idfIntensity(inp.K, ari, dHr, inp.theta, inp.n, inp.x);
    const Q = rationalQ(C, i, inp.areaHa);
    pre.push({
      key: `pre-${ari}`,
      phase: 'pre',
      ari,
      durLabel: 'tc',
      mult: 1,
      dHr,
      i,
      C,
      A: inp.areaHa,
      Q
    });
  }

  for (const [ariStr, mults] of Object.entries(POST_DURATION_MAP)) {
    const ari = Number(ariStr);
    const C = cForAri(ari, 'post', inp);
    for (const mult of mults) {
      const dHr = tcPostHr * mult;
      const i = idfIntensity(inp.K, ari, dHr, inp.theta, inp.n, inp.x);
      const Q = rationalQ(C, i, inp.areaHa);
      post.push({
        key: `post-${ari}-${mult}`,
        phase: 'post',
        ari,
        durLabel: durationLabel(mult),
        mult,
        dHr,
        i,
        C,
        A: inp.areaHa,
        Q
      });
    }
  }

  return { pre, post, tcPreHr, tcPostHr };
}

/**
 * Modified Rational triangular hydrograph (MSMA):
 * - d = tc (type 2): rise 0→tc to Qi, fall tc→2tc to 0
 * - d > tc (type 1): rise 0→tc to Qi, plateau tc→d, fall d→d+tc to 0
 */
function hydrographPoints(tcMin, dMin, Qi) {
  const type = Math.abs(dMin - tcMin) < 1e-6 ? 2 : 1;
  const pts = [];
  pts.push({ tMin: 0, Q: 0, note: 'start' });
  pts.push({ tMin: tcMin, Q: Qi, note: 'peak / end of rise' });
  if (type === 1) {
    pts.push({ tMin: dMin, Q: Qi, note: 'end of plateau' });
    pts.push({ tMin: dMin + tcMin, Q: 0, note: 'end of recession' });
  } else {
    pts.push({ tMin: 2 * tcMin, Q: 0, note: 'end of recession' });
  }
  return { type, pts, tcMin, dMin, Qi };
}

function renderQTable(tableId, rows, selectable) {
  const tbody = document.querySelector(`#${tableId} tbody`);
  tbody.innerHTML = '';
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.dataset.key = r.key;
    if (selectable) {
      tr.classList.add('pond-row-click');
      if (r.key === selectedPostKey) tr.classList.add('is-selected');
      tr.addEventListener('click', () => {
        selectedPostKey = r.key;
        renderQTable('tablePostQ', lastStep2Rows.post, true);
        drawHydrograph(r);
      });
    }
    tr.innerHTML = `
      <td>${r.ari}</td>
      <td>${r.durLabel}</td>
      <td><span class="pond-out">${fmt(r.dHr, 4)}</span></td>
      <td><span class="pond-out">${fmt(r.i, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.C, 2)}</span></td>
      <td><span class="pond-out">${fmt(r.A, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.Q, 3)}</span></td>`;
    tbody.appendChild(tr);
  });
}

function drawHydrograph(row) {
  const tcState = getTcState();
  const tcMin = tcState.governingPostTcMin;
  const dMin = row.dHr * 60;
  const { type, pts } = hydrographPoints(tcMin, dMin, row.Q);

  document.getElementById('s2Qi').textContent = Number.isFinite(row.Q) ? `${fmt(row.Q)} m³/s` : '—';
  document.getElementById('s2Type').textContent = `Type ${type} · ARI ${row.ari} · ${row.durLabel}`;
  document.getElementById('hydroCaption').textContent =
    `POST ARI ${row.ari} yr · ${row.durLabel} · Qi = ${fmt(row.Q)} m³/s`;

  const tbody = document.querySelector('#tableHydroPts tbody');
  tbody.innerHTML = '';
  pts.forEach((p) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${fmt(p.tMin, 2)}</td><td>${fmt(p.Q, 3)}</td><td>${p.note}</td>`;
    tbody.appendChild(tr);
  });

  const canvas = document.getElementById('inflowChart');
  const labels = pts.map((p) => p.tMin.toFixed(1));
  const data = pts.map((p) => p.Q);
  if (inflowChart) inflowChart.destroy();
  inflowChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Inflow Q (m³/s)',
        data,
        borderColor: '#4ea8ff',
        backgroundColor: 'rgba(78,168,255,0.15)',
        fill: true,
        tension: 0,
        pointRadius: 4
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: '#e8f0ff' } }
      },
      scales: {
        x: {
          title: { display: true, text: 'Time (min)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3' },
          grid: { color: '#1a2433' }
        },
        y: {
          title: { display: true, text: 'Q (m³/s)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3' },
          grid: { color: '#1a2433' },
          beginAtZero: true
        }
      }
    }
  });
}

function recalcStep2() {
  // Keep Step 1 numbers fresh in storage when entering Step 2
  saveStep1(false);
  const tcState = getTcState();
  const inp = readIdfInputs();

  document.getElementById('s2TcPre').textContent =
    Number.isFinite(tcState.governingPreTcMin) ? `${fmt(tcState.governingPreTcMin)} min` : '—';
  document.getElementById('s2TcPost').textContent =
    Number.isFinite(tcState.governingPostTcMin) ? `${fmt(tcState.governingPostTcMin)} min` : '—';

  if (!Number.isFinite(tcState.governingPreTcMin) || !Number.isFinite(tcState.governingPostTcMin)) {
    document.getElementById('msg2').textContent = 'Complete Step 1 first (need governing tc).';
    return null;
  }

  const rows = buildDischargeRows(tcState, inp);
  lastStep2Rows = rows;
  renderQTable('tablePreQ', rows.pre, false);
  renderQTable('tablePostQ', rows.post, true);

  let selected = rows.post.find((r) => r.key === selectedPostKey);
  if (!selected) {
    // Default: ARI 100 at tc (matches Step 4 starting point)
    selected = rows.post.find((r) => r.ari === 100 && r.mult === 1) || rows.post[0];
    selectedPostKey = selected?.key || null;
    renderQTable('tablePostQ', rows.post, true);
  }
  if (selected) drawHydrograph(selected);

  document.getElementById('msg2').textContent = '';
  return { inp, rows, tcState };
}

function saveStep2(announce = true) {
  const result = recalcStep2();
  if (!result) return null;
  const payload = {
    savedAt: new Date().toISOString(),
    idf: {
      stationId: document.getElementById('stationId').value.trim(),
      K: document.getElementById('idfK').value.trim(),
      theta: document.getElementById('idfTheta').value.trim(),
      n: document.getElementById('idfN').value.trim(),
      x: document.getElementById('idfX').value.trim(),
      areaHa: document.getElementById('areaHa').value.trim(),
      cPreLo: document.getElementById('cPreLo').value.trim(),
      cPreHi: document.getElementById('cPreHi').value.trim(),
      cPostLo: document.getElementById('cPostLo').value.trim(),
      cPostHi: document.getElementById('cPostHi').value.trim()
    },
    selectedPostKey,
    preQ: result.rows.pre,
    postQ: result.rows.post,
    governingPreTcMin: result.tcState.governingPreTcMin,
    governingPostTcMin: result.tcState.governingPostTcMin
  };
  localStorage.setItem(STORAGE_KEY_2, JSON.stringify(payload));
  if (announce) document.getElementById('msg2').textContent = 'Step 2 saved on this device.';
  return payload;
}

function loadExample2() {
  applyIdfInputs(EXAMPLE_IDF);
  selectedPostKey = 'post-100-1';
  recalcStep2();
  document.getElementById('msg2').textContent = 'Loaded Aiza station 3116004 IDF defaults.';
}

function loadSavedStep2() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_2);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.idf) applyIdfInputs(data.idf);
      if (data.selectedPostKey) selectedPostKey = data.selectedPostKey;
    } else {
      applyIdfInputs(EXAMPLE_IDF);
    }
  } catch (_) {
    applyIdfInputs(EXAMPLE_IDF);
  }
}

/* ── Step 3 ───────────────────────────────────────────────── */

function pickRatioBand(ratio) {
  if (!(ratio > 0)) return null;
  if (ratio < 2) return 'lt2';
  if (ratio <= 3.5) return 'mid';
  return 'gt';
}

function table211Range(landUse, ratio) {
  const band = pickRatioBand(ratio);
  const row = TABLE_211[landUse] || TABLE_211['Moderate-High'];
  if (!band || !row) return null;
  return row[band];
}

function getStep2Peaks() {
  // Prefer live recalc so edits in Step 2 flow through
  saveStep1(false);
  const tcState = getTcState();
  const inp = readIdfInputs();
  if (!Number.isFinite(tcState.governingPreTcMin) || !Number.isFinite(tcState.governingPostTcMin)) {
    return null;
  }
  const rows = buildDischargeRows(tcState, inp);
  const qPre20 = rows.pre.find((r) => r.ari === 20)?.Q;
  const qPre100 = rows.pre.find((r) => r.ari === 100)?.Q;
  const qPost100 = rows.post.find((r) => r.ari === 100 && r.mult === 1)?.Q;
  return { qPre20, qPre100, qPost100, areaHa: inp.areaHa, rows, tcState };
}

function setStatusEl(el, text, kind) {
  el.textContent = text;
  el.classList.remove('is-ok', 'is-bad', 'is-warn');
  if (kind) el.classList.add(kind);
}

function recalcStep3() {
  const peaks = getStep2Peaks();
  const msg = document.getElementById('msg3');
  if (!peaks || !Number.isFinite(peaks.qPre20) || !Number.isFinite(peaks.qPre100) || !Number.isFinite(peaks.qPost100)) {
    msg.textContent = 'Complete Steps 1–2 first (need PRE/POST peaks).';
    return null;
  }

  const ratio = peaks.qPost100 / peaks.qPre100;
  const landUse = document.getElementById('landUse').value;
  const rec = table211Range(landUse, ratio);
  const catchHa = num(document.getElementById('catchHa3'));
  const pondM2 = num(document.getElementById('pondAreaM2'));
  const pct = (catchHa > 0 && pondM2 >= 0) ? (pondM2 / catchHa / 10000) * 100 : NaN;

  document.getElementById('s3Qpre20').textContent = fmt(peaks.qPre20);
  document.getElementById('s3Qallow').textContent = Number.isFinite(peaks.qPre20)
    ? `< ${fmt(peaks.qPre20)} m³/s`
    : '—';
  document.getElementById('s3Qpre100').textContent = fmt(peaks.qPre100);
  document.getElementById('s3Qpost100').textContent = fmt(peaks.qPost100);
  document.getElementById('s3Ratio').textContent = fmt(ratio, 3);
  document.getElementById('s3RatioDetail').textContent = fmt(ratio, 4);

  const recText = rec ? `${rec[0]} to ${rec[1]} %` : '—';
  document.getElementById('s3RecPct').textContent = recText;
  document.getElementById('s3TableHint').textContent =
    rec ? `Proposed pond area ratio ${recText} (ratio band ${pickRatioBand(ratio)})` : '—';

  document.getElementById('s3ActPct').textContent = Number.isFinite(pct) ? `${fmt(pct, 2)} %` : '—';

  const qAllow = num(document.getElementById('qAllow'));
  const checkEl = document.getElementById('s3OutflowCheck');
  if (!Number.isFinite(qAllow)) {
    setStatusEl(checkEl, 'Enter Qallow', 'is-warn');
  } else if (qAllow < peaks.qPre20) {
    setStatusEl(checkEl, `OK — ${fmt(qAllow)} < ${fmt(peaks.qPre20)}`, 'is-ok');
  } else {
    setStatusEl(checkEl, `Fail — must be < ${fmt(peaks.qPre20)}`, 'is-bad');
  }

  const pctEl = document.getElementById('s3PctDetail');
  if (!Number.isFinite(pct)) {
    setStatusEl(pctEl, '—', null);
  } else if (rec && pct >= rec[0] && pct <= rec[1]) {
    setStatusEl(pctEl, `${fmt(pct, 2)} % · within guidance`, 'is-ok');
  } else if (rec) {
    setStatusEl(pctEl, `${fmt(pct, 2)} % · outside ${recText} (workbook still allowed)`, 'is-warn');
  } else {
    setStatusEl(pctEl, `${fmt(pct, 2)} %`, null);
  }

  msg.textContent = '';
  return {
    peaks,
    ratio,
    landUse,
    recommendedPct: rec,
    catchHa,
    pondM2,
    pondPct: pct,
    qAllow: Number.isFinite(qAllow) ? qAllow : null
  };
}

function saveStep3(announce = true) {
  const result = recalcStep3();
  if (!result) return null;
  const payload = {
    savedAt: new Date().toISOString(),
    landUse: document.getElementById('landUse').value,
    catchHa: document.getElementById('catchHa3').value.trim(),
    pondAreaM2: document.getElementById('pondAreaM2').value.trim(),
    qAllow: document.getElementById('qAllow').value.trim(),
    qPre20: result.peaks.qPre20,
    qPre100: result.peaks.qPre100,
    qPost100: result.peaks.qPost100,
    ratio: result.ratio,
    recommendedPct: result.recommendedPct,
    pondPct: result.pondPct
  };
  localStorage.setItem(STORAGE_KEY_3, JSON.stringify(payload));
  if (announce) document.getElementById('msg3').textContent = 'Step 3 saved on this device.';
  return payload;
}

function loadExample3() {
  document.getElementById('landUse').value = 'Moderate-High';
  document.getElementById('catchHa3').value = '38.76';
  document.getElementById('pondAreaM2').value = '9287';
  // Workbook leaves Qallow as a rule; prefill just under Qpre20 after recalc
  const peaks = getStep2Peaks();
  if (peaks && Number.isFinite(peaks.qPre20)) {
    document.getElementById('qAllow').value = (peaks.qPre20 * 0.99).toFixed(3);
  }
  recalcStep3();
  document.getElementById('msg3').textContent = 'Loaded Aiza Step 3 defaults (Moderate-High, 9287 m²).';
}

function syncAreaFromStep2() {
  const peaks = getStep2Peaks();
  if (peaks && Number.isFinite(peaks.areaHa)) {
    document.getElementById('catchHa3').value = String(peaks.areaHa);
    document.getElementById('msg3').textContent = `Synced catchment A = ${peaks.areaHa} ha from Step 2.`;
  }
  recalcStep3();
}

function loadSavedStep3() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_3);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.landUse) document.getElementById('landUse').value = data.landUse;
    if (data.catchHa != null) document.getElementById('catchHa3').value = String(data.catchHa);
    if (data.pondAreaM2 != null) document.getElementById('pondAreaM2').value = String(data.pondAreaM2);
    if (data.qAllow != null) document.getElementById('qAllow').value = String(data.qAllow);
  } catch (_) { /* ignore */ }
}

/* ── Step 4 ───────────────────────────────────────────────── */

/**
 * Workbook preliminary storage:
 *  type 2 (d = tc): V = 0.5 * ti * (Qi − Qallow), ti = 2d
 *  type 1 (d > tc): V = d * Qi − 0.5 * ti * Qallow, ti = d + tc
 * times in seconds, Q in m³/s → V in m³
 */
function prelimVolume(dSec, tcSec, Qi, Qallow, type) {
  if (!(dSec > 0 && tcSec > 0 && Number.isFinite(Qi) && Number.isFinite(Qallow))) return NaN;
  const ti = type === 2 ? 2 * dSec : dSec + tcSec;
  if (type === 2) return 0.5 * ti * (Qi - Qallow);
  return dSec * Qi - 0.5 * ti * Qallow;
}

function resolveQallow4(peaks) {
  const typed = num(document.getElementById('qAllow4'));
  if (Number.isFinite(typed) && typed > 0) {
    return { qAllow: typed, source: 'manual / Step 4 input' };
  }
  const from3 = num(document.getElementById('qAllow'));
  if (Number.isFinite(from3) && from3 > 0) {
    return { qAllow: from3, source: 'Step 3 Qallow' };
  }
  if (peaks && Number.isFinite(peaks.qPre20)) {
    return { qAllow: peaks.qPre20, source: 'workbook Qpre,20' };
  }
  return { qAllow: NaN, source: '—' };
}

function buildVolumeRows(tcPostMin, postRows, qAllow) {
  const tcSec = tcPostMin * 60;
  const rows = [];
  for (const mult of VOL_MULTS) {
    const post = postRows.find((r) => r.ari === 100 && r.mult === mult);
    const Qi = post?.Q;
    const type = mult === 1 ? 2 : 1;
    const dSec = mult * tcSec;
    const tiSec = type === 2 ? 2 * dSec : dSec + tcSec;
    const V = prelimVolume(dSec, tcSec, Qi, qAllow, type);
    rows.push({
      ari: 100,
      mult,
      durLabel: durationLabel(mult),
      type,
      dSec,
      Qi,
      qAllow,
      tiSec,
      V
    });
  }
  return rows;
}

function renderVolTable(rows) {
  const tbody = document.querySelector('#tableVol tbody');
  tbody.innerHTML = '';
  let best = null;
  for (const r of rows) {
    if (Number.isFinite(r.V) && (!best || r.V > best.V)) best = r;
  }
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    const isMax = best && r === best;
    tr.classList.toggle('is-governing', isMax);
    tr.innerHTML = `
      <td>${r.ari}</td>
      <td>${r.durLabel}</td>
      <td>type ${r.type}</td>
      <td><span class="pond-out">${fmt(r.dSec, 1)}</span></td>
      <td><span class="pond-out">${fmt(r.Qi, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.qAllow, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.tiSec, 1)}</span></td>
      <td><span class="pond-out">${fmt(r.V, 1)}</span></td>
      <td>${isMax ? '<span class="hint">largest</span>' : ''}</td>`;
    tbody.appendChild(tr);
  });
  return best;
}

function ensureQallow4Seeded(peaks) {
  const el = document.getElementById('qAllow4');
  if (el.value.trim()) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_4);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.qAllow != null && String(data.qAllow).trim() !== '') {
        el.value = String(data.qAllow);
        return;
      }
    }
  } catch (_) { /* ignore */ }
  // Match workbook: default Qallow = Qpre20 for volume table
  if (peaks && Number.isFinite(peaks.qPre20)) {
    el.value = peaks.qPre20.toFixed(3);
  }
}

function recalcStep4() {
  const msg = document.getElementById('msg4');
  const peaks = getStep2Peaks();
  if (!peaks || !Number.isFinite(peaks.tcState.governingPostTcMin) || !Number.isFinite(peaks.qPre20)) {
    msg.textContent = 'Complete Steps 1–2 first (need tc POST and Qpre,20).';
    return null;
  }

  ensureQallow4Seeded(peaks);
  const { qAllow, source } = resolveQallow4(peaks);
  const tcPost = peaks.tcState.governingPostTcMin;
  const rows = buildVolumeRows(tcPost, peaks.rows.post, qAllow);
  const best = renderVolTable(rows);

  document.getElementById('s4TcPost').textContent = `${fmt(tcPost)} min`;
  document.getElementById('s4Qpre20').textContent = `${fmt(peaks.qPre20)} m³/s`;
  document.getElementById('s4Qallow').textContent = Number.isFinite(qAllow) ? `${fmt(qAllow)} m³/s` : '—';
  document.getElementById('s4Qsource').textContent = source;
  document.getElementById('s4CritDur').textContent = best ? best.durLabel : '—';
  document.getElementById('s4Vol').textContent = best && Number.isFinite(best.V)
    ? `${fmt(best.V, 0)} m³`
    : '—';
  document.getElementById('volCaption').textContent =
    `POST 100-yr · tc = ${fmt(tcPost)} min · Qallow = ${fmt(qAllow)} m³/s`;
  document.getElementById('s4VolHint').textContent = best && Number.isFinite(best.V)
    ? `Largest volume at ${best.durLabel}: ${fmt(best.V, 1)} m³ (Aiza workbook ≈ 22,477 m³ at 4.0 tc).`
    : 'Largest volume row is highlighted.';

  msg.textContent = '';
  return { peaks, qAllow, source, rows, best, tcPost };
}

function saveStep4(announce = true) {
  const result = recalcStep4();
  if (!result) return null;
  const payload = {
    savedAt: new Date().toISOString(),
    qAllow: document.getElementById('qAllow4').value.trim(),
    qPre20: result.peaks.qPre20,
    tcPostMin: result.tcPost,
    criticalDuration: result.best?.durLabel || null,
    requiredVolumeM3: result.best?.V ?? null,
    rows: result.rows
  };
  localStorage.setItem(STORAGE_KEY_4, JSON.stringify(payload));
  if (announce) document.getElementById('msg4').textContent = 'Step 4 saved on this device.';
  return payload;
}

function loadExample4() {
  const peaks = getStep2Peaks();
  if (peaks && Number.isFinite(peaks.qPre20)) {
    document.getElementById('qAllow4').value = peaks.qPre20.toFixed(3);
  }
  recalcStep4();
  document.getElementById('msg4').textContent = 'Using workbook Qpre,20 as Qallow (Aiza Step 4).';
}

function syncQallowFromStep3() {
  const from3 = document.getElementById('qAllow').value.trim();
  if (from3) {
    document.getElementById('qAllow4').value = from3;
    document.getElementById('msg4').textContent = `Synced Qallow = ${from3} from Step 3.`;
  } else {
    document.getElementById('msg4').textContent = 'Step 3 has no Qallow yet — enter one there or use Aiza defaults.';
  }
  recalcStep4();
}

function loadSavedStep4() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_4);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.qAllow != null && String(data.qAllow).trim() !== '') {
      document.getElementById('qAllow4').value = String(data.qAllow);
    }
  } catch (_) { /* ignore */ }
}

/* ── Step 5 ───────────────────────────────────────────────── */

function getStep4RequiredVolume() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_4);
    if (raw) {
      const data = JSON.parse(raw);
      if (Number.isFinite(data.requiredVolumeM3)) return data.requiredVolumeM3;
    }
  } catch (_) { /* ignore */ }
  // Live fallback: recompute Step 4 quietly
  const peaks = getStep2Peaks();
  if (!peaks) return null;
  const qAllowEl = document.getElementById('qAllow4');
  const qAllow = num(qAllowEl) || peaks.qPre20;
  const rows = buildVolumeRows(peaks.tcState.governingPostTcMin, peaks.rows.post, qAllow);
  let best = null;
  for (const r of rows) {
    if (Number.isFinite(r.V) && (!best || r.V > best.V)) best = r;
  }
  return best ? best.V : null;
}

function stageStoragePreview(rows) {
  // Workbook Step 6: S0=0; Si = (Aprev+Ai)/2 * Δh + Sprev
  const out = [];
  let S = 0;
  for (let i = 0; i < rows.length; i++) {
    const stage = parseFloat(rows[i].stage);
    const area = parseFloat(rows[i].area);
    let dS = 0;
    if (i === 0 || !Number.isFinite(stage) || !Number.isFinite(area)) {
      S = 0;
      dS = 0;
    } else {
      const prevStage = parseFloat(rows[i - 1].stage);
      const prevArea = parseFloat(rows[i - 1].area);
      const dh = stage - prevStage;
      if (Number.isFinite(prevArea) && Number.isFinite(dh) && dh > 0) {
        dS = (prevArea + area) / 2 * dh;
        S += dS;
      } else {
        dS = NaN;
      }
    }
    out.push({ ...rows[i], stage, area, dS, S: i === 0 ? 0 : S });
  }
  return out;
}

function readGradeRows() {
  return [...document.querySelectorAll('#tableGrade tbody tr')].map((tr) => {
    const stageEl = tr.querySelector('[data-f="stage"]');
    const areaEl = tr.querySelector('[data-f="area"]');
    return {
      stage: stageEl ? stageEl.value.trim() : '',
      area: areaEl ? areaEl.value.trim() : ''
    };
  });
}

function buildGradeRow(tbody, data) {
  const tr = document.createElement('tr');
  const mkIn = (name, val) => {
    const td = document.createElement('td');
    const input = document.createElement('input');
    input.dataset.f = name;
    input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.value = val == null ? '' : String(val);
    input.addEventListener('input', () => recalcStep5());
    td.appendChild(input);
    return td;
  };
  tr.appendChild(mkIn('stage', data.stage));

  const elevTd = document.createElement('td');
  const elev = document.createElement('span');
  elev.dataset.f = 'elev';
  elev.className = 'pond-out';
  elev.textContent = '—';
  elevTd.appendChild(elev);
  tr.appendChild(elevTd);

  tr.appendChild(mkIn('area', data.area));

  for (const name of ['dS', 'S']) {
    const td = document.createElement('td');
    const span = document.createElement('span');
    span.dataset.f = name;
    span.className = 'pond-out';
    span.textContent = '—';
    td.appendChild(span);
    tr.appendChild(td);
  }

  const delTd = document.createElement('td');
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'btn-icon';
  del.title = 'Remove stage';
  del.textContent = '×';
  del.addEventListener('click', () => {
    tr.remove();
    recalcStep5();
  });
  delTd.appendChild(del);
  tr.appendChild(delTd);
  tbody.appendChild(tr);
}

function fillGradeTable(stages) {
  const tbody = document.querySelector('#tableGrade tbody');
  tbody.innerHTML = '';
  (stages?.length ? stages : [{ stage: '0', area: '' }]).forEach((r) => buildGradeRow(tbody, r));
}

function recalcStep5() {
  const msg = document.getElementById('msg5');
  const baseElev = num(document.getElementById('baseElev5'));
  const rows = stageStoragePreview(readGradeRows());
  const trs = document.querySelectorAll('#tableGrade tbody tr');

  trs.forEach((tr, i) => {
    const r = rows[i];
    const elev = Number.isFinite(baseElev) && Number.isFinite(r.stage) ? baseElev + r.stage : NaN;
    tr.querySelector('[data-f="elev"]').textContent = fmt(elev, 2);
    tr.querySelector('[data-f="dS"]').textContent = i === 0 ? '0' : fmt(r.dS, 1);
    tr.querySelector('[data-f="S"]').textContent = fmt(r.S, 1);
  });

  const last = rows.length ? rows[rows.length - 1] : null;
  const topS = last && Number.isFinite(last.S) ? last.S : NaN;
  document.getElementById('s5Base').textContent = Number.isFinite(baseElev) ? `${fmt(baseElev, 2)} m` : '—';
  document.getElementById('s5TopStage').textContent =
    last && Number.isFinite(last.stage) ? `${fmt(last.stage, 2)} m` : '—';
  document.getElementById('s5TopArea').textContent =
    last && Number.isFinite(last.area) ? `${fmt(last.area, 1)} m²` : '—';
  document.getElementById('s5Storage').textContent =
    Number.isFinite(topS) ? `${fmt(topS, 0)} m³` : '—';

  const planM2 = num(document.getElementById('pondAreaM2'));
  document.getElementById('s5PlanArea').textContent =
    Number.isFinite(planM2) ? `${fmt(planM2, 0)} m²` : '—';

  const reqV = getStep4RequiredVolume();
  document.getElementById('s5ReqVol').textContent =
    Number.isFinite(reqV) ? `${fmt(reqV, 0)} m³` : 'Run Step 4 first';

  const checkEl = document.getElementById('s5CapCheck');
  if (!Number.isFinite(topS) || !Number.isFinite(reqV)) {
    setStatusEl(checkEl, 'Need areas + Step 4 volume', 'is-warn');
  } else if (topS >= reqV) {
    setStatusEl(checkEl, `OK — ${fmt(topS, 0)} ≥ ${fmt(reqV, 0)} m³`, 'is-ok');
  } else {
    setStatusEl(checkEl, `Short — ${fmt(topS, 0)} < ${fmt(reqV, 0)} m³`, 'is-bad');
  }

  msg.textContent = '';
  return { baseElev, rows, topS, reqV, planM2 };
}

function saveStep5(announce = true) {
  const result = recalcStep5();
  const payload = {
    savedAt: new Date().toISOString(),
    baseElev: document.getElementById('baseElev5').value.trim(),
    shape: document.getElementById('pondShape5').value.trim(),
    stages: readGradeRows(),
    topStorageM3: result?.topS ?? null,
    requiredVolumeM3: result?.reqV ?? null
  };
  localStorage.setItem(STORAGE_KEY_5, JSON.stringify(payload));
  if (announce) document.getElementById('msg5').textContent = 'Step 5 saved on this device.';
  return payload;
}

function loadExample5() {
  document.getElementById('baseElev5').value = EXAMPLE_GRADING.baseElev;
  document.getElementById('pondShape5').value = EXAMPLE_GRADING.shape;
  fillGradeTable(EXAMPLE_GRADING.stages);
  recalcStep5();
  document.getElementById('msg5').textContent = 'Loaded Aiza grading stage–area table (LSD 31 m).';
}

function loadSavedStep5() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_5);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.baseElev != null) document.getElementById('baseElev5').value = String(data.baseElev);
      if (data.shape != null) document.getElementById('pondShape5').value = String(data.shape);
      if (data.stages?.length) {
        fillGradeTable(data.stages);
        return;
      }
    }
  } catch (_) { /* ignore */ }
  fillGradeTable(EXAMPLE_GRADING.stages);
  document.getElementById('baseElev5').value = EXAMPLE_GRADING.baseElev;
  document.getElementById('pondShape5').value = EXAMPLE_GRADING.shape;
}

/* ── Step 6 ───────────────────────────────────────────────── */

function getGradingInputs() {
  // Prefer live Step 5 table if populated
  const liveStages = readGradeRows().filter((r) => r.stage !== '' || r.area !== '');
  const baseLive = document.getElementById('baseElev5')?.value?.trim();
  if (liveStages.length) {
    return {
      baseElev: num(document.getElementById('baseElev5')),
      baseElevRaw: baseLive,
      stages: liveStages,
      source: 'Step 5'
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_5);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.stages?.length) {
        return {
          baseElev: parseFloat(data.baseElev),
          baseElevRaw: data.baseElev,
          stages: data.stages,
          source: 'saved Step 5'
        };
      }
    }
  } catch (_) { /* ignore */ }
  return {
    baseElev: parseFloat(EXAMPLE_GRADING.baseElev),
    baseElevRaw: EXAMPLE_GRADING.baseElev,
    stages: EXAMPLE_GRADING.stages,
    source: 'Aiza defaults'
  };
}

function buildStageStorageRows(baseElev, stages) {
  const preview = stageStoragePreview(stages);
  return preview.map((r) => ({
    stage: r.stage,
    elev: Number.isFinite(baseElev) && Number.isFinite(r.stage) ? baseElev + r.stage : NaN,
    area: r.area,
    S: r.S,
    dS: r.dS
  }));
}

function renderStageStorageTable(rows) {
  const tbody = document.querySelector('#tableStageStorage tbody');
  tbody.innerHTML = '';
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="pond-out">${fmt(r.stage, 2)}</span></td>
      <td><span class="pond-out">${fmt(r.elev, 2)}</span></td>
      <td><span class="pond-out">${fmt(r.area, 1)}</span></td>
      <td><span class="pond-out">${fmt(r.S, 1)}</span></td>`;
    tbody.appendChild(tr);
  });
}

function drawStageStorageChart(rows) {
  const canvas = document.getElementById('stageStorageChart');
  if (!canvas) return;
  const labels = rows.map((r) => Number.isFinite(r.stage) ? r.stage.toFixed(2) : '');
  const data = rows.map((r) => (Number.isFinite(r.S) ? r.S : null));
  if (stageStorageChart) stageStorageChart.destroy();
  stageStorageChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Storage S (m³)',
        data,
        borderColor: '#5dd6a3',
        backgroundColor: 'rgba(93,214,163,0.15)',
        fill: true,
        tension: 0.15,
        pointRadius: 4
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: '#e8f0ff' } }
      },
      scales: {
        x: {
          title: { display: true, text: 'Stage (m)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3' },
          grid: { color: '#1a2433' }
        },
        y: {
          title: { display: true, text: 'S (m³)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3' },
          grid: { color: '#1a2433' },
          beginAtZero: true
        }
      }
    }
  });
}

function recalcStep6() {
  const msg = document.getElementById('msg6');
  const grade = getGradingInputs();
  if (!grade.stages?.length || !Number.isFinite(grade.baseElev)) {
    msg.textContent = 'Complete Step 5 first (base elevation + stage areas).';
    lastStageStorage = [];
    return null;
  }

  const rows = buildStageStorageRows(grade.baseElev, grade.stages);
  lastStageStorage = rows;
  renderStageStorageTable(rows);
  drawStageStorageChart(rows);

  const last = rows[rows.length - 1];
  document.getElementById('s6Base').textContent = `${fmt(grade.baseElev, 2)} m`;
  document.getElementById('s6Count').textContent = String(rows.length);
  document.getElementById('s6MaxStage').textContent =
    last && Number.isFinite(last.stage) ? `${fmt(last.stage, 2)} m` : '—';
  document.getElementById('s6Stop').textContent =
    last && Number.isFinite(last.S) ? `${fmt(last.S, 0)} m³` : '—';
  document.getElementById('ssCaption').textContent =
    `From ${grade.source} · LSD ${fmt(grade.baseElev, 2)} m`;

  msg.textContent = last && Number.isFinite(last.S)
    ? `Synced from ${grade.source}. Top S = ${fmt(last.S, 1)} m³ (Aiza ≈ 31,359).`
    : `Using ${grade.source}.`;

  return { grade, rows };
}

function saveStep6(announce = true) {
  const result = recalcStep6();
  if (!result) return null;
  const payload = {
    savedAt: new Date().toISOString(),
    baseElev: result.grade.baseElev,
    source: result.grade.source,
    rows: result.rows
  };
  localStorage.setItem(STORAGE_KEY_6, JSON.stringify(payload));
  if (announce) document.getElementById('msg6').textContent = 'Step 6 saved on this device.';
  return payload;
}

function loadExample6() {
  // Ensure Step 5 holds Aiza grading, then rebuild Step 6
  loadExample5();
  document.getElementById('msg5').textContent = '';
  recalcStep6();
  document.getElementById('msg6').textContent = 'Loaded Aiza stage–storage (from grading areas).';
}

function syncGradeToStep6() {
  saveStep5(false);
  recalcStep6();
  document.getElementById('msg6').textContent = 'Synced stage areas from Step 5.';
}

/* ── Step 7 ───────────────────────────────────────────────── */

function readOutletInputs() {
  return {
    type: document.getElementById('orificeType7').value.trim() || 'Square',
    B: num(document.getElementById('orificeB7')),
    height: num(document.getElementById('orificeH7')),
    Co: num(document.getElementById('orificeCo7')),
    Hc: num(document.getElementById('orificeHc7')),
    invert: num(document.getElementById('invert7')),
    dt: num(document.getElementById('dt7'))
  };
}

function applyOutletInputs(data) {
  if (!data) return;
  if (data.type != null) document.getElementById('orificeType7').value = String(data.type);
  if (data.B != null) document.getElementById('orificeB7').value = String(data.B);
  if (data.height != null) document.getElementById('orificeH7').value = String(data.height);
  if (data.Co != null) document.getElementById('orificeCo7').value = String(data.Co);
  if (data.Hc != null) document.getElementById('orificeHc7').value = String(data.Hc);
  if (data.invert != null) document.getElementById('invert7').value = String(data.invert);
  if (data.dt != null) document.getElementById('dt7').value = String(data.dt);
}

/**
 * Workbook outlet rating at depth H (m above LSD):
 *  H == 0 → O = 0
 *  H <= orifice height → weir: Cw=1.81+0.22(Ho/Hc), Q=Cw*(B-0.2Ho)*Ho^1.5, Ho=H
 *  H > orifice height → orifice: Co*A*sqrt(2g*Ho), Ho = H - height/2 (centroid)
 */
function outletDischarge(H, out) {
  const A = out.B * out.height;
  if (!(H > 0) || !Number.isFinite(H)) {
    return { flow: 'none', Ho: 0, C: NaN, O: 0, A };
  }
  if (H <= out.height) {
    const Ho = H;
    const C = 1.81 + 0.22 * (Ho / out.Hc);
    const O = C * (out.B - 0.2 * Ho) * Math.pow(Ho, 1.5);
    return { flow: 'weir', Ho, C, O, A };
  }
  const Ho = H - out.height / 2;
  const C = out.Co;
  const O = out.Co * A * Math.sqrt(2 * G_ACCEL * Ho);
  return { flow: 'orifice', Ho, C, O, A };
}

function getStageStorageForOutlet() {
  // Prefer live Step 6 rows
  if (lastStageStorage?.length) return { rows: lastStageStorage, source: 'Step 6' };
  const rebuilt = recalcStep6();
  if (rebuilt?.rows?.length) return { rows: rebuilt.rows, source: rebuilt.grade.source };
  try {
    const raw = localStorage.getItem(STORAGE_KEY_6);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.rows?.length) return { rows: data.rows, source: 'saved Step 6' };
    }
  } catch (_) { /* ignore */ }
  // Fallback Aiza
  const grade = {
    baseElev: parseFloat(EXAMPLE_GRADING.baseElev),
    stages: EXAMPLE_GRADING.stages
  };
  return {
    rows: buildStageStorageRows(grade.baseElev, grade.stages),
    source: 'Aiza defaults'
  };
}

function buildStageDischargeRows(storageRows, out) {
  const rows = storageRows.map((s) => {
    const H = Number.isFinite(s.stage) ? s.stage : parseFloat(s.stage);
    const elev = Number.isFinite(s.elev) ? s.elev : (Number.isFinite(out.invert) ? out.invert + H : NaN);
    const S = Number.isFinite(s.S) ? s.S : 0;
    const d = outletDischarge(H, out);
    const SI = out.dt > 0 ? S / out.dt + d.O / 2 : NaN;
    return {
      elev,
      H,
      Ho: d.Ho,
      flow: d.flow,
      C: d.C,
      O: d.O,
      S,
      SI,
      slope: NaN
    };
  });
  for (let i = 0; i < rows.length - 1; i++) {
    const dSI = rows[i + 1].SI - rows[i].SI;
    const dO = rows[i + 1].O - rows[i].O;
    rows[i].slope = dSI !== 0 ? dO / dSI : NaN;
  }
  return rows;
}

function renderStageDischargeTable(rows) {
  const tbody = document.querySelector('#tableStageDischarge tbody');
  tbody.innerHTML = '';
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="pond-out">${fmt(r.elev, 2)}</span></td>
      <td><span class="pond-out">${fmt(r.H, 2)}</span></td>
      <td><span class="pond-out">${r.flow === 'none' ? '—' : fmt(r.Ho, 2)}</span></td>
      <td>${r.flow}</td>
      <td><span class="pond-out">${Number.isFinite(r.C) ? fmt(r.C, 3) : '—'}</span></td>
      <td><span class="pond-out">${fmt(r.O, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.S, 1)}</span></td>
      <td><span class="pond-out">${fmt(r.SI, 3)}</span></td>
      <td><span class="pond-out">${Number.isFinite(r.slope) ? fmt(r.slope, 5) : '—'}</span></td>`;
    tbody.appendChild(tr);
  });
}

function drawStageDischargeChart(rows) {
  const canvas = document.getElementById('stageDischargeChart');
  if (!canvas) return;
  const labels = rows.map((r) => Number.isFinite(r.H) ? r.H.toFixed(2) : '');
  const data = rows.map((r) => (Number.isFinite(r.O) ? r.O : null));
  if (stageDischargeChart) stageDischargeChart.destroy();
  stageDischargeChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Outflow O (m³/s)',
        data,
        borderColor: '#f0a05a',
        backgroundColor: 'rgba(240,160,90,0.15)',
        fill: true,
        tension: 0.15,
        pointRadius: 4
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { labels: { color: '#e8f0ff' } }
      },
      scales: {
        x: {
          title: { display: true, text: 'Stage H (m)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3' },
          grid: { color: '#1a2433' }
        },
        y: {
          title: { display: true, text: 'O (m³/s)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3' },
          grid: { color: '#1a2433' },
          beginAtZero: true
        }
      }
    }
  });
}

function recalcStep7() {
  const msg = document.getElementById('msg7');
  const out = readOutletInputs();
  const pack = getStageStorageForOutlet();

  if (!(out.B > 0 && out.height > 0 && out.Co > 0 && out.Hc > 0 && out.dt > 0)) {
    msg.textContent = 'Enter valid outlet size, Co, Hc, and Δt.';
    return null;
  }
  if (!pack.rows?.length) {
    msg.textContent = 'Complete Step 6 first (need stage–storage).';
    return null;
  }

  const A = out.B * out.height;
  const obvert = out.invert + out.height;
  document.getElementById('s7Area').textContent = `${fmt(A, 2)} m²`;
  document.getElementById('s7AreaDetail').textContent = `${fmt(A, 2)} m²`;
  document.getElementById('s7Obvert').textContent = `${fmt(obvert, 2)} m`;

  const rows = buildStageDischargeRows(pack.rows, out);
  lastStageDischarge = rows;
  renderStageDischargeTable(rows);
  drawStageDischargeChart(rows);

  const last = rows[rows.length - 1];
  document.getElementById('s7Otop').textContent =
    last && Number.isFinite(last.O) ? `${fmt(last.O, 3)} m³/s` : '—';
  document.getElementById('s7SItop').textContent =
    last && Number.isFinite(last.SI) ? `${fmt(last.SI, 1)}` : '—';
  document.getElementById('sdCaption').textContent =
    `S from ${pack.source} · Δt=${out.dt} s · ${out.type}`;

  msg.textContent = '';
  return { out, rows, A, obvert, source: pack.source };
}

function saveStep7(announce = true) {
  const result = recalcStep7();
  if (!result) return null;
  const payload = {
    savedAt: new Date().toISOString(),
    outlet: {
      type: document.getElementById('orificeType7').value.trim(),
      B: document.getElementById('orificeB7').value.trim(),
      height: document.getElementById('orificeH7').value.trim(),
      Co: document.getElementById('orificeCo7').value.trim(),
      Hc: document.getElementById('orificeHc7').value.trim(),
      invert: document.getElementById('invert7').value.trim(),
      dt: document.getElementById('dt7').value.trim()
    },
    rows: result.rows
  };
  localStorage.setItem(STORAGE_KEY_7, JSON.stringify(payload));
  if (announce) document.getElementById('msg7').textContent = 'Step 7 saved on this device.';
  return payload;
}

function loadExample7() {
  applyOutletInputs(EXAMPLE_OUTLET);
  // Prefer Step 5 LSD if present
  const base = document.getElementById('baseElev5')?.value?.trim();
  if (base) document.getElementById('invert7').value = base;
  recalcStep7();
  document.getElementById('msg7').textContent = 'Loaded Aiza square orifice 1.5×1 m, Co=0.6.';
}

function syncInvertFromStep5() {
  const base = document.getElementById('baseElev5')?.value?.trim();
  if (base) {
    document.getElementById('invert7').value = base;
    document.getElementById('msg7').textContent = `Synced invert/LSD = ${base} m from Step 5.`;
  } else {
    document.getElementById('msg7').textContent = 'No Step 5 base elevation to sync.';
  }
  recalcStep7();
}

function loadSavedStep7() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_7);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.outlet) {
        applyOutletInputs(data.outlet);
        return;
      }
    }
  } catch (_) { /* ignore */ }
  applyOutletInputs(EXAMPLE_OUTLET);
}

/* ── Step 8 ───────────────────────────────────────────────── */

function triangleInflow(tMin, tcMin, Qi) {
  if (!(tcMin > 0 && Qi >= 0)) return 0;
  return Math.max(0, Qi * (1 - Math.abs(tMin / tcMin - 1)));
}

function ensureRatingCurve() {
  if (lastStageDischarge?.length) return lastStageDischarge;
  const r = recalcStep7();
  return r?.rows || lastStageDischarge || [];
}

/** Interpolate O and stage H from storage-indicator (workbook VLOOKUP + slope). */
function interpFromSI(si, rating) {
  if (!rating?.length) return { O: 0, H: 0 };
  if (!(si > 0)) return { O: rating[0].O || 0, H: rating[0].H || 0 };

  const withSlope = rating.map((r, i) => {
    const next = rating[i + 1];
    let slope = r.slope;
    let hSlope = NaN;
    if (next && Number.isFinite(next.SI - r.SI) && next.SI !== r.SI) {
      if (!Number.isFinite(slope)) slope = (next.O - r.O) / (next.SI - r.SI);
      hSlope = (next.H - r.H) / (next.SI - r.SI);
    }
    return { ...r, slope, hSlope };
  });

  // Find floor segment (largest SI <= si)
  let i = 0;
  for (let k = 0; k < withSlope.length; k++) {
    if (withSlope[k].SI <= si) i = k;
  }
  if (i >= withSlope.length - 1) {
    // Extrapolate last segment
    const a = withSlope[withSlope.length - 2] || withSlope[0];
    const b = withSlope[withSlope.length - 1];
    const slope = Number.isFinite(a.slope) ? a.slope : 0;
    const hSlope = Number.isFinite(a.hSlope) ? a.hSlope : 0;
    return {
      O: a.O + slope * (si - a.SI),
      H: a.H + hSlope * (si - a.SI)
    };
  }
  const a = withSlope[i];
  const slope = Number.isFinite(a.slope) ? a.slope : 0;
  const hSlope = Number.isFinite(a.hSlope) ? a.hSlope : 0;
  return {
    O: a.O + slope * (si - a.SI),
    H: a.H + hSlope * (si - a.SI)
  };
}

function syncRouteQiFromSteps(force = false) {
  const ari = parseInt(document.getElementById('routeAri8').value, 10);
  const mult = parseFloat(document.getElementById('routeMult8').value);
  const peaks = getStep2Peaks();
  const tcState = getTcState();

  if (Number.isFinite(tcState.governingPostTcMin)) {
    if (force || !document.getElementById('tcRoute8').value.trim()) {
      document.getElementById('tcRoute8').value = tcState.governingPostTcMin.toFixed(3);
    }
  }

  if (peaks) {
    const post = peaks.rows.post.find((r) => r.ari === ari && r.mult === mult);
    const pre = peaks.rows.pre.find((r) => r.ari === ari);
    if (post && Number.isFinite(post.Q) && (force || !document.getElementById('qi8').value.trim())) {
      document.getElementById('qi8').value = post.Q.toFixed(3);
    }
    if (pre && Number.isFinite(pre.Q) && (force || !document.getElementById('qAllow8').value.trim())) {
      document.getElementById('qAllow8').value = pre.Q.toFixed(3);
    }
  }
}

function runPondRouting({ tcMin, Qi, qAllow, invert, maxElev, drainMin, rating }) {
  const hydroEnd = 2 * tcMin;
  const maxT = Math.ceil(hydroEnd + (Number.isFinite(drainMin) ? drainMin : 60));
  const rows = [];
  let SI = 0;
  let O = 0;
  let peakO = { t: 0, O: 0, elev: invert };
  let peakElev = { t: 0, elev: invert, O: 0 };
  let allOk = true;

  for (let t = 0; t <= maxT; t++) {
    const I = triangleInflow(t, tcMin, Qi);
    // Workbook uses I at time t as Ī for that step
    let SI2;
    let O2;
    let H;
    if (t === 0) {
      SI2 = 0;
      O2 = 0;
      H = 0;
    } else {
      SI2 = I + SI - O;
      if (SI2 < 0) SI2 = 0;
      const interp = interpFromSI(SI2, rating);
      O2 = Math.max(0, interp.O);
      H = Math.max(0, interp.H);
    }
    const elev = invert + H;
    const ok = !(Number.isFinite(qAllow)) || O2 <= qAllow + 1e-9;
    if (!ok) allOk = false;
    if (O2 > peakO.O) peakO = { t, O: O2, elev };
    if (elev > peakElev.elev) peakElev = { t, elev, O: O2 };

    rows.push({ t, I, SI: SI2, O: O2, H, elev, ok });
    SI = SI2;
    O = O2;
  }

  return { rows, peakO, peakElev, allOk, hydroEnd, maxT };
}

function renderRouteTable(rows, peakO, peakElev) {
  const tbody = document.querySelector('#tableRoute tbody');
  tbody.innerHTML = '';
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    const isPeakO = peakO && r.t === peakO.t;
    const isPeakH = peakElev && r.t === peakElev.t;
    tr.innerHTML = `
      <td>${r.t}</td>
      <td><span class="pond-out">${fmt(r.I, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.SI, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.O, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.H, 3)}</span></td>
      <td><span class="pond-out">${fmt(r.elev, 3)}</span></td>
      <td>${r.ok ? 'YES' : 'NO'}</td>`;
    if (!r.ok) tr.classList.add('is-fail');
    else if (isPeakO || isPeakH) tr.classList.add('is-peak');
    tbody.appendChild(tr);
  });
}

function drawRouteChart(rows) {
  const canvas = document.getElementById('routeChart');
  if (!canvas) return;
  const labels = rows.map((r) => String(r.t));
  if (routeChart) routeChart.destroy();
  routeChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Inflow I',
          data: rows.map((r) => r.I),
          borderColor: '#4ea8ff',
          backgroundColor: 'transparent',
          tension: 0.1,
          pointRadius: 0,
          borderWidth: 2
        },
        {
          label: 'Outflow O',
          data: rows.map((r) => r.O),
          borderColor: '#f0a05a',
          backgroundColor: 'transparent',
          tension: 0.1,
          pointRadius: 0,
          borderWidth: 2
        },
        {
          label: 'Stage H (m)',
          data: rows.map((r) => r.H),
          borderColor: '#5dd6a3',
          backgroundColor: 'transparent',
          tension: 0.1,
          pointRadius: 0,
          borderWidth: 1.5,
          yAxisID: 'y1'
        }
      ]
    },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: '#e8f0ff' } }
      },
      scales: {
        x: {
          title: { display: true, text: 'Time (min)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3', maxTicksLimit: 12 },
          grid: { color: '#1a2433' }
        },
        y: {
          title: { display: true, text: 'Q (m³/s)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3' },
          grid: { color: '#1a2433' },
          beginAtZero: true
        },
        y1: {
          position: 'right',
          title: { display: true, text: 'Stage (m)', color: '#7f8ea3' },
          ticks: { color: '#7f8ea3' },
          grid: { drawOnChartArea: false },
          beginAtZero: true
        }
      }
    }
  });
}

function recalcStep8() {
  const msg = document.getElementById('msg8');
  syncRouteQiFromSteps(false);

  const tcMin = num(document.getElementById('tcRoute8'));
  const Qi = num(document.getElementById('qi8'));
  const qAllow = num(document.getElementById('qAllow8'));
  const maxElev = num(document.getElementById('maxElev8'));
  const drainMin = num(document.getElementById('drainMin8'));
  const invert = num(document.getElementById('invert7')) || num(document.getElementById('baseElev5')) || 31;

  document.getElementById('s8Base').textContent =
    Number.isFinite(tcMin) ? `2 tc = ${fmt(2 * tcMin, 2)} min` : '2 tc';

  const rating = ensureRatingCurve();
  if (!(tcMin > 0 && Qi >= 0) || !rating.length) {
    msg.textContent = 'Need tc, Qi, and Step 7 rating curve.';
    return null;
  }

  const result = runPondRouting({
    tcMin, Qi, qAllow, invert, maxElev, drainMin, rating
  });
  lastRouteRows = result.rows;
  renderRouteTable(result.rows, result.peakO, result.peakElev);
  drawRouteChart(result.rows);

  document.getElementById('s8Qi').textContent = `${fmt(Qi, 3)} m³/s`;
  document.getElementById('s8Opeak').textContent =
    `${fmt(result.peakO.O, 3)} m³/s @ t=${result.peakO.t}`;
  document.getElementById('s8Hpeak').textContent =
    `${fmt(result.peakElev.elev, 3)} m @ t=${result.peakElev.t}`;

  const checkEl = document.getElementById('s8Check');
  const underAllow = Number.isFinite(qAllow) && result.peakO.O <= qAllow;
  const underWL = Number.isFinite(maxElev) && result.peakElev.elev <= maxElev;
  if (underAllow && underWL) {
    setStatusEl(checkEl, `OK · O ${fmt(result.peakO.O, 3)} ≤ ${fmt(qAllow, 3)}`, 'is-ok');
  } else if (!underAllow && Number.isFinite(qAllow)) {
    setStatusEl(checkEl, `O peak ${fmt(result.peakO.O, 3)} > Qallow ${fmt(qAllow, 3)}`, 'is-bad');
  } else if (!underWL) {
    setStatusEl(checkEl, `Elev ${fmt(result.peakElev.elev, 3)} > limit ${fmt(maxElev, 3)}`, 'is-bad');
  } else {
    setStatusEl(checkEl, '—', null);
  }

  document.getElementById('routeCaption').textContent =
    `ARI ${document.getElementById('routeAri8').value} · ${durationLabel(parseFloat(document.getElementById('routeMult8').value))} · ${result.rows.length} steps`;

  msg.textContent = '';
  return { ...result, tcMin, Qi, qAllow, invert, maxElev };
}

function saveStep8(announce = true) {
  const result = recalcStep8();
  if (!result) return null;
  const payload = {
    savedAt: new Date().toISOString(),
    ari: document.getElementById('routeAri8').value,
    mult: document.getElementById('routeMult8').value,
    qi: document.getElementById('qi8').value.trim(),
    qAllow: document.getElementById('qAllow8').value.trim(),
    tc: document.getElementById('tcRoute8').value.trim(),
    maxElev: document.getElementById('maxElev8').value.trim(),
    drainMin: document.getElementById('drainMin8').value.trim(),
    peakO: result.peakO,
    peakElev: result.peakElev
  };
  localStorage.setItem(STORAGE_KEY_8, JSON.stringify(payload));
  if (announce) document.getElementById('msg8').textContent = 'Step 8 saved on this device.';
  return payload;
}

function loadExample8() {
  document.getElementById('routeAri8').value = '5';
  document.getElementById('routeMult8').value = '2';
  document.getElementById('maxElev8').value = '34';
  document.getElementById('drainMin8').value = '60';
  syncRouteQiFromSteps(true);
  // Fallback exact Aiza if Step 2 not ready
  if (!document.getElementById('qi8').value.trim()) document.getElementById('qi8').value = '6.970';
  if (!document.getElementById('qAllow8').value.trim()) document.getElementById('qAllow8').value = '2.790';
  if (!document.getElementById('tcRoute8').value.trim()) document.getElementById('tcRoute8').value = '18.808';
  recalcStep8();
  document.getElementById('msg8').textContent = 'Loaded Aiza ARI 5 · 2 tc routing trial.';
}

function loadSavedStep8() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_8);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.ari != null) document.getElementById('routeAri8').value = String(data.ari);
    if (data.mult != null) document.getElementById('routeMult8').value = String(data.mult);
    if (data.qi != null) document.getElementById('qi8').value = String(data.qi);
    if (data.qAllow != null) document.getElementById('qAllow8').value = String(data.qAllow);
    if (data.tc != null) document.getElementById('tcRoute8').value = String(data.tc);
    if (data.maxElev != null) document.getElementById('maxElev8').value = String(data.maxElev);
    if (data.drainMin != null) document.getElementById('drainMin8').value = String(data.drainMin);
  } catch (_) { /* ignore */ }
}

/* ── wire up ──────────────────────────────────────────────── */

document.getElementById('tabStep1').addEventListener('click', () => goToStep(1));
document.getElementById('tabStep2').addEventListener('click', () => {
  saveStep1(false);
  goToStep(2);
});
document.getElementById('tabStep3').addEventListener('click', () => {
  saveStep1(false);
  saveStep2(false);
  goToStep(3);
});
document.getElementById('tabStep4').addEventListener('click', () => {
  saveStep1(false);
  saveStep2(false);
  goToStep(4);
});
document.getElementById('tabStep5').addEventListener('click', () => {
  saveStep1(false);
  saveStep2(false);
  goToStep(5);
});
document.getElementById('tabStep6').addEventListener('click', () => {
  saveStep1(false);
  saveStep2(false);
  saveStep5(false);
  goToStep(6);
});
document.getElementById('tabStep7').addEventListener('click', () => {
  saveStep1(false);
  saveStep2(false);
  saveStep5(false);
  saveStep6(false);
  goToStep(7);
});
document.getElementById('tabStep8').addEventListener('click', () => {
  saveStep1(false);
  saveStep2(false);
  saveStep5(false);
  saveStep6(false);
  saveStep7(false);
  goToStep(8);
});
document.getElementById('btnNext2').addEventListener('click', () => {
  saveStep1(false);
  goToStep(2);
});
document.getElementById('btnNext3').addEventListener('click', () => {
  saveStep2(false);
  goToStep(3);
});
document.getElementById('btnNext4').addEventListener('click', () => {
  saveStep3(false);
  goToStep(4);
});
document.getElementById('btnSave3').addEventListener('click', () => saveStep3(true));
document.getElementById('btnNext5').addEventListener('click', () => {
  saveStep4(false);
  goToStep(5);
});
document.getElementById('btnNext6').addEventListener('click', () => {
  saveStep5(false);
  goToStep(6);
});
document.getElementById('btnNext7').addEventListener('click', () => {
  saveStep6(false);
  goToStep(7);
});
document.getElementById('btnNext8').addEventListener('click', () => {
  saveStep7(false);
  goToStep(8);
});
document.getElementById('btnBack1').addEventListener('click', () => goToStep(1));
document.getElementById('btnBack2').addEventListener('click', () => goToStep(2));
document.getElementById('btnBack3').addEventListener('click', () => goToStep(3));
document.getElementById('btnBack4').addEventListener('click', () => goToStep(4));
document.getElementById('btnBack5').addEventListener('click', () => goToStep(5));
document.getElementById('btnBack6').addEventListener('click', () => goToStep(6));
document.getElementById('btnBack7').addEventListener('click', () => goToStep(7));
document.getElementById('btnSave2').addEventListener('click', () => saveStep2(true));

document.getElementById('btnExample').addEventListener('click', () => loadExample1(true));
document.getElementById('btnClear').addEventListener('click', clearRows);
document.getElementById('btnSave1').addEventListener('click', () => saveStep1(true));
document.getElementById('addPre').addEventListener('click', () => {
  buildRow(document.querySelector('#tablePre tbody'), emptyRow(''), 'pre');
  recalcStep1();
});
document.getElementById('addPost').addEventListener('click', () => {
  buildRow(document.querySelector('#tablePost tbody'), emptyRow(''), 'post');
  recalcStep1();
});

document.getElementById('btnExample2').addEventListener('click', loadExample2);
document.getElementById('btnExample3').addEventListener('click', loadExample3);
document.getElementById('btnExample4').addEventListener('click', loadExample4);
document.getElementById('btnExample5').addEventListener('click', loadExample5);
document.getElementById('btnExample6').addEventListener('click', loadExample6);
document.getElementById('btnExample7').addEventListener('click', loadExample7);
document.getElementById('btnExample8').addEventListener('click', loadExample8);
document.getElementById('btnSyncGrade6').addEventListener('click', syncGradeToStep6);
document.getElementById('btnSyncInvert7').addEventListener('click', syncInvertFromStep5);
document.getElementById('btnSyncRoute8').addEventListener('click', () => {
  syncRouteQiFromSteps(true);
  recalcStep8();
  document.getElementById('msg8').textContent = 'Synced Qi / Qallow / tc from Steps 1–2.';
});
document.getElementById('btnAddStage5').addEventListener('click', () => {
  const rows = readGradeRows();
  const last = rows[rows.length - 1];
  const nextStage = last && Number.isFinite(parseFloat(last.stage))
    ? String(parseFloat(last.stage) + 0.5)
    : '';
  buildGradeRow(document.querySelector('#tableGrade tbody'), { stage: nextStage, area: '' });
  recalcStep5();
});
document.getElementById('btnSyncArea3').addEventListener('click', syncAreaFromStep2);
document.getElementById('btnSyncQ4').addEventListener('click', syncQallowFromStep3);
document.getElementById('btnSave4').addEventListener('click', () => saveStep4(true));
document.getElementById('btnSave5').addEventListener('click', () => saveStep5(true));
document.getElementById('btnSave6').addEventListener('click', () => saveStep6(true));
document.getElementById('btnSave7').addEventListener('click', () => saveStep7(true));
document.getElementById('btnSave8').addEventListener('click', () => saveStep8(true));

['stationId', 'idfK', 'idfTheta', 'idfN', 'idfX', 'areaHa', 'cPreLo', 'cPreHi', 'cPostLo', 'cPostHi']
  .forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      if (currentStep === 2) recalcStep2();
      if (currentStep === 3) recalcStep3();
      if (currentStep === 4) recalcStep4();
    });
  });

['landUse', 'catchHa3', 'pondAreaM2', 'qAllow'].forEach((id) => {
  document.getElementById(id).addEventListener('input', () => {
    if (currentStep === 3) recalcStep3();
    if (currentStep === 5) recalcStep5();
  });
  document.getElementById(id).addEventListener('change', () => {
    if (currentStep === 3) recalcStep3();
    if (currentStep === 5) recalcStep5();
  });
});

document.getElementById('qAllow4').addEventListener('input', () => {
  if (currentStep === 4) recalcStep4();
});

['baseElev5', 'pondShape5'].forEach((id) => {
  document.getElementById(id).addEventListener('input', () => {
    if (currentStep === 5) recalcStep5();
  });
});

['orificeType7', 'orificeB7', 'orificeH7', 'orificeCo7', 'orificeHc7', 'invert7', 'dt7']
  .forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      if (currentStep === 7) recalcStep7();
      if (currentStep === 8) recalcStep8();
    });
  });

['routeAri8', 'routeMult8'].forEach((id) => {
  document.getElementById(id).addEventListener('change', () => {
    syncRouteQiFromSteps(true);
    if (currentStep === 8) recalcStep8();
  });
});

['qi8', 'qAllow8', 'tcRoute8', 'maxElev8', 'drainMin8'].forEach((id) => {
  document.getElementById(id).addEventListener('input', () => {
    if (currentStep === 8) recalcStep8();
  });
});

loadSavedStep1();
loadSavedStep2();
loadSavedStep3();
loadSavedStep4();
loadSavedStep5();
loadSavedStep7();
loadSavedStep8();

const hash = location.hash.replace('#', '');
if (hash === 'step2') goToStep(2);
else if (hash === 'step3') goToStep(3);
else if (hash === 'step4') goToStep(4);
else if (hash === 'step5') goToStep(5);
else if (hash === 'step6') goToStep(6);
else if (hash === 'step7') goToStep(7);
else if (hash === 'step8') goToStep(8);
else goToStep(1);
