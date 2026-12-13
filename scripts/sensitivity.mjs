#!/usr/bin/env node
// orbit-index · 参数敏感性分析：对每个权重做单参数扰动，报告排名漂移与图规模变化。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../src/cli.mjs';
import { search } from '../src/query.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

const sources = process.argv[2] || path.join(ROOT, 'config', 'sources.example.json');
const out = process.argv[3] || path.join(ROOT, '.tmp', 'sens-index');
const queries = (process.argv[4] || '卡片,形状,视觉,渲染').split(',');
const DELTA = 0.3;

function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

function perturb(params, pathStr, factor) {
  const p = deepClone(params);
  const parts = pathStr.split('.');
  let cur = p;
  for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
  const last = parts[parts.length - 1];
  if (typeof cur[last] !== 'number') return null;
  cur[last] = +(cur[last] * factor).toFixed(8);
  return p;
}

const TARGETS = ['query.gravityBoost', 'forces.combine.w_electromagnetic', 'forces.combine.w_strong',
  'forces.combine.w_weak', 'forces.combine.w_gravity', 'forces.edge.autoQuantile',
  'mass.w.size', 'mass.w.link', 'density.densityPenalty'];

function runWith(params, label) {
  const r = build({ sources, out: out + '-' + label, params });
  const ranks = [];
  for (const q of queries) {
    const res = search(out + '-' + label, q, { topK: 5, params });
    ranks.push(res.top.map(t => t.node.id));
  }
  return { edgeCount: r.forces.edges.length, ranks };
}

const baseParams = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'params.json'), 'utf8')).params;
const base = runWith(baseParams, 'base');
console.log('基准：边数 ' + base.edgeCount);
for (const q of queries) console.log('  基准 top5 [' + q + '] ' + base.ranks[queries.indexOf(q)].join(' | '));

const rows = [];
for (const t of TARGETS) {
  for (const factor of [1 - DELTA, 1 + DELTA]) {
    const p = perturb(baseParams, t, factor);
    if (!p) continue;
    const r = runWith(p, 'p');
    let drift = 0;
    for (let i = 0; i < base.ranks.length; i++) {
      const a = base.ranks[i]; const b = r.ranks[i];
      for (let k = 0; k < Math.min(a.length, b.length); k++) if (a[k] !== b[k]) drift++;
    }
    rows.push({ param: t, factor, edgeCount: r.edgeCount, edgeDelta: r.edgeCount - base.edgeCount, rankDrift: drift });
  }
}
console.log('');
console.log('参数'.padEnd(34) + '扰动'.padEnd(10) + '边数变化'.padEnd(12) + '名次漂移');
for (const r of rows) {
  console.log(r.param.padEnd(34) + ('×' + r.factor).padEnd(10) +
    ((r.edgeDelta > 0 ? '+' : '') + r.edgeDelta).padEnd(12) + r.rankDrift);
}
