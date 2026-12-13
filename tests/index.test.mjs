import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildNodes, loadSpaces } from '../src/pipeline.mjs';
import { computeCelestial, assignMaterials, computeForces, collectReferences, writeIndex } from '../src/pipeline2.mjs';
import { search } from '../src/query.mjs';
import { sha256, canonicalJson } from '../src/util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

function loadParams() {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'params.json'), 'utf8'));
  return raw.params;
}

function buildSample() {
  const params = loadParams();
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'sources.example.json'), 'utf8'));
  sources.baseDir = ROOT;
  const spaces = loadSpaces(sources);
  const nodes = buildNodes(sources, spaces);
  assignMaterials(nodes);
  const ctx = { params, nowMs: Date.UTC(2026, 0, 10) };
  const orbits = computeCelestial(nodes, ctx);
  const refs = collectReferences(nodes);
  const forces = computeForces(nodes, ctx, refs);
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-test-'));
  writeIndex(outDir, nodes, orbits, forces, ctx);
  return { nodes, orbits, forces, outDir, params };
}

test('示例语料能构建出条目并带天体量', () => {
  const r = buildSample();
  assert.ok(r.nodes.length >= 5, '条目数 ' + r.nodes.length);
  for (const n of r.nodes) {
    assert.ok(typeof n.mass === 'number', n.id + ' 缺 mass');
    assert.ok(typeof n.effectiveMass === 'number', n.id + ' 缺 effectiveMass');
    assert.ok(typeof n.density === 'number', n.id + ' 缺 density');
    assert.ok(typeof n.gravity === 'number', n.id + ' 缺 gravity');
    assert.ok(typeof n.rotationHours === 'number', n.id + ' 缺 rotationHours');
    assert.ok(typeof n.orbitPeriodHours === 'number', n.id + ' 缺 orbitPeriodHours');
    assert.ok(n.nextReviewAt && n.nextSurfaceAt, n.id + ' 缺复访时间');
    assert.ok(MATERIAL_LABEL_OK(n), n.id + ' 缺材质');
  }
});

function MATERIAL_LABEL_OK(n) { return !!n.material && !!n.materialLabel && !!n.materialRule; }

test('作废条目按文件头标记判定，不按 mtime', () => {
  const r = buildSample();
  const dead = r.nodes.filter(n => n.status === '作废');
  assert.ok(dead.length >= 1, '应至少有一条作废条目');
  assert.ok(dead.some(n => /取代/.test(n.statusEvidence.join(''))), '作废依据应来自取代标记');
});

test('两次构建逐位一致', () => {
  const a = buildSample();
  const b = buildSample();
  const ha = sha256(canonicalJson(a.nodes.map(n => { const c = Object.assign({}, n); delete c.mtimeMs; return c; })));
  const hb = sha256(canonicalJson(b.nodes.map(n => { const c = Object.assign({}, n); delete c.mtimeMs; return c; })));
  assert.equal(ha, hb);
});

test('检索返回 top-k 与带行号的命中片段', () => {
  const r = buildSample();
  const res = search(r.outDir, '卡片 形状', { topK: 3, params: r.params });
  assert.ok(res.top.length >= 1);
  assert.ok(res.top[0].snippets.length >= 1, '应有命中片段');
  assert.ok(res.top[0].snippets[0].line >= 1);
});

test('合力边成图且每条边有四力分解', () => {
  const r = buildSample();
  for (const e of r.forces.edges) {
    assert.ok(typeof e.total === 'number');
    assert.ok(['gravity', 'electromagnetic', 'strong', 'weak'].every(k => typeof e[k] === 'number'));
  }
});
