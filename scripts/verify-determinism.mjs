#!/usr/bin/env node
// orbit-index · 确定性校验：同一份输入连跑两次，规范化哈希必须一致。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../src/cli.mjs';
import { sha256, canonicalJson } from '../src/util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

const sourcesArg = process.argv[2] || path.join(ROOT, 'config', 'sources.example.json');
const outArg = process.argv[3] || path.join(ROOT, '.tmp', 'verify-index');

function run() {
  const r = build({ sources: sourcesArg, out: outArg, nowMs: Date.UTC(2026, 0, 10) });
  const entries = JSON.parse(fs.readFileSync(path.join(outArg, 'entries.json'), 'utf8'));
  const edges = JSON.parse(fs.readFileSync(path.join(outDir(outArg), 'edges.json'), 'utf8'));
  const stripped = entries.map(e => { const c = Object.assign({}, e); delete c.mtimeMs; return c; });
  return { hash: sha256(canonicalJson(stripped)), edgesHash: sha256(canonicalJson(edges)), count: entries.length, r };
}
function outDir(d) { return d; }

const a = run();
const b = run();
console.log('条目数', a.count);
console.log('entries 哈希', a.hash);
console.log('edges  哈希', a.edgesHash);
if (a.hash !== b.hash || a.edgesHash !== b.edgesHash) {
  console.error('不一致：确定性校验失败');
  process.exit(1);
}
console.log('确定性校验：一致');
