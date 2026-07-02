// Grafici SVG: costo vs alesaggio per riga e distribuzione consumi tra cilindri.

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}

// Mini grafico costo vs alesaggio; onBarClick(D, p) al click su una barra valida.
function buildBoreChart(row, env, onBarClick) {
  const F_required = requiredForce_N(row);
  if (F_required <= 0) return null;

  const data = STD_BORES.map(D => boreOption(D, row, env, F_required));
  const valid = data.filter(d => d.cost != null);
  if (!valid.length) return null;

  const maxCost = Math.max(...valid.map(d => d.cost));
  const bestD   = valid.reduce((a, b) => a.cost <= b.cost ? a : b).D;

  const w = 220, h = 50, pad = 3, labelH = 9;
  const svg = svgEl('svg', {
    viewBox: `0 0 ${w} ${h}`, width: w, height: h,
    class: 'mini-chart', role: 'img', 'aria-label': 'Costo per alesaggio',
  });
  const bw = (w - pad * 2) / data.length;

  data.forEach((d, i) => {
    const x = pad + i * bw;
    const cx = x + bw / 2;

    if (d.cost == null) {
      const line = svgEl('line', {
        x1: cx, x2: cx, y1: h - pad - labelH - 1, y2: h - pad - labelH - 4,
        stroke: 'var(--line)', 'stroke-width': 1,
      });
      const title = svgEl('title');
      title.textContent = `Ø${d.D}: ${d.reason === 'limit' ? 'oltre Ø max' : 'oltre p max linea'}`;
      line.appendChild(title);
      svg.appendChild(line);
    } else {
      const usableH = h - pad - labelH - 1;
      const bh = Math.max(1, (usableH - 1) * (d.cost / maxCost));
      const y = h - pad - labelH - bh;
      let fill = 'var(--chart-bar)';
      if (d.D === bestD)    fill = 'var(--chart-best)';
      if (d.D === row.bore) fill = 'var(--chart-current)';
      const rect = svgEl('rect', {
        x: x + 0.8, y, width: bw - 1.6, height: bh, fill,
      });
      const title = svgEl('title');
      title.textContent = `Ø${d.D} → ${d.cost.toFixed(2)} €/g @ ${d.p.toFixed(1)} bar (click per applicare)`;
      rect.appendChild(title);
      if (typeof onBarClick === 'function') {
        rect.addEventListener('click', () => onBarClick(d.D, d.p));
      }
      svg.appendChild(rect);
    }

    if (d.D === row.bore || d.D === bestD) {
      const txt = svgEl('text', {
        x: cx, y: h - 1,
        'text-anchor': 'middle', 'font-size': '8',
        fill: d.D === bestD ? 'var(--chart-best)' : 'var(--chart-current)',
        'font-weight': '600',
      });
      txt.textContent = d.D;
      svg.appendChild(txt);
    }
  });

  return svg;
}

// Barchart della distribuzione consumi; onRowClick(rowId) al click su una barra.
function buildBreakdownChart(rows, env, container, onRowClick) {
  container.innerHTML = '';
  if (!rows.length) {
    container.innerHTML = '<p class="empty">Nessun cilindro da rappresentare.</p>';
    return;
  }

  const data = rows.map(r => ({ id: r.id, name: r.name || 'Cilindro', cost: dayCost(r, env) }))
                   .filter(d => d.cost > 0)
                   .sort((a, b) => b.cost - a.cost);
  if (!data.length) {
    container.innerHTML = '<p class="empty">Tutti i costi sono nulli.</p>';
    return;
  }

  const total = data.reduce((s, d) => s + d.cost, 0);
  const maxCost = data[0].cost;

  for (const d of data) {
    const row = document.createElement('div');
    row.className = 'bd-row' + (d === data[0] ? ' bd-row--top' : '');
    row.title = 'Vai alla riga corrispondente';
    if (typeof onRowClick === 'function') {
      row.addEventListener('click', () => onRowClick(d.id));
    }

    const label = document.createElement('span');
    label.className = 'bd-label';
    label.textContent = d.name;

    const barWrap = document.createElement('div');
    barWrap.className = 'bd-bar-wrap';
    const bar = document.createElement('div');
    bar.className = 'bd-bar' + (d === data[0] ? ' bd-bar--top' : '');
    bar.style.width = (d.cost / maxCost * 100).toFixed(1) + '%';
    barWrap.appendChild(bar);

    const value = document.createElement('span');
    value.className = 'bd-value';
    value.innerHTML = `${d.cost.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span class="u">€/g</span>`;

    const share = document.createElement('span');
    share.className = 'bd-share';
    share.textContent = (d.cost / total * 100).toFixed(0) + ' %';

    row.appendChild(label);
    row.appendChild(barWrap);
    row.appendChild(value);
    row.appendChild(share);
    container.appendChild(row);
  }
}
