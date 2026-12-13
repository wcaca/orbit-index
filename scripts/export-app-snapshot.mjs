#!/usr/bin/env node
// orbit-index · 导出 App 快照：给个人生活 app 里的索引页用（静态文件，不改服务端接口）。
// 快照只含摘要级字段 + 带真实行号的 lead 片段；片段级检索仍由 CLI 承担。
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
function arg(n, d) { const i = args.indexOf('--' + n); return i >= 0 && args[i + 1] ? args[i + 1] : d; }
const indexDir = arg('index');
const outFile = arg('out');
if (!indexDir || !outFile) {
  console.error('用法：node scripts/export-app-snapshot.mjs --index <索引目录> --out <输出 json>');
  process.exit(2);
}

const entries = JSON.parse(fs.readFileSync(path.join(indexDir, 'entries.json'), 'utf8'));

function leadLines(file, max) {
  if (!file || !fs.existsSync(file)) return [];
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < Math.min(lines.length, 80) && out.length < max; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (/^[=*_\-~\s]+$/.test(t)) continue;
    out.push({ line: i + 1, text: t.slice(0, 200) });
  }
  return out;
}

const snap = entries.map(e => ({
  id: e.id,
  type: e.type,
  path: e.path,
  title: e.title,
  summary: e.summary,
  status: e.status,
  matter: e.matter,
  material: e.material,
  materialLabel: e.materialLabel,
  keywords: (e.keywords || []).slice(0, 12),
  mass: e.mass,
  effectiveMass: e.effectiveMass,
  density: e.density,
  gravity: e.gravity,
  rotationHours: e.rotationHours,
  nextReviewAt: e.nextReviewAt,
  orbitKey: e.orbitKey,
  orbitPeriodHours: e.orbitPeriodHours,
  nextSurfaceAt: e.nextSurfaceAt,
  anchors: (e.anchors || []).slice(0, 12).map(a => ({ line: a.line, text: a.text })),
  lead: leadLines(e.path, 8)
}));

fs.writeFileSync(outFile, JSON.stringify({ builtAt: new Date().toISOString(), count: snap.length, entries: snap }));
console.log('快照条目', snap.length, '→', outFile, '(' + (fs.statSync(outFile).size / 1048576).toFixed(2) + ' MB)');
