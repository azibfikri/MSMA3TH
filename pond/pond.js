/* Pond Routing — Step 1: time of concentration (MSMA overland + channel) */

const STORAGE_KEY = 'msma-pond-step1';

const EXAMPLE = {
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

function overlandTo(nStar, Lo, SoPct) {
  if (!(nStar > 0 && Lo > 0 && SoPct > 0)) return NaN;
  return 107 * nStar * Math.pow(Lo, 1 / 3) / Math.pow(SoPct, 1 / 5);
}

function channelTd(n, L, R, Sd) {
  if (!(n > 0 && L > 0 && R > 0 && Sd > 0)) return NaN;
  return n * L / (60 * Math.pow(R, 2 / 3) * Math.sqrt(Sd));
}

function fmt(v, d = 3) {
  return Number.isFinite(v) ? v.toFixed(d) : '—';
}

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
      // text + inputmode avoids HTML number-input float display noise
      input.type = 'text';
      if (kind === 'number') {
        input.inputMode = 'decimal';
        input.autocomplete = 'off';
      }
      input.value = val === '' || val == null ? '' : String(val);
      input.addEventListener('input', () => recalc());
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
    recalc();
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

function recalc() {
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

function save() {
  const state = recalc();
  const payload = {
    savedAt: new Date().toISOString(),
    pre: rowsFromTable('tablePre'),
    post: rowsFromTable('tablePost'),
    governingPreTcMin: state.governingPreTcMin,
    governingPostTcMin: state.governingPostTcMin,
    governingPreReach: state.governingPreReach,
    governingPostReach: state.governingPostReach
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  document.getElementById('msg').textContent = 'Step 1 saved on this device.';
}

function loadSavedOrExample() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.pre?.length || data.post?.length) {
        fillTable('tablePre', data.pre?.length ? data.pre : [emptyRow('AB')], 'pre');
        fillTable('tablePost', data.post?.length ? data.post : [emptyRow('AB')], 'post');
        document.getElementById('msg').textContent = 'Restored last save.';
        recalc();
        return;
      }
    }
  } catch (_) { /* ignore */ }
  loadExample(false);
}

function loadExample(announce = true) {
  fillTable('tablePre', EXAMPLE.pre, 'pre');
  fillTable('tablePost', EXAMPLE.post, 'post');
  recalc();
  if (announce) document.getElementById('msg').textContent = 'Loaded Aiza workbook example.';
}

function clearRows() {
  fillTable('tablePre', [emptyRow('AB')], 'pre');
  fillTable('tablePost', [emptyRow('AB')], 'post');
  recalc();
  document.getElementById('msg').textContent = 'Cleared.';
}

document.getElementById('btnExample').addEventListener('click', () => loadExample(true));
document.getElementById('btnClear').addEventListener('click', clearRows);
document.getElementById('btnSave').addEventListener('click', save);
document.getElementById('addPre').addEventListener('click', () => {
  buildRow(document.querySelector('#tablePre tbody'), emptyRow(''), 'pre');
  recalc();
});
document.getElementById('addPost').addEventListener('click', () => {
  buildRow(document.querySelector('#tablePost tbody'), emptyRow(''), 'post');
  recalc();
});

loadSavedOrExample();
