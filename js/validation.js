// Regole di validazione: ogni problema è { field, severity, msg }.

function validateRow(row, env) {
  const issues = [];
  const vmax = env.vmax || DEFAULTS.vmax;

  if (!(row.corsa > 0))       issues.push({ field: 'corsa', severity: 'error', msg: 'Corsa non valida' });
  else if (row.corsa > 5000)  issues.push({ field: 'corsa', severity: 'warn',  msg: `Corsa ${row.corsa} mm (= ${row.corsa/1000} m) molto lunga` });

  if (!(row.cpm > 0))       issues.push({ field: 'cpm', severity: 'error', msg: 'Cicli/min non validi' });
  else if (row.cpm > 500)   issues.push({ field: 'cpm', severity: 'warn',  msg: `${row.cpm} cicli/min: oltre i limiti tipici` });

  if (!(row.kwh >= 0))      issues.push({ field: 'kwh', severity: 'error', msg: 'Costo energia non valido' });
  else if (row.kwh > 2)     issues.push({ field: 'kwh', severity: 'warn',  msg: `${row.kwh} €/kWh fuori range plausibile` });

  if (row.rod >= row.bore) {
    issues.push({ field: 'rod', severity: 'error', msg: 'Stelo ≥ alesaggio' });
  } else {
    const ratio = row.rod / row.bore;
    const lim = ratio < LIMITS.minStemRatio ? LIMITS.minStemRatio
              : ratio > LIMITS.maxStemRatio ? LIMITS.maxStemRatio : null;
    if (lim != null) issues.push({
      field: 'rod', severity: 'warn',
      msg: `Stelo/Ø = ${(ratio * 100).toFixed(0)} % (${ratio < lim ? 'sotto' : 'sopra'} ${(lim * 100).toFixed(0)} %)`,
    });
  }

  if (!(row.p > 0)) {
    issues.push({ field: 'p', severity: 'error', msg: 'Pressione non valida' });
  } else if (row.p + env.dp > env.pmax + 1e-9) {
    issues.push({
      field: 'p', severity: 'error',
      msg: `p + Δp = ${(row.p + env.dp).toFixed(1)} bar > p max linea (${env.pmax})`,
    });
  } else if (row.p < env.pmin) {
    issues.push({
      field: 'p', severity: 'warn',
      msg: `p = ${row.p} bar < p min utile (${env.pmin})`,
    });
  }

  if (row.tubeLen < 0) {
    issues.push({ field: 'tubeLen', severity: 'error', msg: 'Lunghezza tubo non valida' });
  } else if (row.tubeLen > 20) {
    issues.push({ field: 'tubeLen', severity: 'warn', msg: `Tubo ${row.tubeLen} m molto lungo: rivedere il layout e la Δp` });
  }
  if (row.tubeLen > 0 && row.p > TUBE_MAX_PRESSURE_BAR) {
    issues.push({ field: 'p', severity: 'warn', msg: `p = ${row.p} bar > ${TUBE_MAX_PRESSURE_BAR} bar, pressione max di esercizio dei tubi` });
  }

  const v = stemVelocity_m_s(row);
  if (v > vmax) {
    issues.push({
      field: 'cpm', severity: 'warn',
      msg: `Velocità stelo ${v.toFixed(2)} m/s > limite ${vmax} m/s`,
    });
  }

  return issues;
}

function issuesByField(issues) {
  const map = {};
  for (const i of issues) (map[i.field] ||= []).push(i);
  return map;
}
function severityOf(issues) {
  if (issues.some(i => i.severity === 'error')) return 'error';
  if (issues.some(i => i.severity === 'warn'))  return 'warn';
  return null;
}

function validateEnv(env) {
  const issues = [];

  if (!(env.hours > 0))           issues.push({ field: 'hours', severity: 'error', msg: 'Ore di lavoro devono essere > 0' });
  else if (env.hours > 24)        issues.push({ field: 'hours', severity: 'error', msg: 'Massimo 24 ore al giorno' });
  else if (env.hours >= 24)       issues.push({ field: 'hours', severity: 'warn',  msg: '24 h/giorno: impianto continuo, verificare' });

  if (!(env.se7 > 0))             issues.push({ field: 'se7', severity: 'error', msg: 'Energia specifica > 0' });
  else if (env.se7 > 0.3)         issues.push({ field: 'se7', severity: 'warn',  msg: `${env.se7} kWh/Nm³ fuori range tipico (0,08–0,18)` });
  else if (env.se7 < 0.05)        issues.push({ field: 'se7', severity: 'warn',  msg: `${env.se7} kWh/Nm³ sotto valori realistici` });

  if (!(env.pmin >= 0))           issues.push({ field: 'pmin', severity: 'error', msg: 'p min ≥ 0' });
  if (!(env.pmax > 0))            issues.push({ field: 'pmax', severity: 'error', msg: 'p max > 0' });
  if (env.pmax > 0 && env.pmin >= env.pmax) {
    issues.push({ field: 'pmin', severity: 'error', msg: 'p min ≥ p max' });
    issues.push({ field: 'pmax', severity: 'error', msg: 'p max ≤ p min' });
  }
  if (env.pmax > 20)              issues.push({ field: 'pmax', severity: 'warn', msg: `p max ${env.pmax} bar fuori range tipico industriale (≤ 16 bar)` });

  if (env.dp < 0)                 issues.push({ field: 'dp', severity: 'error', msg: 'Δp ≥ 0' });
  if (env.dp >= env.pmax)         issues.push({ field: 'dp', severity: 'error', msg: 'Δp ≥ p max linea' });
  if (env.dp > 2)                 issues.push({ field: 'dp', severity: 'warn',  msg: `Δp ${env.dp} bar è alta: rivedere il dimensionamento delle tubazioni` });

  if (!(env.daysPerYear > 0))     issues.push({ field: 'days', severity: 'error', msg: 'Giorni/anno > 0' });
  else if (env.daysPerYear > 365) issues.push({ field: 'days', severity: 'error', msg: 'Massimo 365 giorni/anno' });
  else if (env.daysPerYear > 330) issues.push({ field: 'days', severity: 'warn',  msg: 'Più di 330 g/anno: ciclo continuo, verificare' });

  if (!(env.vmax > 0))            issues.push({ field: 'vmax', severity: 'error', msg: 'Vel. max > 0' });
  else if (env.vmax > 3)          issues.push({ field: 'vmax', severity: 'warn',  msg: `${env.vmax} m/s oltre il range tipico (max ~1,5 m/s)` });

  if (!(env.boreMax > 0))         issues.push({ field: 'boreMax', severity: 'error', msg: 'Ø max > 0' });
  else if (!STD_BORES.includes(env.boreMax)) {
    issues.push({ field: 'boreMax', severity: 'warn', msg: `Ø ${env.boreMax} mm non è uno standard ISO` });
  }

  if (env.sconto < 0 || env.sconto > 100) {
    issues.push({ field: 'sconto', severity: 'error', msg: 'Sconto fuori range 0–100 %' });
  } else if (env.sconto > 70) {
    issues.push({ field: 'sconto', severity: 'warn', msg: `Sconto ${env.sconto} % insolitamente alto` });
  }

  return issues;
}
