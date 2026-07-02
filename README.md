# Cilindri Pneumatici — dimensionamento, consumi e costi

Tool per stimare forza, consumo d'aria, energia e costo di una lista di
cilindri pneumatici, con suggerimento dell'alesaggio standard più economico
a parità di forza richiesta.

È una singola pagina statica: **nessuna installazione, nessun server, nessuna
dipendenza**. Funziona anche completamente offline.

## Provalo online

👉 https://linomaini.github.io/cilindri-pneumatici/

## Usarlo in locale (scaricato sul tuo PC)

1. Scarica il pacchetto ZIP:
   [**Download ZIP**](https://github.com/LinoMaini/cilindri-pneumatici/archive/refs/heads/main.zip)
   (oppure, dalla pagina del repository, pulsante verde **Code → Download ZIP**).
2. Estrai la cartella dove preferisci.
3. Apri il file **`index.html`** con un doppio clic: si apre nel browser
   e funziona subito, anche senza connessione a internet.

I dati inseriti (progetti, parametri, tema) vengono salvati automaticamente
nel browser del PC su cui apri il file.

## Cosa calcola

- Forza di spinta e di tiro da alesaggio, stelo e pressione.
- Consumo d'aria per ciclo e al giorno (effetto semplice o doppio),
  incluso il consumo delle tubazioni valvola → cilindro.
- Energia elettrica assorbita e costo orario / giornaliero / annuo,
  tenendo conto della caduta di pressione di linea (Δp).
- Velocità media dello stelo, con soglia di allarme.
- Le 3 alternative di alesaggio standard più economiche a parità di forza.
- Stima del prezzo d'acquisto del cilindro a listino.
- Dimensionamento indicativo del compressore (portata, kW, taglia con margine).
- Simulatore di scenario a pressione di linea variabile.

Import/export CSV, stampa in formato A4 e tema scuro inclusi.

## Requisiti

Un browser recente (Chrome, Firefox, Safari, Edge — ultimi due anni).
Nessun altro requisito.

## Basi di calcolo

Le formule di consumo d'aria seguono lo standard Festo
(rapporto di compressione `CR = (p + 1,013) / 1,013`, aree efficaci
`A = π/4·Ø²` e area anulare lato stelo, margine del 5 % per i volumi morti).
Alesaggi e steli seguono la serie standard ISO.
