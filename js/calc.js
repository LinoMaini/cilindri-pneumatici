// Funzioni pure di calcolo: nessun accesso al DOM, nessun effetto collaterale.

const circleArea  = (Ø)    => CONSTANTS.PI4 * Ø * Ø;
const annulusArea = (Ø, d) => CONSTANTS.PI4 * (Ø * Ø - d * d);

// Aree in dm² (Ø in mm → dm) e in mm².
const areaPiston_dm2  = (D)    => circleArea(D / 100);
const areaDiff_dm2    = (D, d) => annulusArea(D / 100, d / 100);
const area_mm2        = (D)    => circleArea(D);
const areaAnnulus_mm2 = (D, d) => annulusArea(D, d);

const forcePerBar_N = (D)       => area_mm2(D) * CONSTANTS.bar_to_N_per_mm2;
const forcePush_N   = (D, p)    => p * forcePerBar_N(D);
const forcePull_N   = (D, d, p) => p * areaAnnulus_mm2(D, d) * CONSTANTS.bar_to_N_per_mm2;

// Rapporto di compressione Festo: CR = (p_rel + atm) / atm.
const compressionRatio = (p) => (p + CONSTANTS.atm_bar) / CONSTANTS.atm_bar;

// Aria per ciclo del cilindro [Nl]. Effetto semplice = sola uscita; doppio = uscita + rientro.
const airPerCycle_Nl = (D, d, corsa_mm, p, act = DEF_ACT) =>
  CONSTANTS.deadVolumeMargin * compressionRatio(p) * (corsa_mm / 100) *
  (areaPiston_dm2(D) + (act === 1 ? 0 : areaDiff_dm2(D, d)));

// Aria per ciclo dei tubi [Nl]: le due linee valvola → cilindro si riempiono e scaricano.
const tubeAirPerCycle_Nl = (tubeId_mm, tubeLen_m, p) => {
  if (!(tubeId_mm > 0) || !(tubeLen_m > 0)) return 0;
  const vol_dm3 = circleArea(tubeId_mm / 100) * (tubeLen_m * 10);
  return CONSTANTS.deadVolumeMargin * 2 * vol_dm3 * compressionRatio(p);
};

const rowAirPerCycle_Nl = (row) =>
  airPerCycle_Nl(row.bore, row.rod, row.corsa, row.p, row.act)
  + tubeAirPerCycle_Nl(row.tubeId, row.tubeLen, row.p);

// Pressione di linea necessaria per ottenere la spinta richiesta dalla riga.
// Ritorna { pCyl, pMin, pOpt, feasible } in bar, oppure null.
function requiredCompressorPressure(bore, loadN, env) {
  const F_req = loadN || 0;
  if (!(F_req > 0) || !(bore > 0)) return null;
  const pCyl = F_req / forcePerBar_N(bore);
  const dp = env.dp || 0;
  const pMin = pCyl + dp;
  const pOpt = pCyl / CONSTANTS.realForceFactor + dp;
  return { pCyl, pMin, pOpt, feasible: pMin <= (env.pmax || Infinity) + 1e-9 };
}

function specificEnergy(p, se7) {
  const C = CONSTANTS;
  return Math.max(
    se7 * (1 - C.compressorDropPerBar * (C.referencePressure_bar - p)),
    se7 * C.compressorEfficiencyFloor
  );
}

function stemVelocity_m_s({ corsa, cpm }) {
  return (2 * (corsa / 1000) * cpm) / 60;
}

// Costo orario: la forza usa p, l'energia usa p + Δp (pressione al compressore).
function hourCost(row, env) {
  const { se7, dp = 0 } = env;
  const pComp = row.p + dp;
  const airHour_Nm3 = (rowAirPerCycle_Nl(row) / 1000) * row.cpm * 60;
  return airHour_Nm3 * specificEnergy(pComp, se7) * row.kwh;
}

function dayCost(row, env) {
  return hourCost(row, env) * (env.hours || 0);
}

function airPerDay_Nm3(row, env) {
  return (rowAirPerCycle_Nl(row) / 1000) * row.cpm * 60 * env.hours;
}

// Forza di riferimento per l'ottimizzazione: spinta richiesta o, in assenza, spinta teorica.
function requiredForce_N(row) {
  return row.loadN > 0 ? row.loadN : forcePush_N(row.bore, row.p);
}

// Valuta un alesaggio candidato a pari forza. cost = null con reason 'limit'/'pmax' se non realizzabile.
function boreOption(D, row, env, F_required = requiredForce_N(row)) {
  if (D > (env.boreMax || 999)) return { D, cost: null, reason: 'limit' };
  const pNeed = F_required / forcePerBar_N(D);
  if (pNeed + (env.dp || 0) > (env.pmax || Infinity) + 1e-9) return { D, cost: null, reason: 'pmax' };
  const p = Math.max(pNeed, env.pmin || 0);
  const cand = {
    bore: D, rod: DEF_ROD[D], act: row.act, corsa: row.corsa,
    cpm: row.cpm, p, kwh: row.kwh, tubeId: row.tubeId, tubeLen: row.tubeLen,
  };
  return { D, p, cost: dayCost(cand, env) };
}

function recommendTopN(row, env, N = 3) {
  const F = requiredForce_N(row);
  if (F <= 0) return [];
  return STD_BORES
    .map(D => boreOption(D, row, env, F))
    .filter(o => o.cost != null)
    .sort((a, b) => a.cost - b.cost)
    .slice(0, N)
    .map(o => ({ bore: o.D, p: o.p, cost: o.cost }));
}

// Prezzo cilindro [EUR] da alesaggio + corsa; discountPct (0–100) applicato al netto.
// Ritorna { list, net, estimated } oppure null se fuori listino.
function cylinderPrice(bore, corsa_mm, discountPct = 0) {
  if (!(bore > 0) || !(corsa_mm > 0)) return null;
  const disc = Math.max(0, Math.min(100, discountPct || 0)) / 100;

  let list = null, estimated = false;
  const col = PRICE_TABLE[bore];
  if (col) {
    let idx = PRICE_STROKES_MM.findIndex(s => s >= corsa_mm - 1e-6);
    if (idx < 0) idx = PRICE_STROKES_MM.length - 1;
    list = col[idx];
  } else if (PRICE_SMALL_BORE[bore]) {
    const m = PRICE_SMALL_BORE[bore];
    list = m.base + m.perMm * corsa_mm;
    estimated = true;
  } else {
    return null;
  }
  return { list, net: list * (1 - disc), estimated };
}

// Dimensionamento compressore: portata, potenza media e taglia con margine.
function compressorSize(totalAir_Nm3_day, env) {
  if (!env.hours || totalAir_Nm3_day <= 0) {
    return { flow_Nm3_h: 0, kW: 0, kW_margin: 0 };
  }
  const flow_Nm3_h = totalAir_Nm3_day / env.hours;
  const kW = flow_Nm3_h * specificEnergy(env.pmax, env.se7);
  return { flow_Nm3_h, kW, kW_margin: kW * (env.compressorMargin || 1.3) };
}
