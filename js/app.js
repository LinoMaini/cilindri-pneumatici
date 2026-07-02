// Collante DOM ↔ stato ↔ calcoli: unico file che tocca il DOM.

const $ = (id) => document.getElementById(id);

const state = {
  rows: [],
  uid: 0,
  focusRowId: null,
  sort: { key: null, dir: 1 },
  selected: new Set(),
  expandedNotes: new Set(),
  filter: '',
  undoStack: [], redoStack: [],
  dragId: null,
  projects: { activeId: null, list: {} },
};

const fmt = (v, d = 2) =>
  (isFinite(v) ? v : 0).toLocaleString('it-IT', {
    minimumFractionDigits: d, maximumFractionDigits: d,
  });
const num = (id) => parseFloat($(id).value) || 0;

const ENV_FIELDS = {
  hours: 'hours', se7: 'se7', pmin: 'pmin', pmax: 'pmax',
  dp: 'dp', daysPerYear: 'days', vmax: 'vmax', boreMax: 'boreMax',
  sconto: 'sconto',
};
// Campi che ricadono sul default quando lasciati a 0; gli altri restano a 0
// così la validazione può segnalarli (es. p max o ore mancanti).
const ENV_FALLBACK = new Set(['daysPerYear', 'vmax', 'boreMax']);

function getEnv() {
  const env = { compressorMargin: DEFAULTS.compressorMargin };
  for (const key in ENV_FIELDS) {
    const v = num(ENV_FIELDS[key]);
    env[key] = (v === 0 && ENV_FALLBACK.has(key)) ? DEFAULTS[key] : v;
  }
  return env;
}
function setEnv(env) {
  if (!env) return;
  for (const key in ENV_FIELDS) {
    const id = ENV_FIELDS[key];
    if (env[key] != null) $(id).value = env[key];
  }
}

// Progetti
function activeProject() {
  return state.projects.list[state.projects.activeId];
}
function setActiveProject(id) {
  const p = state.projects.list[id];
  if (!p) return;
  state.projects.activeId = id;
  state.rows = p.rows;
  state.rows.forEach(r => {
    if (!r.id) r.id = ++state.uid;
    // Righe salvate prima dell'introduzione dei tubi: nessun tubo (lunghezza 0).
    if (!(r.tubeId > 0))   r.tubeId = DEF_TUBE_ID;
    if (r.tubeLen == null) r.tubeLen = 0;
    // Righe salvate prima del tipo di effetto: doppio effetto come prima.
    if (r.act !== 1)       r.act = DEF_ACT;
  });
  state.uid = Math.max(state.uid, ...state.rows.map(r => r.id || 0), 0);
  if (p.env) setEnv(p.env);
  state.selected.clear();
  state.expandedNotes.clear();
  state.undoStack = []; state.redoStack = [];
  updateProjectUI();
  render();
}
function updateProjectUI() {
  const sel = $('projectSelect');
  sel.innerHTML = '';
  for (const id of Object.keys(state.projects.list)) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = state.projects.list[id].name;
    if (id === state.projects.activeId) o.selected = true;
    sel.appendChild(o);
  }
  const pn = $('printProjectName');
  if (pn) pn.textContent = activeProject() ? activeProject().name : '';
}
function newProject() {
  const n = Object.keys(state.projects.list).length + 1;
  const name = prompt('Nome del nuovo progetto:', `Progetto ${n}`);
  if (!name) return;
  const id = newProjectId();
  state.projects.list[id] = { id, name: name.trim(), rows: [], env: null };
  setActiveProject(id);
  scheduleSave();
}
function renameProject() {
  const p = activeProject();
  if (!p) return;
  const name = prompt('Rinomina progetto:', p.name);
  if (!name) return;
  p.name = name.trim();
  updateProjectUI();
  scheduleSave();
}
function duplicateProject() {
  const p = activeProject();
  if (!p) return;
  const id = newProjectId();
  state.projects.list[id] = {
    id, name: p.name + ' (copia)',
    rows: JSON.parse(JSON.stringify(p.rows)),
    env: p.env ? { ...p.env } : null,
  };
  setActiveProject(id);
  scheduleSave();
}
function deleteProject() {
  const p = activeProject();
  if (!p) return;
  if (Object.keys(state.projects.list).length <= 1) {
    alert('Non puoi eliminare l\'unico progetto rimasto.\nCrea prima un altro progetto.');
    return;
  }
  if (!confirm(`Eliminare il progetto "${p.name}"?`)) return;
  delete state.projects.list[state.projects.activeId];
  setActiveProject(Object.keys(state.projects.list)[0]);
  scheduleSave();
}

// Persistenza
let saveTimer = null;
function syncEnv() {
  const p = activeProject();
  if (p) p.env = getEnv();
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    syncEnv();
    saveProjects(state.projects);
    flashSaved();
  }, 300);
}
function flashSaved() {
  const el = $('savedFlag');
  if (!el) return;
  el.classList.add('show');
  clearTimeout(flashSaved._t);
  flashSaved._t = setTimeout(() => el.classList.remove('show'), 900);
}

// Ordinamento e filtro
function getSorters(env) {
  return {
    name:  r => (r.name || '').toLowerCase(),
    bore:  r => r.bore,
    rod:   r => r.rod,
    act:   r => r.act || DEF_ACT,
    corsa: r => r.corsa,
    cpm:   r => r.cpm,
    p:     r => r.p,
    kwh:   r => r.kwh,
    tubeId:  r => r.tubeId || 0,
    tubeLen: r => r.tubeLen || 0,
    loadN: r => r.loadN || 0,
    force: r => forcePush_N(r.bore, r.p),
    pcomp: r => { const c = requiredCompressorPressure(r.bore, r.loadN, env); return c ? c.pMin : -1; },
    vel:   r => stemVelocity_m_s(r),
    air:   r => rowAirPerCycle_Nl(r),
    cost:  r => dayCost(r, env),
    price: r => { const pr = cylinderPrice(r.bore, r.corsa, env.sconto); return pr ? pr.net : -1; },
  };
}
function onSortClick(key) {
  if (state.sort.key === key) {
    if (state.sort.dir === 1)       state.sort.dir = -1;
    else if (state.sort.dir === -1) { state.sort.key = null; state.sort.dir = 1; }
  } else {
    state.sort = { key, dir: 1 };
  }
  render();
}
function getFilteredRows() {
  const f = state.filter.trim().toLowerCase();
  if (!f) return state.rows;
  return state.rows.filter(r => (r.name || '').toLowerCase().includes(f));
}
function visibleRows() {
  let arr = getFilteredRows();
  if (state.sort.key) {
    const sorter = getSorters(getEnv())[state.sort.key];
    if (sorter) {
      const dir = state.sort.dir;
      arr = [...arr].sort((a, b) => {
        const va = sorter(a), vb = sorter(b);
        if (va < vb) return -1 * dir;
        if (va > vb) return  1 * dir;
        return 0;
      });
    }
  }
  return arr;
}
function updateSortIndicators() {
  document.querySelectorAll('thead th[data-sort]').forEach(th => {
    th.classList.remove('sort-asc', 'sort-desc');
    if (th.dataset.sort === state.sort.key && state.sort.dir) {
      th.classList.add(state.sort.dir > 0 ? 'sort-asc' : 'sort-desc');
    }
  });
}
function updateFilterCount() {
  const el = $('filterCount');
  const total = state.rows.length;
  const shown = getFilteredRows().length;
  if (state.filter && shown !== total) {
    el.textContent = `${shown} di ${total}`;
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

// Annulla / ripeti (snapshot delle righe)
function snapshot() { return JSON.stringify(state.rows); }
function restore(s) {
  const arr = JSON.parse(s);
  state.rows.length = 0;
  for (const r of arr) {
    state.rows.push(r);
    state.uid = Math.max(state.uid, r.id || 0);
  }
  state.selected.clear();
}
function pushUndo() {
  state.undoStack.push(snapshot());
  if (state.undoStack.length > 50) state.undoStack.shift();
  state.redoStack = [];
  updateUndoButtons();
}
function undo() {
  if (!state.undoStack.length) return;
  state.redoStack.push(snapshot());
  restore(state.undoStack.pop());
  render(); scheduleSave(); updateUndoButtons();
}
function redo() {
  if (!state.redoStack.length) return;
  state.undoStack.push(snapshot());
  restore(state.redoStack.pop());
  render(); scheduleSave(); updateUndoButtons();
}
function updateUndoButtons() {
  $('btnUndo').disabled = !state.undoStack.length;
  $('btnRedo').disabled = !state.redoStack.length;
}

// Selezione multipla
function updateSelectionUI() {
  const n = state.selected.size;
  const bar = $('selectionBar');
  if (n) { bar.hidden = false; $('selCount').textContent = n; }
  else bar.hidden = true;

  document.querySelectorAll('tr[data-id] .row-check').forEach(cb => {
    const id = parseInt(cb.closest('tr').dataset.id);
    cb.checked = state.selected.has(id);
  });

  const master = $('selectAll');
  const visIds = visibleRows().map(r => r.id);
  const selectedVisible = visIds.filter(id => state.selected.has(id)).length;
  master.checked       = visIds.length > 0 && selectedVisible === visIds.length;
  master.indeterminate = selectedVisible > 0 && selectedVisible < visIds.length;
}
function selectAllVisible(on) {
  const ids = visibleRows().map(r => r.id);
  for (const id of ids) {
    if (on) state.selected.add(id);
    else state.selected.delete(id);
  }
  updateSelectionUI();
}
function clearSelection() {
  state.selected.clear();
  updateSelectionUI();
}
function selectionDelete() {
  if (!state.selected.size) return;
  if (!confirm(`Eliminare ${state.selected.size} righe?`)) return;
  pushUndo();
  for (let i = state.rows.length - 1; i >= 0; i--) {
    if (state.selected.has(state.rows[i].id)) state.rows.splice(i, 1);
  }
  clearSelection();
  render();
  scheduleSave();
}
function selectionDuplicate() {
  if (!state.selected.size) return;
  pushUndo();
  const sel = state.rows.filter(r => state.selected.has(r.id));
  const newIds = [];
  for (const r of sel) {
    const copy = { ...r, id: ++state.uid, name: r.name + ' (copia)' };
    state.rows.push(copy);
    newIds.push(copy.id);
  }
  state.selected = new Set(newIds);
  render(); scheduleSave();
}
function selectionExport() {
  const sel = state.rows.filter(r => state.selected.has(r.id));
  if (!sel.length) return;
  downloadCSV(sel, getEnv(), `cilindri-selezione-${new Date().toISOString().slice(0,10)}.csv`);
}

// Trascinamento righe
function moveRow(draggedId, targetId, after) {
  if (draggedId === targetId) return;
  pushUndo();
  const arr = state.rows;
  const fromIdx = arr.findIndex(r => r.id === draggedId);
  if (fromIdx < 0) return;
  const [moved] = arr.splice(fromIdx, 1);
  const newToIdx = arr.findIndex(r => r.id === targetId);
  arr.splice(newToIdx + (after ? 1 : 0), 0, moved);
  render(); scheduleSave();
}

// Note
function toggleNotes(id) {
  if (state.expandedNotes.has(id)) state.expandedNotes.delete(id);
  else state.expandedNotes.add(id);
  render();
}
function buildNotesRow(r) {
  const tr = document.createElement('tr');
  tr.className = 'notes-row';
  tr.dataset.notesFor = r.id;
  const td = document.createElement('td');
  td.colSpan = 100; // copre tutte le colonne a prescindere dal loro numero
  const div = document.createElement('div');
  div.className = 'notes-edit';
  const label = document.createElement('div');
  label.className = 'notes-label';
  label.innerHTML = `Note per <b>${escapeHtml(r.name || 'cilindro')}</b>`;
  const ta = document.createElement('textarea');
  ta.placeholder = 'Note libere (riportate nell\'export CSV)…';
  ta.value = r.notes || '';
  ta.addEventListener('input', () => { r.notes = ta.value; scheduleSave(); });
  div.appendChild(label);
  div.appendChild(ta);
  td.appendChild(div);
  tr.appendChild(td);
  return tr;
}

// Costruzione riga
function buildRowEl(r, idx) {
  const tr = document.createElement('tr');
  tr.dataset.id = r.id;
  const canDrag = !state.sort.key && !state.filter;
  tr.draggable = canDrag;

  const hasNotes = !!(r.notes && r.notes.trim());

  tr.innerHTML = `
    <td class="col-check"><input type="checkbox" class="row-check"></td>
    <td class="idx" title="${canDrag ? 'Trascina per riordinare' : 'Riordino disattivato (ordinamento o filtro attivi)'}">
      <span class="idx-num">${idx + 1}</span>
      <span class="status" data-status></span>
    </td>
    <td><input class="name" value="${escapeHtml(r.name)}" data-k="name" placeholder="Utilizzo…"></td>
    <td><select data-k="bore">${STD_BORES.map(b => `<option ${b == r.bore ? 'selected' : ''}>${b}</option>`).join('')}</select></td>
    <td><select data-k="rod"></select></td>
    <td><select data-k="act">${Object.entries(ACT_TYPES).map(([v, l]) =>
      `<option value="${v}" ${v == r.act ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
    <td><input class="num" type="number" step="5" min="0" value="${r.corsa}" data-k="corsa"></td>
    <td><input class="num" type="number" step="1"   min="0" value="${r.cpm}"   data-k="cpm"></td>
    <td><input class="num" type="number" step="0.5" min="0" value="${r.p}"     data-k="p"></td>
    <td><input class="num" type="number" step="0.01" min="0" value="${r.kwh}"  data-k="kwh"></td>
    <td><select data-k="tubeId">${STD_TUBES.map(t =>
      `<option value="${t.id}" ${Math.abs(t.id - (r.tubeId ?? DEF_TUBE_ID)) < 0.01 ? 'selected' : ''} title="Tubo Ø esterno ${t.od} mm">${String(t.id).replace('.', ',')}</option>`).join('')}</select></td>
    <td><input class="num" type="number" step="0.5" min="0" value="${r.tubeLen ?? 0}" data-k="tubeLen" placeholder="m"></td>
    <td><input class="num" type="number" step="1" min="0" value="${r.loadN ?? 0}" data-k="loadN" placeholder="N"></td>
    <td class="calc num out-start"><span class="c-force-push">—</span><span class="sep">/</span><span class="c-force-pull">—</span><span class="u">N</span></td>
    <td class="calc num c-comp-cell"><span class="c-comp-min">—</span><span class="sep">/</span><span class="c-comp-opt">—</span><span class="u">bar</span></td>
    <td class="calc num"><span class="c-vel">—</span><span class="u">m/s</span></td>
    <td class="calc num"><span class="c-air">—</span><span class="u">Nl</span></td>
    <td class="calc num"><span class="c-cost">—</span><span class="u">€/g</span></td>
    <td class="calc num"><span class="c-hours">—</span><span class="u">h/anno</span></td>
    <td class="calc num c-price-cell"><span class="c-price">—</span><span class="u">€</span></td>
    <td class="reco c-reco">—</td>
    <td class="row-actions">
      <button class="notes-btn${hasNotes ? ' has-notes' : ''}" title="Note" aria-label="Note del cilindro">✎</button>
      <button class="dup" title="Duplica" aria-label="Duplica il cilindro">⎘</button>
      <button class="del" title="Elimina" aria-label="Elimina il cilindro">×</button>
    </td>`;

  tr.addEventListener('focusin', () => { state.focusRowId = r.id; });

  // Checkbox selezione
  const cb = tr.querySelector('.row-check');
  cb.checked = state.selected.has(r.id);
  cb.addEventListener('change', () => {
    if (cb.checked) state.selected.add(r.id);
    else state.selected.delete(r.id);
    updateSelectionUI();
  });

  // Input/select cella
  tr.querySelectorAll('input[data-k],select[data-k]').forEach(el => {
    el.addEventListener('input', () => {
      const k = el.dataset.k;
      r[k] = (k === 'name') ? el.value : parseFloat(el.value);
      if (k === 'bore') refreshRods(tr, r, true);
      compute();
      scheduleSave();
    });
    el.addEventListener('keydown', e => onCellKeydown(e, tr));
  });

  // Azioni riga
  tr.querySelector('.del').addEventListener('click', () => { pushUndo(); removeRow(r.id); });
  tr.querySelector('.dup').addEventListener('click', () => { pushUndo(); duplicateRow(r.id); });
  tr.querySelector('.notes-btn').addEventListener('click', () => toggleNotes(r.id));

  // Drag & drop
  tr.addEventListener('dragstart', e => {
    if (!canDrag) { e.preventDefault(); return; }
    state.dragId = r.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(r.id));
    tr.classList.add('dragging');
  });
  tr.addEventListener('dragend', () => {
    tr.classList.remove('dragging');
    document.querySelectorAll('tr.drag-over-top, tr.drag-over-bottom')
      .forEach(t => t.classList.remove('drag-over-top', 'drag-over-bottom'));
    state.dragId = null;
  });
  tr.addEventListener('dragover', e => {
    if (state.dragId == null || state.dragId === r.id) return;
    e.preventDefault();
    const rect = tr.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    tr.classList.toggle('drag-over-top', !after);
    tr.classList.toggle('drag-over-bottom', after);
  });
  tr.addEventListener('dragleave', () => {
    tr.classList.remove('drag-over-top', 'drag-over-bottom');
  });
  tr.addEventListener('drop', e => {
    e.preventDefault();
    const draggedId = state.dragId || parseInt(e.dataTransfer.getData('text/plain'));
    const after = tr.classList.contains('drag-over-bottom');
    tr.classList.remove('drag-over-top', 'drag-over-bottom');
    moveRow(draggedId, r.id, after);
  });

  refreshRods(tr, r, false);
  return tr;
}

function onCellKeydown(e, tr) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
  const k = e.target.dataset.k;
  if (!k) return;
  const dir = e.key === 'ArrowUp' ? -1 : 1;
  let target = tr;
  do {
    target = dir > 0 ? target.nextElementSibling : target.previousElementSibling;
  } while (target && target.classList.contains('notes-row'));
  if (target) {
    const f = target.querySelector(`[data-k="${k}"]`);
    if (f) { f.focus(); if (f.select) f.select(); e.preventDefault(); }
  }
}

function refreshRods(tr, r, boreChanged) {
  const sel = tr.querySelector('select[data-k="rod"]');
  const opts = STD_BORES.filter(d => d < r.bore);
  if (boreChanged || !opts.includes(r.rod)) {
    let candidate = DEF_ROD[r.bore] ?? opts[opts.length - 1] ?? Math.round(r.bore / 2);
    r.rod = Math.min(candidate, r.bore - 1);
  }
  sel.innerHTML = opts.map(d => `<option ${d == r.rod ? 'selected' : ''}>${d}</option>`).join('');
}

// Calcolo e rendering
function compute() {
  const env = getEnv();
  const envIssues = validateEnv(env);
  renderEnvIssues(envIssues);

  let totAir = 0, totCost = 0, totPrice = 0;
  let recoSave = 0, errorRows = 0, warnRows = 0;
  // Ore di utilizzo/anno: derivate dai parametri impianto (ore/giorno × giorni/anno).
  const hoursYear = env.hours * env.daysPerYear;
  const issueEntries = envIssues.map(i => ({
    scope: 'env', field: i.field, severity: i.severity, msg: i.msg,
  }));

  state.rows.forEach(r => {
    const tr = document.querySelector(`tr[data-id="${r.id}"]:not(.notes-row)`);
    if (!tr) return;

    const issues  = validateRow(r, env);
    const byField = issuesByField(issues);
    const sev     = severityOf(issues);

    for (const i of issues) {
      issueEntries.push({
        scope: 'row', rowId: r.id, name: r.name,
        field: i.field, severity: i.severity, msg: i.msg,
      });
    }

    tr.classList.toggle('row-error', sev === 'error');
    tr.classList.toggle('row-warn',  sev === 'warn' && sev !== 'error');

    const status = tr.querySelector('[data-status]');
    if (sev === 'error') {
      status.textContent = '!';
      status.className = 'status status-error';
      status.title = issues.filter(i => i.severity === 'error').map(i => i.msg).join('\n');
      errorRows++;
    } else if (sev === 'warn') {
      status.textContent = '!';
      status.className = 'status status-warn';
      status.title = issues.filter(i => i.severity === 'warn').map(i => i.msg).join('\n');
      warnRows++;
    } else {
      status.textContent = '';
      status.className = 'status';
      status.title = '';
    }

    ['name','bore','rod','act','corsa','cpm','p','kwh','tubeId','tubeLen'].forEach(field => {
      const el = tr.querySelector(`[data-k="${field}"]`);
      if (!el) return;
      el.classList.remove('cell-error', 'cell-warn');
      const list = byField[field];
      if (list) {
        const s = severityOf(list);
        el.classList.add(s === 'error' ? 'cell-error' : 'cell-warn');
        el.title = list.map(i => i.msg).join('\n');
      } else {
        el.title = '';
      }
    });

    const Fpush   = forcePush_N(r.bore, r.p);
    const Fpull   = forcePull_N(r.bore, r.rod, r.p);
    const airCyl  = airPerCycle_Nl(r.bore, r.rod, r.corsa, r.p, r.act);
    const airTube = tubeAirPerCycle_Nl(r.tubeId, r.tubeLen, r.p);
    const air     = airCyl + airTube;
    const cost    = dayCost(r, env);
    const v     = stemVelocity_m_s(r);

    tr.querySelector('.c-force-push').textContent = fmt(Fpush, 0);
    tr.querySelector('.c-force-pull').textContent = fmt(Fpull, 0);

    // Compressore richiesto dalla spinta desiderata [N]
    const comp     = requiredCompressorPressure(r.bore, r.loadN, env);
    const compCell = tr.querySelector('.c-comp-cell');
    const cMin     = tr.querySelector('.c-comp-min');
    const cOpt     = tr.querySelector('.c-comp-opt');
    if (comp) {
      cMin.textContent = fmt(comp.pMin, 1);
      cOpt.textContent = fmt(comp.pOpt, 1);
      compCell.classList.remove('empty-comp');
      compCell.classList.toggle('over', !comp.feasible);
      compCell.title = comp.feasible
        ? `Per spingere ${fmt(r.loadN, 0)} N con Ø${r.bore}: linea minima ${fmt(comp.pMin, 1)} bar, ottimale ${fmt(comp.pOpt, 1)} bar (margine perdite reali).`
        : `Servono ${fmt(comp.pMin, 1)} bar di linea ma la p max è ${fmt(env.pmax, 1)} bar: aumentare l'alesaggio o la pressione massima.`;
    } else {
      cMin.textContent = '—';
      cOpt.textContent = '';
      compCell.classList.add('empty-comp');
      compCell.classList.remove('over');
      compCell.title = 'Inserisci la spinta richiesta [N] per calcolare il compressore necessario.';
    }
    tr.querySelector('.c-vel').textContent  = fmt(v, 2);
    const airEl = tr.querySelector('.c-air');
    airEl.textContent = fmt(air, 2);
    airEl.parentElement.title = (airTube > 0
      ? `Cilindro ${fmt(airCyl, 2)} Nl + tubi ${fmt(airTube, 2)} Nl (2 linee da ${fmt(r.tubeLen, 1)} m, Ø int. ${fmt(r.tubeId, 1)} mm)`
      : 'Solo cilindro: nessun tubo impostato (lunghezza 0)')
      + ` · effetto ${(ACT_TYPES[r.act] || ACT_TYPES[DEF_ACT]).toLowerCase()}`;
    tr.querySelector('.c-cost').textContent = fmt(cost, 2);

    tr.querySelector('.c-hours').textContent = fmt(hoursYear, 0);
    const priceCell = tr.querySelector('.c-price');
    const priceInfo = cylinderPrice(r.bore, r.corsa, env.sconto);
    if (priceInfo) {
      totPrice += priceInfo.net;
      priceCell.textContent = (priceInfo.estimated ? '~' : '') + fmt(priceInfo.net, 2);
      priceCell.parentElement.classList.toggle('estimated', priceInfo.estimated);
      priceCell.parentElement.title = env.sconto > 0
        ? `Listino ${fmt(priceInfo.list, 2)} € · sconto ${fmt(env.sconto, 0)} % · netto ${fmt(priceInfo.net, 2)} €`
          + (priceInfo.estimated ? '\nStima online (mini cilindro ISO 6432)' : '')
        : (priceInfo.estimated ? 'Stima online (mini cilindro ISO 6432)' : 'Prezzo di listino fornitore');
    } else {
      priceCell.textContent = '—';
      priceCell.parentElement.classList.remove('estimated');
      priceCell.parentElement.title = 'Alesaggio/corsa non a listino';
    }

    totAir  += airPerDay_Nm3(r, env);
    totCost += cost;

    renderRecoCell(tr.querySelector('.c-reco'), r, env, cost, (save) => { recoSave += save; });
  });

  $('totAir').innerHTML  = `${fmt(totAir, 2)} <span class="u">Nm³</span>`;
  $('totCost').innerHTML = `${fmt(totCost, 2)} <span class="u">€</span>`;
  $('totYear').innerHTML = `${fmt(totCost * env.daysPerYear, 0)} <span class="u">€</span>`;
  $('totPrice').innerHTML = `${fmt(totPrice, 2)} <span class="u">€</span>`;
  $('totSave').innerHTML = `${fmt(recoSave * env.daysPerYear, 0)} <span class="u">€</span>`;

  renderCompressor(totAir, env);
  buildBreakdownChart(state.rows, env, $('breakdown'), jumpToRow);

  // Badge globale
  const envErr  = envIssues.filter(i => i.severity === 'error').length;
  const envWarn = envIssues.filter(i => i.severity === 'warn').length;
  const badge = $('statusBadge');
  if (envErr) {
    badge.className = 'status-badge bad';
    badge.textContent = `Parametri non validi (${envErr})`;
  } else if (errorRows) {
    badge.className = 'status-badge bad';
    badge.textContent = `${errorRows} riga/righe con errore`;
  } else if (warnRows || envWarn) {
    badge.className = 'status-badge warn';
    badge.textContent = `${warnRows + envWarn} avviso/i`;
  } else if (state.rows.length) {
    badge.className = 'status-badge ok';
    badge.textContent = `${state.rows.length} cilindri OK`;
  } else {
    badge.className = 'status-badge';
    badge.textContent = 'Nessun cilindro';
  }

  renderIssues(issueEntries);
}

// Etichette leggibili dei parametri d'impianto (per il pannello problemi).
const ENV_LABELS = {
  hours:   'Ore lavoro / giorno',
  se7:     'Energia spec. @ 7 bar',
  pmin:    'Pressione min. utile',
  pmax:    'Pressione max. linea',
  dp:      'Δp tubazioni',
  days:    'Giorni lavorativi / anno',
  vmax:    'Vel. stelo max',
  boreMax: 'Ø max ottimizzazione',
  sconto:  'Sconto prezzo cilindro',
};

// Etichette leggibili delle colonne riga.
const ROW_FIELD_LABELS = {
  name: 'Utilizzo', bore: 'Alesaggio', rod: 'Stelo', act: 'Effetto', corsa: 'Corsa',
  cpm: 'Cicli/min', p: 'Pressione', kwh: 'Costo energia', loadN: 'Spinta richiesta',
  tubeId: 'Tubo Ø interno', tubeLen: 'Lunghezza tubo',
};

function renderIssues(entries) {
  const panel = $('issuesPanel');
  const list  = $('issuesList');
  if (!panel || !list) return;

  list.innerHTML = '';
  if (!entries.length) { panel.hidden = true; return; }

  const order = { error: 0, warn: 1 };
  entries.sort((a, b) => order[a.severity] - order[b.severity]);

  const nErr = entries.filter(e => e.severity === 'error').length;
  const nWarn = entries.length - nErr;
  $('issuesCount').textContent =
    [nErr ? `${nErr} error${nErr > 1 ? 'i' : 'e'}` : '', nWarn ? `${nWarn} avvis${nWarn > 1 ? 'i' : 'o'}` : '']
      .filter(Boolean).join(' · ');

  for (const e of entries) {
    const where = e.scope === 'env'
      ? (ENV_LABELS[e.field] || e.field)
      : `${e.name || 'Cilindro'} · ${ROW_FIELD_LABELS[e.field] || e.field}`;

    const li = document.createElement('li');
    li.className = 'issue issue-' + e.severity;
    li.innerHTML = `
      <span class="issue-sev">${e.severity === 'error' ? 'Errore' : 'Avviso'}</span>
      <span class="issue-where">${escapeHtml(where)}</span>
      <span class="issue-msg">${escapeHtml(e.msg)}</span>`;
    li.addEventListener('click', () => {
      if (e.scope === 'env') focusEnvField(e.field);
      else jumpToCell(e.rowId, e.field);
    });
    list.appendChild(li);
  }
  panel.hidden = false;
}

function focusEnvField(field) {
  const input = $(field);
  if (!input) return;
  input.scrollIntoView({ behavior: 'smooth', block: 'center' });
  input.focus();
  if (input.select) input.select();
}

function jumpToCell(rowId, field) {
  // Se la riga è nascosta dal filtro, azzera il filtro e ricostruisci.
  if (!document.querySelector(`tr[data-id="${rowId}"]:not(.notes-row)`)) {
    state.filter = '';
    $('filterInput').value = '';
    render();
  }
  const tr = document.querySelector(`tr[data-id="${rowId}"]:not(.notes-row)`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  tr.classList.remove('flash');
  void tr.offsetWidth;
  tr.classList.add('flash');
  const f = tr.querySelector(`[data-k="${field}"]`) || tr.querySelector('[data-k="name"]');
  if (f) { f.focus(); if (f.select) f.select(); }
}

function renderEnvIssues(issues) {
  document.querySelectorAll('[data-env]').forEach(f => {
    f.classList.remove('field-error', 'field-warn');
    const err = f.querySelector('.field-err');
    if (err) err.textContent = '';
  });
  const byField = {};
  for (const i of issues) (byField[i.field] ||= []).push(i);
  for (const field in byField) {
    const f = document.querySelector(`[data-env="${field}"]`);
    if (!f) continue;
    const sev = byField[field].some(i => i.severity === 'error') ? 'error' : 'warn';
    f.classList.add(sev === 'error' ? 'field-error' : 'field-warn');
    const err = f.querySelector('.field-err');
    if (err) err.textContent = byField[field].map(i => i.msg).join(' · ');
  }
}

function renderRecoCell(cell, r, env, cost, onSave) {
  cell.innerHTML = '';
  const top = recommendTopN(r, env, 3);
  const best = top[0];
  const chart = buildBoreChart(r, env, (D, p) => {
    pushUndo();
    r.bore = D; r.rod = DEF_ROD[D]; r.p = parseFloat(p.toFixed(1));
    render(); scheduleSave();
  });

  if (!best) { cell.innerHTML = '<span class="keep">—</span>'; return; }

  const head = document.createElement('div');
  head.className = 'reco-head';
  if (best.bore !== r.bore) {
    const save = cost - best.cost;
    onSave(save);
    head.innerHTML = `
      <span class="ok">Ø <b>${best.bore}</b> @ ${fmt(best.p, 1)} bar</span>
      <span class="save">−${fmt(save, 2)} €/g · ${fmt(save / cost * 100, 0)} %</span>`;
    const btn = document.createElement('button');
    btn.textContent = 'Applica';
    btn.onclick = () => {
      pushUndo();
      r.bore = best.bore; r.rod = DEF_ROD[best.bore]; r.p = parseFloat(best.p.toFixed(1));
      render(); scheduleSave();
    };
    head.appendChild(btn);
  } else {
    head.innerHTML = `<span class="keep">Configurazione già ottimale</span>`;
  }
  cell.appendChild(head);
  if (chart) cell.appendChild(chart);
}

function renderCompressor(totAir, env) {
  const c = compressorSize(totAir, env);
  $('compFlow').textContent   = fmt(c.flow_Nm3_h, 1);
  $('compKw').textContent     = fmt(c.kW, 2);
  $('compKwSafe').textContent = fmt(c.kW_margin, 2);
}

// Rendering
function render() {
  const tb = $('rows');
  tb.innerHTML = '';
  const ordered = visibleRows();
  ordered.forEach((r, i) => {
    tb.appendChild(buildRowEl(r, i));
    if (state.expandedNotes.has(r.id)) tb.appendChild(buildNotesRow(r));
  });
  updateSortIndicators();
  updateFilterCount();
  updateSelectionUI();
  updateUndoButtons();
  compute();
}

// Operazioni sulle righe
function addRow() {
  pushUndo();
  state.rows.push({
    id: ++state.uid,
    name: 'Cilindro ' + (state.rows.length + 1),
    bore: 32, rod: 12, corsa: 100, cpm: 20, p: 6, kwh: 0.18, loadN: 0,
    act: DEF_ACT, tubeId: DEF_TUBE_ID, tubeLen: DEF_TUBE_LEN, notes: '',
  });
  render(); scheduleSave();
}
function removeRow(id) {
  const idx = state.rows.findIndex(x => x.id === id);
  if (idx < 0) return;
  state.rows.splice(idx, 1);
  state.selected.delete(id);
  state.expandedNotes.delete(id);
  render(); scheduleSave();
}
function duplicateRow(id) {
  const idx = state.rows.findIndex(x => x.id === id);
  if (idx < 0) return;
  const src = state.rows[idx];
  const copy = { ...src, id: ++state.uid, name: src.name + ' (copia)' };
  state.rows.splice(idx + 1, 0, copy);
  render(); scheduleSave();
}
function clearAll() {
  if (state.rows.length && !confirm('Svuotare la lista del progetto attivo?')) return;
  pushUndo();
  state.rows.length = 0;
  state.selected.clear();
  state.expandedNotes.clear();
  render(); scheduleSave();
}
function loadDemo() {
  pushUndo();
  state.rows.length = 0;
  for (const r of DEMO_ROWS) state.rows.push({ id: ++state.uid, ...r, notes: '' });
  render(); scheduleSave();
}
function importCSV(text) {
  const parsed = rowsFromCSV(text);
  if (!parsed.length) { alert('CSV vuoto o non riconosciuto.'); return; }
  const replace = state.rows.length
    ? confirm(`Importate ${parsed.length} righe. Vuoi SOSTITUIRE quelle esistenti?\n\nAnnulla = aggiungere in coda invece.`)
    : true;
  pushUndo();
  if (replace) state.rows.length = 0;
  for (const r of parsed) state.rows.push({ id: ++state.uid, ...r });
  render(); scheduleSave();
}

// Navigazione tra righe / status
function jumpToRow(rowId) {
  const tr = document.querySelector(`tr[data-id="${rowId}"]:not(.notes-row)`);
  if (!tr) return;
  tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  tr.classList.remove('flash');
  void tr.offsetWidth;
  tr.classList.add('flash');
  const f = tr.querySelector('[data-k="name"]');
  if (f) f.focus();
}
function jumpToFirstIssue() {
  const tr = document.querySelector('tr.row-error, tr.row-warn');
  if (tr) jumpToRow(parseInt(tr.dataset.id));
}



// Pop-up scorciatoie
function showHelp() {
  const m = $('helpModal');
  if (m.showModal) m.showModal();
  else m.setAttribute('open', '');
}
function closeHelp() {
  const m = $('helpModal');
  if (m.close) m.close();
  else m.removeAttribute('open');
}

// Utility
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

// Collegamento eventi UI
Object.values(ENV_FIELDS).forEach(id => {
  $(id).addEventListener('input', () => { compute(); scheduleSave(); });
});

$('btnAdd').addEventListener('click', addRow);
$('btnClear').addEventListener('click', clearAll);
$('btnExport').addEventListener('click', () => downloadCSV(state.rows, getEnv()));
$('btnPrint').addEventListener('click', () => window.print());

// Aggiorna nome progetto e data nell'intestazione di stampa (anche con Ctrl+P)
window.addEventListener('beforeprint', () => {
  const pn = $('printProjectName');
  if (pn) pn.textContent = activeProject() ? activeProject().name : '';
  const pd = $('printDate');
  if (pd) pd.textContent = new Date().toLocaleDateString('it-IT', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
});
$('btnImport').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => importCSV(String(reader.result));
  reader.readAsText(file, 'utf-8');
  e.target.value = '';
});
$('btnReset').addEventListener('click', () => {
  if (!confirm('Cancellare tutti i progetti salvati e ripartire dall\'esempio?')) return;
  clearAllStorage();
  state.projects = { activeId: null, cilUnitsMm: true, list: {} };
  state.uid = 0;
  const id = newProjectId();
  state.projects.activeId = id;
  state.projects.list[id] = { id, name: 'Progetto 1', rows: [], env: null };
  setEnv(DEFAULTS);
  setActiveProject(id);
  loadDemo();
});
$('btnHelp').addEventListener('click', showHelp);
$('btnHelpClose').addEventListener('click', closeHelp);
// Chiudi il pop-up scorciatoie cliccando sullo sfondo (backdrop)
$('helpModal').addEventListener('click', (e) => {
  if (e.target === $('helpModal')) closeHelp();
});

// Quando una card si apre, si attende la fine dell'animazione di apertura
// e poi la pagina scorre per centrarla (un solo movimento fluido).
const CARD_OPEN_MS = 440; // poco oltre la durata dell'animazione (.42s)
document.querySelectorAll('details.card').forEach(d => {
  d.addEventListener('toggle', () => {
    if (!d.open) return;
    clearTimeout(d._scrollT);
    d._scrollT = setTimeout(() => {
      d.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, CARD_OPEN_MS);
  });
});

$('btnUndo').addEventListener('click', undo);
$('btnRedo').addEventListener('click', redo);

// Progetti
$('projectSelect').addEventListener('change', (e) => setActiveProject(e.target.value));
$('btnNewProj').addEventListener('click', newProject);
$('btnRenameProj').addEventListener('click', renameProject);
$('btnDupProj').addEventListener('click', duplicateProject);
$('btnDelProj').addEventListener('click', deleteProject);

// Filtro
$('filterInput').addEventListener('input', (e) => {
  state.filter = e.target.value;
  render();
});

// Multi-selezione
$('selectAll').addEventListener('change', (e) => selectAllVisible(e.target.checked));
$('btnSelDup').addEventListener('click', selectionDuplicate);
$('btnSelExport').addEventListener('click', selectionExport);
$('btnSelDel').addEventListener('click', selectionDelete);
$('btnSelClear').addEventListener('click', clearSelection);

// Status badge click → salta alla prima riga problematica
$('statusBadge').addEventListener('click', () => {
  const badge = $('statusBadge');
  if (badge.classList.contains('bad') || badge.classList.contains('warn')) jumpToFirstIssue();
});

// Ordinamento colonne
document.querySelectorAll('thead th[data-sort]').forEach(th => {
  th.addEventListener('click', () => onSortClick(th.dataset.sort));
});

// Scorciatoie globali
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'TEXTAREA') return;
  const isMod  = e.ctrlKey || e.metaKey;
  const inFld  = ['INPUT','SELECT'].includes(e.target.tagName);

  if (isMod && e.key === 'Enter') { e.preventDefault(); addRow(); return; }
  if (isMod && (e.key === 'z' || e.key === 'Z')) {
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
    return;
  }
  if (isMod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); redo(); return; }
  if (isMod && (e.key === 'd' || e.key === 'D')) {
    if (state.focusRowId) { e.preventDefault(); pushUndo(); duplicateRow(state.focusRowId); }
    return;
  }
  if (isMod && (e.key === 'f' || e.key === 'F')) {
    e.preventDefault(); $('filterInput').focus(); $('filterInput').select();
    return;
  }
  if (isMod && (e.key === 'Delete' || e.key === 'Backspace')) {
    if (state.focusRowId) { e.preventDefault(); pushUndo(); removeRow(state.focusRowId); }
    return;
  }
  if (e.key === '?' || (e.shiftKey && e.key === '/')) {
    if (!inFld) { e.preventDefault(); showHelp(); }
  }
  if (e.key === 'Escape') {
    if ($('helpModal').open) { closeHelp(); return; }
    if (state.selected.size) { clearSelection(); return; }
  }
  if (!inFld && (e.key === 'n' || e.key === 'N')) addRow();
});

// Avvio
document.body.classList.add('dense');

let initialProjects = loadProjects();
let isFirstRun = false;
if (!initialProjects) {
  isFirstRun = true;
  const id = newProjectId();
  initialProjects = {
    activeId: id,
    cilUnitsMm: true,
    list: { [id]: { id, name: 'Progetto 1', rows: [], env: null } },
  };
}
state.projects = initialProjects;
setActiveProject(state.projects.activeId);
if (isFirstRun) loadDemo();
