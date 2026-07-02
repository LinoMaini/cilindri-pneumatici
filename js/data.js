// Costanti di dominio: serie alesaggi/steli, listino, default e limiti.

const STD_BORES = [8, 10, 12, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200];

// 1 = effetto semplice (aria solo in uscita); 2 = doppio effetto (uscita + rientro).
const ACT_TYPES = { 1: 'Semplice', 2: 'Doppio' };
const DEF_ACT = 2;

const DEF_ROD = {
  8: 4, 10: 4, 12: 6, 16: 6, 20: 8, 25: 10, 32: 12,
  40: 16, 50: 20, 63: 20, 80: 25, 100: 25, 125: 32, 160: 40, 200: 40
};

const DEMO_ROWS = [
  { name: 'Spintore pallet',    bore: 32, rod: 12, act: 2, corsa: 200, cpm: 15, p: 6, kwh: 0.18, loadN: 400,  tubeId: 4,   tubeLen: 2 },
  { name: 'Espulsore a molla',  bore: 25, rod: 10, act: 1, corsa: 50,  cpm: 40, p: 6, kwh: 0.18, loadN: 250,  tubeId: 2.6, tubeLen: 1 },
  { name: 'Sollevatore nastro', bore: 63, rod: 20, act: 2, corsa: 300, cpm: 8,  p: 6, kwh: 0.18, loadN: 1450, tubeId: 5.7, tubeLen: 3 },
];

// Tubi standard in poliuretano: Ø esterno → Ø interno (usato per l'aria dei tubi).
const STD_TUBES = [
  { od: 3,  id: 2.1 },
  { od: 4,  id: 2.6 },
  { od: 6,  id: 4   },
  { od: 8,  id: 5.7 },
  { od: 10, id: 7   },
  { od: 12, id: 8   },
  { od: 14, id: 9.8 },
  { od: 16, id: 11  },
];
const TUBE_MAX_PRESSURE_BAR = 10;
const DEF_TUBE_ID  = 4;
const DEF_TUBE_LEN = 1;

const DEFAULTS = {
  hours: 8,
  se7: 0.114,
  pmin: 3,
  pmax: 8,
  dp: 0.5,
  daysPerYear: 250,
  vmax: 1.5,
  boreMax: 200,
  sconto: 0,
  compressorMargin: 1.30,
};

const LIMITS = {
  minStemRatio: 0.20,
  maxStemRatio: 0.55,
};

// Listino fornitore [EUR, IVA escl.]: righe = corsa [mm], colonne = alesaggio [mm].
const PRICE_STROKES_MM = [25,50,75,80,100,125,150,160,200,250,300,320,350,400,450,500,600,700,800,900,1000];
const PRICE_TABLE = {
  32:  [50.30,51.75,53.19,53.47,54.63,56.08,57.52,58.11,60.42,63.32,66.20,67.35,69.09,71.99,76.39,79.29,85.06,94.21,99.99,105.78,111.56],
  40:  [57.45,59.24,61.02,61.37,62.79,64.57,66.34,67.06,69.91,73.46,77.02,78.45,80.58,84.14,89.21,92.76,99.88,110.35,117.47,124.59,131.69],
  50:  [68.89,71.04,73.18,73.62,75.33,77.49,79.64,80.50,83.93,88.24,92.55,94.26,96.84,101.15,109.98,114.28,122.88,131.50,140.10,148.70,157.30],
  63:  [79.87,82.34,84.81,85.31,87.29,89.76,92.24,93.23,97.19,102.13,107.08,109.06,112.03,116.98,122.54,127.49,137.38,151.21,161.10,171.01,180.91],
  80:  [105.04,108.76,112.47,113.21,116.19,119.90,123.63,125.11,131.06,138.49,145.92,148.90,153.37,160.80,169.16,176.59,191.47,210.83,225.70,240.56,255.44],
  100: [120.04,124.17,128.31,129.14,132.44,136.58,140.72,142.37,149.00,157.27,165.54,168.85,173.82,182.09,191.27,199.54,216.10,237.03,253.58,270.12,286.68],
  125: [223.97,230.11,236.24,237.47,242.39,248.53,254.66,257.12,266.95,279.22,291.49,296.41,303.78,321.31,333.59,345.87,370.43,394.97,419.53,444.08,468.64],
  160: [389.24,398.79,408.34,410.25,417.89,427.44,437.00,440.82,456.10,475.20,494.30,501.93,513.39,535.28,554.39,573.48,611.68,649.88,688.08,726.28,764.48],
  200: [510.56,525.80,541.04,544.08,556.28,571.53,586.77,592.86,617.25,647.74,678.22,690.41,708.70,742.11,772.59,803.07,864.04,925.01,985.98,1046.94,1107.90],
};

// Alesaggi < 32 mm fuori listino: stima mini cilindri ISO 6432 = base + perMm × corsa.
const PRICE_SMALL_BORE = {
  8:  { base: 11, perMm: 0.030 },
  10: { base: 12, perMm: 0.032 },
  12: { base: 13, perMm: 0.034 },
  16: { base: 15, perMm: 0.038 },
  20: { base: 17, perMm: 0.042 },
  25: { base: 20, perMm: 0.046 },
};

// Coefficienti del modello fisico (standard Festo).
const CONSTANTS = {
  PI4: Math.PI / 4,
  bar_to_N_per_mm2: 0.1,
  atm_bar: 1.013,                    // pressione atmosferica per il rapporto di compressione
  compressorDropPerBar: 0.07,        // −7% di efficienza per ogni bar sotto i 7
  compressorEfficiencyFloor: 0.30,   // efficienza minima del compressore
  referencePressure_bar: 7,
  realForceFactor: 0.88,             // forza reale ≈ 88% della teorica
  deadVolumeMargin: 1.05,            // +5% per volumi morti e dilatazione tubi
};
