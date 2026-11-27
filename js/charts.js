// Gráficas en SVG, sin librerías externas.

import { formatDate } from './dates.js';
import { formatCompact, formatMoney, formatPercent } from './money.js';
import { h, svg } from './ui.js';

const TAU = Math.PI * 2;

const point = (cx, cy, radius, angle) =>
  `${(cx + radius * Math.sin(angle)).toFixed(2)} ${(cy - radius * Math.cos(angle)).toFixed(2)}`;

/** Gráfico de quesito (anillo) con leyenda que muestra importes y porcentajes. */
export function donut({ segments, title, totalLabel }) {
  const parts = segments.filter((segment) => segment.value > 0);
  const total = parts.reduce((sum, segment) => sum + segment.value, 0);
  const size = 220;
  const center = size / 2;
  const thickness = 34;
  const radius = center - thickness / 2 - 6;
  const gap = parts.length > 1 ? 2.5 / radius : 0;

  const centerLabel = h('span', { class: 'donut-label' });
  const centerValue = h('strong', { class: 'donut-value' });
  const centerShare = h('span', { class: 'donut-share' });
  const arcs = [];
  const rows = [];
  let selected = null;

  function select(id) {
    selected = selected === id ? null : id;
    const current = parts.find((segment) => segment.id === selected);
    centerLabel.textContent = current ? current.label : totalLabel;
    centerValue.textContent = formatMoney(current ? current.value : total, { decimals: 0 });
    centerShare.textContent = current ? formatPercent(current.value / total) : '';
    arcs.forEach(({ id: arcId, element }) => {
      element.classList.toggle('dimmed', Boolean(current) && arcId !== selected);
    });
    rows.forEach(({ id: rowId, element }) => {
      element.setAttribute('aria-pressed', String(rowId === selected));
    });
  }

  let angle = 0;
  for (const segment of parts) {
    const sweep = (segment.value / total) * TAU;
    let element;
    if (parts.length === 1) {
      element = svg('circle', { cx: center, cy: center, r: radius });
    } else {
      const start = angle + gap / 2;
      const end = Math.max(start + 0.012, angle + sweep - gap / 2);
      const large = end - start > Math.PI ? 1 : 0;
      element = svg('path', {
        d: `M ${point(center, center, radius, start)} A ${radius} ${radius} 0 ${large} 1 ${point(center, center, radius, end)}`,
      });
    }
    element.setAttribute('class', 'donut-arc');
    element.setAttribute('fill', 'none');
    element.setAttribute('stroke-width', thickness);
    element.style.setProperty('stroke', segment.color);
    element.addEventListener('click', () => select(segment.id));
    arcs.push({ id: segment.id, element });
    angle += sweep;
  }

  const legend = h(
    'ul',
    { class: 'legend' },
    parts.map((segment) => {
      const button = h(
        'button',
        { type: 'button', class: 'legend-row', 'aria-pressed': 'false', onclick: () => select(segment.id) },
        h('span', { class: 'dot', vars: { '--dot': segment.color } }),
        h('span', { class: 'legend-name' }, segment.label),
        h('span', { class: 'legend-share' }, formatPercent(segment.value / total, { decimals: 0 })),
        h('span', { class: 'legend-value' }, formatMoney(segment.value, { decimals: 0 })),
      );
      rows.push({ id: segment.id, element: button });
      return h('li', null, button);
    }),
  );

  select(null);

  return h(
    'div',
    null,
    h(
      'div',
      { class: 'donut' },
      svg(
        'svg',
        { viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': title },
        arcs.map((arc) => arc.element),
      ),
      h('div', { class: 'donut-center', 'aria-live': 'polite' }, centerLabel, centerValue, centerShare),
    ),
    legend,
  );
}

function niceTicks(min, max, count = 3) {
  const span = max - min || Math.max(Math.abs(max), 10_000);
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((value) => value >= rough);
  const low = Math.floor((min === max ? min - span / 2 : min) / step) * step;
  const high = Math.ceil((min === max ? max + span / 2 : max) / step) * step;
  const ticks = [];
  for (let value = low; value <= high + step / 2; value += step) ticks.push(Math.round(value));
  return ticks;
}

/** Evolución en el tiempo. Se puede arrastrar el dedo para leer cada fecha. */
export function lineChart({ points, title }) {
  const width = 360;
  const height = 190;
  const margin = { top: 10, right: 10, bottom: 24, left: 58 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;

  const values = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const low = ticks[0];
  const high = ticks.at(-1);
  const times = points.map((p) => Date.parse(p.date));
  const first = times[0];
  const timeSpan = times.at(-1) - first || 1;

  const x = (index) => margin.left + ((times[index] - first) / timeSpan) * innerWidth;
  const y = (value) => margin.top + (1 - (value - low) / (high - low || 1)) * innerHeight;

  const line = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(2)} ${y(p.value).toFixed(2)}`).join(' ');
  const baseline = y(Math.min(Math.max(0, low), high));
  const area = `${line} L ${x(points.length - 1)} ${baseline} L ${x(0)} ${baseline} Z`;

  const cross = svg('line', { class: 'crosshair', y1: margin.top, y2: margin.top + innerHeight });
  const marker = svg('circle', { class: 'marker', r: 4.5 });
  const readout = h('p', { class: 'chart-readout', 'aria-live': 'polite' });

  function show(index, active) {
    const p = points[index];
    cross.setAttribute('x1', x(index));
    cross.setAttribute('x2', x(index));
    cross.classList.toggle('visible', active);
    marker.setAttribute('cx', x(index));
    marker.setAttribute('cy', y(p.value));
    readout.replaceChildren(
      h('strong', null, formatMoney(p.value, { decimals: 0 })),
      ` · ${formatDate(p.date)}`,
    );
  }

  const chart = svg(
    'svg',
    { viewBox: `0 0 ${width} ${height}`, class: 'line-chart', role: 'img', 'aria-label': title },
    ticks.map((tick) => [
      svg('line', {
        class: tick === 0 ? 'axis-zero' : 'gridline',
        x1: margin.left, x2: width - margin.right, y1: y(tick), y2: y(tick),
      }),
      svg('text', { class: 'tick', x: margin.left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, formatCompact(tick)),
    ]),
    svg('text', { class: 'tick', x: margin.left, y: height - 6 }, formatDate(points[0].date)),
    svg('text', { class: 'tick', x: width - margin.right, y: height - 6, 'text-anchor': 'end' }, formatDate(points.at(-1).date)),
    svg('path', { class: 'area', d: area }),
    svg('path', { class: 'line', d: line }),
    cross,
    marker,
  );

  function follow(event) {
    const box = chart.getBoundingClientRect();
    const target = ((event.clientX - box.left) / box.width) * width;
    let nearest = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - target) < Math.abs(x(nearest) - target)) nearest = i;
    });
    show(nearest, true);
  }
  chart.addEventListener('pointerdown', follow);
  chart.addEventListener('pointermove', follow);
  chart.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') show(points.length - 1, false);
  });

  show(points.length - 1, false);

  const table = h(
    'details',
    { class: 'table-view' },
    h('summary', null, 'Ver como tabla'),
    h(
      'table',
      null,
      h('thead', null, h('tr', null, h('th', null, 'Fecha'), h('th', null, 'Patrimonio'))),
      h(
        'tbody',
        null,
        [...points].reverse().map((p) =>
          h('tr', null, h('td', null, formatDate(p.date)), h('td', null, formatMoney(p.value))),
        ),
      ),
    ),
  );

  return h('div', null, readout, chart, table);
}

/** Dos barras sobre la misma base: lo que tienes y lo que debes. */
export function compareBars(rows) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return h(
    'div',
    { class: 'compare' },
    rows.map((row) =>
      h(
        'div',
        { class: 'compare-row' },
        h('div', { class: 'compare-head' }, h('span', null, row.label), h('strong', null, formatMoney(row.value, { decimals: 0 }))),
        h(
          'div',
          { class: 'track' },
          h('div', {
            class: 'fill',
            vars: { '--size': `${(Math.max(row.value, 0) / max) * 100}%`, '--dot': row.color },
          }),
        ),
      ),
    ),
  );
}

export function progress(ratio, color, label) {
  const size = Math.min(Math.max(ratio, 0), 1) * 100;
  return h(
    'div',
    { class: 'track', role: 'img', 'aria-label': label },
    h('div', { class: 'fill', vars: { '--size': `${size}%`, '--dot': color } }),
  );
}
