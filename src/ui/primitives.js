/** Accessible SVG views. Geometry is illustrative; plotted observations remain exact. */
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const numberText = value => {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return '—';
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric.toLocaleString('it-IT', { maximumFractionDigits: 2 }) : '—';
};
export function durationText(seconds = 0) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '—';
  const total = Math.max(0, Math.floor(seconds)), hours = Math.floor(total / 3600);
  return (hours ? String(hours).padStart(2, '0') + ':' : '') + String(Math.floor(total / 60) % 60).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}
export function avatarSvg(avatar = 'iron') {
  const paths = {
    iron: '<path d="M13 18v28m9-32v36m20-36v36m9-32v28M23 32h18"/>',
    wolf: '<path d="m14 13 13 9h10l13-9-3 28-15 12-15-12z"/><path d="m20 29 7 6m17-6-7 6m-10 7h10l-5 5z"/>',
    eagle: '<path d="m10 17 20 9 23-5-13 13 8 8-17-2-12 11 4-17z"/><path d="m32 26 5 5m-5 9-9-6"/>',
    bull: '<path d="M14 13c-5 13 2 15 11 14m25-14c5 13-2 15-11 14M22 24l-4 11 9 16h10l9-16-4-11z"/><path d="m23 32 6 3m12-3-6 3m-7 9h8"/>'
  };
  const path = Object.hasOwn(paths, avatar) ? paths[avatar] : paths.iron;
  return `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

/** Proportional dates, original point indices, no conversion of unknown values to zero. */
export function lineChart(points, { value = 'load', label = 'Carico', unit = 'kg', id = 'progress', selected = -1, action = 'selectChartPoint', secondary = null } = {}) {
  const esc = escapeHtml;
  const dated = (Array.isArray(points) ? points : []).map((point, index) => ({ point, index,
    t: typeof point?.date === 'string' ? Date.parse(point.date) : NaN, y: point?.[value] }))
    .filter(p => Number.isFinite(p.t) && typeof p.y === 'number' && Number.isFinite(p.y))
    .sort((a, b) => a.t - b.t || a.index - b.index);
  if (!dated.length) return '<div class="chart-empty"><p>Nessun valore confrontabile per questo intervallo.</p><span class="small muted">I punti compariranno dopo le tue registrazioni.</span></div>';
  const safeId = /^[A-Za-z][A-Za-z0-9_-]{0,100}$/.test(id) ? id : 'progress';
  const safeAction = /^[A-Za-z][A-Za-z0-9]*$/.test(action) ? action : 'selectChartPoint';
  const width = 620, height = 250, left = 51, top = 23, bottom = 208, right = 594;
  const allValues = dated.flatMap(p => secondary && typeof p.point[secondary] === 'number' && Number.isFinite(p.point[secondary]) ? [p.y, p.point[secondary]] : [p.y]);
  const minimum = Math.min(...allValues), maximum = Math.max(...allValues);
  const pad = Math.max((maximum - minimum) * 0.18, Math.abs(maximum) * 0.04, 1);
  const low = minimum >= 0 ? Math.max(0, minimum - pad) : minimum - pad, high = maximum + pad;
  const t0 = dated[0].t, t1 = dated.at(-1).t;
  const x = t => t0 === t1 ? (left + right) / 2 : left + (t - t0) / (t1 - t0) * (right - left);
  const y = n => bottom - (n - low) / (high - low || 1) * (bottom - top);
  const path = data => data.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(2)},${y(p.y).toFixed(2)}`).join(' ');
  const ticks = Array.from({ length: 4 }, (_, i) => low + (high - low) * i / 3);
  const spansYears = new Date(t0).getUTCFullYear() !== new Date(t1).getUTCFullYear();
  const date = (t, year = false) => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'Europe/Berlin' });
  const selectedPoint = dated.find(p => p.index === selected) || dated.at(-1);
  const dots = dated.map(p => `<circle cx="${x(p.t)}" cy="${y(p.y)}" r="${p === selectedPoint ? 6 : 4}" class="chart-dot ${p === selectedPoint ? 'selected' : ''}"><title>${esc(date(p.t, true))}: ${esc(numberText(p.y))} ${esc(unit)}</title></circle>`).join('');
  const secondaryPoints = secondary ? dated.filter(p => typeof p.point[secondary] === 'number' && Number.isFinite(p.point[secondary])).map(p => ({ ...p, y: p.point[secondary] })) : [];
  return `<figure class="chart"><figcaption class="row"><b>${esc(label)}</b><span class="small muted">${esc(unit)}</span></figcaption><svg viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${safeId}-title ${safeId}-desc"><title id="${safeId}-title">${esc(label)} nel tempo</title><desc id="${safeId}-desc">${dated.length} registrazioni dal ${esc(date(t0, true))} al ${esc(date(t1, true))}. L’asse verticale va da ${esc(numberText(low))} a ${esc(numberText(high))} ${esc(unit)}. Dettagli disponibili nei pulsanti sotto il grafico.</desc>${ticks.map(n => `<line x1="${left}" x2="${right}" y1="${y(n)}" y2="${y(n)}" class="chart-grid"/><text x="${left - 8}" y="${y(n) + 4}" text-anchor="end">${esc(numberText(n))}</text>`).join('')}<path d="${path(dated)}" class="chart-line"/>${secondaryPoints.length ? `<path d="${path(secondaryPoints)}" class="chart-line average"/>` : ''}${dots}<text x="${left}" y="238">${esc(date(t0, spansYears))}</text><text x="${right}" y="238" text-anchor="end">${esc(date(t1, spansYears))}</text></svg><div class="chart-readout" aria-live="polite"><span>${esc(date(selectedPoint.t, true))}</span><strong>${esc(numberText(selectedPoint.y))} ${esc(unit)}</strong></div><div class="chart-points" role="group" aria-label="Seleziona una registrazione">${dated.map(p => `<button class="chip" aria-pressed="${p === selectedPoint}" aria-label="${esc(date(p.t, true))}: ${esc(numberText(p.y))} ${esc(unit)}" data-onclick="App.${safeAction}(${p.index})">${esc(date(p.t, spansYears))}<b>${esc(numberText(p.y))}</b></button>`).join('')}</div>${secondary ? '<p class="small muted">Linea continua: misurazioni. Linea tratteggiata: media dei valori disponibili nei 7 giorni di calendario, incluso il giorno indicato.</p>' : ''}</figure>`;
}

const muscleLabels = { chest: 'Petto', back: 'Dorso', shoulders: 'Spalle', biceps: 'Bicipiti', triceps: 'Tricipiti', quadriceps: 'Quadricipiti', hamstrings: 'Femorali', glutes: 'Glutei', calves: 'Polpacci', core: 'Addome e core', forearms: 'Avambracci e presa', posterior: 'Catena posteriore e lombari', unassigned: 'Gruppo non assegnato' };
const positiveCount = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/** Direct and secondary sets stay distinct. The map is a schematic, not an intensity scale. */
export function muscleMap(summary = [], anatomy = 'male') {
  const counts = new Map();
  for (const item of Array.isArray(summary) ? summary : []) {
    if (!item || typeof item !== 'object') continue;
    const name = item.id || item.muscle || item.group;
    if (!Object.hasOwn(muscleLabels, name)) continue;
    const primary = positiveCount(item.primarySets ?? item.directSets ?? item.sets ?? item.count);
    const secondary = positiveCount(item.secondarySets);
    const previous = counts.get(name) || { primary: 0, secondary: 0 };
    counts.set(name, { primary: previous.primary + primary, secondary: previous.secondary + secondary });
  }
  const description = name => {
    const count = counts.get(name) || { primary: 0, secondary: 0 };
    return `${muscleLabels[name]}: ${numberText(count.primary)} serie principali, ${numberText(count.secondary)} serie con coinvolgimento secondario`;
  };
  const region = (name, path) => {
    const count = counts.get(name), kind = count?.primary > 0 ? ' active primary' : count?.secondary > 0 ? ' active secondary' : '';
    return `<path d="${path}" data-muscle="${name}" class="muscle${kind}"><title>${escapeHtml(description(name))}</title></path>`;
  };
  const feminine = anatomy === 'female';
  const torso = feminine ? 'M42 54Q31 54 28 70L34 105 27 140Q35 151 50 151Q65 151 73 140L66 105 72 70Q69 54 58 54Z' : 'M38 53Q25 54 23 68L32 112 31 142Q50 151 69 142L68 112 77 68Q75 54 62 53Z';
  const figure = (back = false) => `<g transform="translate(${back ? 132 : 6},14)"><circle cx="50" cy="29" r="17" class="body-outline"/><path d="M42 46v9m16-9v9${torso}" class="body-outline"/><path d="M25 67 15 105 9 141 17 144 28 111 33 88M75 67l10 38 6 36-8 3-11-33-5-23M31 143l-3 48 4 46h13l5-78 5 78h13l4-46-3-48M32 237l-6 9h19v-9m10 0v9h19l-6-9" class="body-outline"/>${back
    ? region('back', 'M33 59 50 72 67 59 62 103 50 115 38 103Z') + region('posterior', 'm38 107 12 9 12-9 3 26H35Z') + region('glutes', 'M34 136q16-10 32 0v15H34Z') + region('hamstrings', 'm34 156 12 1-3 36H33Zm20 1 12-1 1 37H57Z')
    : region('chest', 'M30 65q10-8 19 1v23L35 86Zm21 1q9-9 19-1l-5 21-14 3Z') + region('core', 'm40 92 20 0 3 38H37Z') + region('quadriceps', 'm34 153 12 3-2 37H33Zm20 3 12-3 1 40H56Z')}
    ${region('shoulders', 'M27 58q-8 2-8 17l11 1 4-15Zm46 0q8 2 8 17l-11 1-4-15Z')}
    ${region(back ? 'triceps' : 'biceps', 'm20 81 10 2-6 26-9-3Zm60 0-10 2 6 26 9-3Z')}
    ${region('forearms', 'm15 110 8 3-7 24-5-1Zm70 0-8 3 7 24 5-1Z')}
    ${region('calves', 'M33 198h10l-2 30h-6Zm24 0h10l-2 30h-6Z')}
    <text x="50" y="267" text-anchor="middle">${back ? 'Posteriore' : 'Anteriore'}</text></g>`;
  const legend = [...counts].filter(([, count]) => count.primary + count.secondary > 0).map(([name]) => `<li>${escapeHtml(description(name))}.</li>`).join('');
  return `<figure class="muscle-map"><svg viewBox="0 0 240 292" role="img" aria-label="Gruppi muscolari coinvolti nella seduta, vista anteriore e posteriore">${figure()}${figure(true)}</svg><figcaption class="small muted">Mappa indicativa dei gruppi coinvolti. Le serie principali e il coinvolgimento secondario restano distinti; non misura stimolo o recupero del muscolo.</figcaption>${legend ? `<ul class="muscle-map-legend sr-only">${legend}</ul>` : '<p class="small muted">Nessuna serie con gruppi assegnati.</p>'}</figure>`;
}
