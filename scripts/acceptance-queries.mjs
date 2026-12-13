#!/usr/bin/env node
// orbit-index · 验收：对一组真实查询输出 top-5 命中对照（路径 + 首条命中片段 + 天体量）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { search } from '../src/query.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const indexDir = process.argv[2];
const params = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'config', 'params.json'), 'utf8')).params;
const queries = process.argv.slice(3);

for (const q of queries) {
  const r = search(indexDir, q, { topK: 5, params, snippetCount: 3 });
  console.log('### ' + q + '   （命中 ' + r.total + '）');
  r.top.forEach((t, i) => {
    const n = t.node;
    const sn = (t.snippets && t.snippets[0]) ? ('L' + t.snippets[0].line + ' ' + t.snippets[0].text.slice(0, 78)) : '（无片段）';
    console.log('  ' + (i + 1) + '. ' + n.path.replace(/\\/g, '/') + ' | ' + n.type + '/' + n.materialLabel + '/' + n.status);
    console.log('      ' + sn);
    console.log('      质量' + n.mass + ' 有效质量' + n.effectiveMass + ' 密度' + n.density + ' 引力' + n.gravity + ' 自转' + n.rotationHours + 'h 公转' + n.orbitPeriodHours + 'h');
  });
  console.log('');
}
