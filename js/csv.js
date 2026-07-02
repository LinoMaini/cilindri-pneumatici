// Import / export CSV con separatore ";" e BOM UTF-8 per Excel italiano.

function csvCell(v) {
  let s = (v === null || v === undefined) ? '' : String(v);
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    s = '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function rowsToCSV(rows, env) {
  const header = [
    'Utilizzo', 'Alesaggio [mm]', 'Stelo [mm]', 'Effetto', 'Corsa [mm]',
    'Cicli [1/min]', 'Pressione [bar]', 'Costo en. [€/kWh]',
    'Tubo Ø int [mm]', 'Tubo lunghezza [m]', 'Spinta richiesta [N]',
    'Forza spinta [N]', 'Forza tiro [N]',
    'Compressore min [bar]', 'Compressore ottimale [bar]',
    'Vel. stelo [m/s]', 'Aria/ciclo [Nl]', 'Aria/giorno [Nm³]', 'Consumo [€/giorno]',
    'Note', 'Ore utilizzo [h/anno]', 'Prezzo netto [€]',
  ];
  const lines = [header.map(csvCell).join(';')];
  for (const r of rows) {
    const price = cylinderPrice(r.bore, r.corsa, env.sconto);
    const comp  = requiredCompressorPressure(r.bore, r.loadN, env);
    const cols = [
      r.name, r.bore, r.rod, ACT_TYPES[r.act] || ACT_TYPES[DEF_ACT], r.corsa, r.cpm, r.p, r.kwh,
      r.tubeId || 0, r.tubeLen || 0, r.loadN || 0,
      forcePush_N(r.bore, r.p).toFixed(0),
      forcePull_N(r.bore, r.rod, r.p).toFixed(0),
      comp ? comp.pMin.toFixed(1) : '',
      comp ? comp.pOpt.toFixed(1) : '',
      stemVelocity_m_s(r).toFixed(2),
      rowAirPerCycle_Nl(r).toFixed(3),
      airPerDay_Nm3(r, env).toFixed(2),
      dayCost(r, env).toFixed(2),
      r.notes || '',
      env.hours * env.daysPerYear,
      price ? price.net.toFixed(2) : '',
    ];
    lines.push(cols.map(csvCell).join(';'));
  }
  return lines.join('\r\n');
}

function downloadCSV(rows, env, filename) {
  const today = new Date().toISOString().slice(0, 10);
  const name = filename || `cilindri-${today}.csv`;
  const csv = '﻿' + rowsToCSV(rows, env);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Parser che gestisce virgolette doppie e separatori dentro le stringhe.
function parseCSV(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const lines = [];
  let cur = '', row = [], inQuote = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuote) {
      if (c === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++; }
        else inQuote = false;
      } else cur += c;
    } else {
      if (c === '"') inQuote = true;
      else if (c === ';') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') {
        if (cur !== '' || row.length) { row.push(cur); lines.push(row); }
        cur = ''; row = [];
        if (c === '\r' && text[i + 1] === '\n') i++;
      } else cur += c;
    }
  }
  if (cur !== '' || row.length) { row.push(cur); lines.push(row); }
  return lines;
}

// Converte il CSV in righe utilizzabili, accettando numeri in formato italiano (1.234,56).
function rowsFromCSV(text) {
  const lines = parseCSV(text);
  if (!lines.length) return [];

  const num = (s) => {
    if (s == null) return NaN;
    s = String(s).trim();
    if (!s) return NaN;
    if (s.includes('.') && s.includes(',')) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
    return parseFloat(s);
  };

  const hasHeader = isNaN(num(lines[0][1]));

  // Posizioni colonna lette dall'intestazione: resta importabile anche il CSV legacy senza colonne tubo.
  const idx = {
    name: 0, bore: 1, rod: 2, act: -1, corsa: 3, cpm: 4, p: 5, kwh: 6,
    tubeId: -1, tubeLen: -1, loadN: 7, notes: 16,
  };
  if (hasHeader) {
    const header = lines[0].map(h => String(h).toLowerCase());
    const find = (frag) => header.findIndex(h => h.includes(frag));
    const map = {
      name: 'utilizzo', bore: 'alesaggio', rod: 'stelo', act: 'effetto', corsa: 'corsa',
      cpm: 'cicli', p: 'pressione', kwh: 'costo en',
      tubeId: 'tubo ø int', tubeLen: 'tubo lunghezza',
      loadN: 'spinta richiesta', notes: 'note',
    };
    for (const k in map) {
      const i = find(map[k]);
      if (i >= 0) idx[k] = i;
    }
  }

  const numOr0 = (s) => { const v = num(s); return isNaN(v) ? 0 : v; };
  const cell = (c, i) => (i >= 0 ? c[i] : undefined);

  const rows = [];
  for (let i = hasHeader ? 1 : 0; i < lines.length; i++) {
    const c = lines[i];
    if (!c[0] && !c[1]) continue;
    const r = {
      name:    (cell(c, idx.name) || `Cilindro ${rows.length + 1}`).trim(),
      bore:    num(cell(c, idx.bore)),
      rod:     num(cell(c, idx.rod)),
      act:     /sempl|^1\b/i.test(String(cell(c, idx.act) || '')) ? 1 : DEF_ACT,
      corsa:   num(cell(c, idx.corsa)),
      cpm:     num(cell(c, idx.cpm)),
      p:       num(cell(c, idx.p)),
      kwh:     num(cell(c, idx.kwh)),
      tubeId:  (idx.tubeId >= 0 ? numOr0(cell(c, idx.tubeId)) : 0) || DEF_TUBE_ID,
      tubeLen: idx.tubeLen >= 0 ? numOr0(cell(c, idx.tubeLen)) : 0,
      loadN:   numOr0(cell(c, idx.loadN)),
      notes:   (cell(c, idx.notes) || '').trim(),
    };
    if (!(r.bore > 0) || !(r.corsa > 0)) continue;
    rows.push(r);
  }
  return rows;
}
