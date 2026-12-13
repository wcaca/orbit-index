import test from 'node:test';
import assert from 'node:assert/strict';
import { electromagneticEdges, strongEdges, weakEdges, gravityEdges, composeEdges } from '../src/forces.mjs';

const params = {
  forces: {
    gravity: { G: 1.0, wSemantic: 1.0, wStructural: 0.35, epsilon: 0.05, minSimilarity: 0.1 },
    electromagnetic: { relationWeight: { import: 1.0, 'path-mention': 0.7 } },
    strong: { w: 0.9, rankDecay: 1.0 },
    weak: { w: 0.25, timeTauDays: 30, sameOrbitBonus: 1.4, maxCoocur: 40 },
    saturate: { k: 0.35 },
    combine: { w_gravity: 1.0, w_electromagnetic: 1.2, w_strong: 0.8, w_weak: 0.5 }
  }
};

test('电磁力有方向：A 引 B 不等于 B 引 A', () => {
  const refs = [{ from: 'a', to: 'b', relation: 'import', count: 1 }];
  const edges = electromagneticEdges([], refs, { params });
  assert.equal(edges.length, 1);
  assert.equal(edges[0].from, 'a');
  assert.equal(edges[0].to, 'b');
});

test('强作用只在强耦合适用材质之间成立', () => {
  const nodes = [
    { id: 'a', sourceFile: 'f.md', material: 'doc', mass: 1, orbitKey: 'm', mtimeMs: 0 },
    { id: 'b', sourceFile: 'f.md', material: 'doc', mass: 1, orbitKey: 'm', mtimeMs: 0 }
  ];
  assert.equal(strongEdges(nodes, { params }).length, 0);
  nodes.forEach(n => { n.material = 'decision'; });
  assert.equal(strongEdges(nodes, { params }).length, 1);
});

test('合力合成含饱和的强作用', () => {
  const edges = [
    { from: 'a', to: 'b', type: 'strong', strength: 10 },
    { from: 'a', to: 'b', type: 'gravity', strength: 0.1 }
  ];
  const out = composeEdges(edges, { params });
  assert.equal(out.length, 1);
  assert.ok(out[0].strongSaturated < out[0].strong, '强作用应被饱和压缩');
  assert.ok(out[0].total > 0);
});

test('引力随质量与距离变化', () => {
  const nodes = [
    { id: 'a', scope: 's', mass: 1.0, topTerms: ['卡片', '形状', '视觉'] },
    { id: 'b', scope: 's', mass: 1.0, topTerms: ['卡片', '形状', '视觉'] },
    { id: 'c', scope: 's', mass: 1.0, topTerms: ['完全不同', '别的', '内容'] }
  ];
  const edges = gravityEdges(nodes, { params });
  const ab = edges.find(e => (e.from === 'a' && e.to === 'b') || (e.from === 'b' && e.to === 'a'));
  const ac = edges.find(e => (e.from === 'a' && e.to === 'c') || (e.from === 'c' && e.to === 'a'));
  assert.ok(ab, '相近应成边');
  if (ac) assert.ok(ab.strength > ac.strength, '更近的应更强');
});
