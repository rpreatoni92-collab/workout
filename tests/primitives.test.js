import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, numberText, durationText, avatarSvg, lineChart, muscleMap } from '../src/ui/primitives.js';
import { Analytics } from '../src/domain/analytics.js';

const positions = html => [...html.matchAll(/<circle cx="([\d.\-]+)" cy="([\d.\-]+)" r="[46]" class="chart-dot/g)].map(match => ({ x: Number(match[1]), y: Number(match[2]) }));
const point = (day, load) => ({ date: `2026-11-${String(day).padStart(2, '0')}T12:00:00Z`, load });

test('Unknown numeric and duration values never appear as an invented zero', () => {
  for (const value of [null, undefined, '', '  ', false, true, [], {}, NaN, Infinity, 'invalid']) assert.equal(numberText(value), '—');
  assert.equal(numberText(0), '0'); assert.equal(numberText('0'), '0'); assert.equal(numberText(2.5), '2,5');
  assert.equal(durationText(0), '00:00'); assert.equal(durationText(3605), '01:00:05'); assert.equal(durationText(-5), '00:00');
  assert.equal(durationText(NaN), '—'); assert.equal(durationText(Infinity), '—'); assert.equal(durationText(null), '—');
});

test('Chart x positions follow actual elapsed dates and keep original observation indices', () => {
  const html = lineChart([point(11, 60), point(1, 40), point(2, 45)], { selected: 2 });
  const dots = positions(html);
  assert.equal(dots.length, 3);
  assert.equal(dots[0].x, 51); assert.equal(dots[2].x, 594);
  assert.ok(Math.abs(dots[1].x - (51 + (594 - 51) / 10)) < 0.00001);
  const actions = [...html.matchAll(/data-onclick="App\.selectChartPoint\((\d+)\)"/g)].map(match => Number(match[1]));
  assert.deepEqual(actions, [1, 2, 0]);
  assert.match(html, /aria-pressed="true"[^>]+data-onclick="App\.selectChartPoint\(2\)"/);
});

test('Missing readings, numeric strings and invalid dates are omitted, while actual zero remains', () => {
  const html = lineChart([point(1, null), point(2, undefined), point(3, '40'), point(4, NaN), point(5, 0), { date: 'not-a-date', load: 50 }, { date: null, load: 55 }]);
  assert.equal(positions(html).length, 1);
  assert.match(html, /1 registrazioni/);
  assert.match(html, /<strong>0 kg<\/strong>/);
  assert.match(lineChart([point(1, null)]), /Nessun valore confrontabile/);
  assert.match(lineChart(null), /Nessun valore confrontabile/);
});

test('Single-date, constant-zero and signed datasets keep valid chart coordinates', () => {
  for (const input of [[point(1, 60)], [point(1, 0), point(1, 0)], [point(1, -3), point(2, -1)]]) {
    const html = lineChart(input), dots = positions(html);
    assert.ok(dots.length);
    assert.ok(dots.every(dot => dot.x >= 51 && dot.x <= 594 && dot.y >= 23 && dot.y <= 208));
    assert.doesNotMatch(html, /NaN|Infinity/);
  }
});

test('Chart labels, units and arbitrary content are escaped; command and id cannot inject attributes', () => {
  const payload = '"><img src=x onerror=alert(1)>';
  const html = lineChart([point(1, 40)], { label: payload, unit: payload, id: payload, action: 'bad(0);App.deleteAll' });
  assert.doesNotMatch(html, /<img|onerror="|App\.deleteAll/);
  assert.match(html, /&lt;img/);
  assert.match(html, /aria-labelledby="progress-title progress-desc"/);
  assert.match(html, /data-onclick="App.selectChartPoint\(0\)"/);
  assert.equal(escapeHtml('<&>"\''), '&lt;&amp;&gt;&quot;&#39;');
});

test('Long-term chart axes and accessible readout include years', () => {
  const html = lineChart([{ date: '2025-11-01', load: 40 }, { date: '2026-11-01', load: 60 }]);
  assert.match(html, /<text x="51" y="238">[^<]*2025<\/text>/);
  assert.match(html, /<text x="594" y="238" text-anchor="end">[^<]*2026<\/text>/);
  assert.match(html, /aria-live="polite"/);
});

test('A seven-day series plots only known averages and preserves the same date coordinates', () => {
  const html = lineChart([{ ...point(1, 80), average: null }, { ...point(2, 79), average: 79.5 }, { ...point(11, 78), average: 78 }], { secondary: 'average' });
  const average = html.match(/<path d="([^"]+)" class="chart-line average"/)[1];
  assert.equal((average.match(/[ML]/g) || []).length, 2);
  assert.match(html, /incluso il giorno indicato/);
});

test('Muscle map consumes actual Analytics primarySets and secondarySets without conflating them', () => {
  const summary = Analytics.muscleSummary({ exercises: [{ primaryMuscles: ['chest'], secondaryMuscles: ['triceps', 'shoulders'], actual: [{ done: true }, { done: true }, { done: false }] }] });
  const html = muscleMap(summary);
  assert.match(html, /data-muscle="chest" class="muscle active primary"/);
  assert.match(html, /data-muscle="triceps" class="muscle active secondary"/);
  assert.match(html, /data-muscle="quadriceps" class="muscle"/);
  assert.match(html, /Petto: 2 serie principali, 0 serie con coinvolgimento secondario/);
  assert.match(html, /Tricipiti: 0 serie principali, 2 serie con coinvolgimento secondario/);
});

test('Unknown groups, invalid counts and malicious names cannot activate or inject anatomy paths', () => {
  const html = muscleMap([{ id: '"><script>alert(1)</script>', primarySets: 5 }, { id: 'back', primarySets: NaN }, { id: 'core', secondarySets: Infinity }]);
  assert.doesNotMatch(html, /<script|muscle active/);
  assert.match(html, /Nessuna serie/);
  assert.match(muscleMap(null), /Nessuna serie/);
});

test('Anatomy choice affects outlines only, keeps both views and all measured counts', () => {
  const summary = [{ id: 'glutes', primarySets: 3, secondarySets: 2 }];
  const male = muscleMap(summary, 'male'), female = muscleMap(summary, 'female');
  assert.notEqual(male, female);
  for (const html of [male, female]) {
    assert.match(html, /Anteriore/); assert.match(html, /Posteriore/);
    assert.match(html, /Glutei: 3 serie principali, 2 serie con coinvolgimento secondario/);
  }
});

test('Avatar choices are fixed paths and unsupported values safely use the original icon', () => {
  for (const name of ['iron', 'wolf', 'eagle', 'bull']) assert.match(avatarSvg(name), /<svg/);
  assert.equal(avatarSvg('__proto__'), avatarSvg('iron'));
  assert.equal(avatarSvg('<script>'), avatarSvg('iron'));
});
