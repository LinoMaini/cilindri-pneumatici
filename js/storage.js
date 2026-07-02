// Persistenza su localStorage. Schema v2 con progetti multipli e migrazione da v1.

const STORAGE_KEY    = 'fip.projects.v1';
const STORAGE_KEY_V1 = 'fip.cilindri.v1';

function newProjectId() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// Migrazione una-tantum: la corsa passa da dm a mm (×100), marcata da cilUnitsMm.
function migrateCorsaToMm(data) {
  if (!data || data.cilUnitsMm) return data;
  for (const id in data.list) {
    for (const r of (data.list[id].rows || [])) {
      if (typeof r.corsa === 'number') r.corsa = Math.round(r.corsa * 100);
    }
  }
  data.cilUnitsMm = true;
  saveProjects(data);
  return data;
}

function loadProjects() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && data.list && Object.keys(data.list).length) return migrateCorsaToMm(data);
    }
    // Migrazione dallo schema v1: avvolge i dati legacy in un primo progetto.
    const old = localStorage.getItem(STORAGE_KEY_V1);
    if (old) {
      const data = JSON.parse(old);
      const id = newProjectId();
      const obj = {
        activeId: id,
        list: {
          [id]: { id, name: 'Progetto 1', rows: data.rows || [], env: data.env || null }
        }
      };
      migrateCorsaToMm(obj);
      try { localStorage.removeItem(STORAGE_KEY_V1); } catch (_) {}
      return obj;
    }
    return null;
  } catch (_) { return null; }
}

function saveProjects(obj) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(obj)); return true; }
  catch (_) { return false; }
}

function clearAllStorage() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY_V1);
  } catch (_) {}
}
