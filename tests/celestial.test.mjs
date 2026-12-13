import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMass, computeGravity, computeRotation, computeOrbits, changeEvents } from '../src/celestial.mjs';

const params = {
  mass: { w: { size: 0.25, link: 0.25, scope: 0.25, act: 0.25 }, scopeLevel: { s: 1.0 } },
  gravity: { w_inbound: 0.5 },
  rotation: { min_hours: 1, max_hours: 720 },
  orbit: { periodFactor: 3, min_hours: 6, max_hours: 2160, cadenceBuckets: [{ label: '每日回浮', max_hours: 24 }] }
};

function mk(id, bytes, inbound, scope, ageH) {
  return { id, sizeBytes: bytes, inboundLinks: inbound, scope: scope || 's', mtimeMs: Date.now() - ageH * 3600000, changeEvents: 2, orbitKey: 'm1', matter: 'm1', activityScore: 0 };
}

test('质量落在 [0,1] 且随体量单调', () => {
  const nodes = [mk('a', 100, 0), mk('b', 100000, 0), mk('c', 100000, 5)];
  computeMass(nodes, { params });
  for (const n of nodes) { assert.ok(n.mass >= 0 && n.mass <= 1, n.id); }
  assert.ok(nodes[1].mass > nodes[0].mass);
  assert.ok(nodes[2].mass > nodes[1].mass);
});

test('自转周期被钳在区间内且可复算', () => {
  const nodes = [mk('a', 10, 0, 's', 100000)];
  computeRotation(nodes, { params, nowMs: Date.now() });
  assert.equal(nodes[0].rotationHours, params.rotation.max_hours);
});

test('轨道有引力中心与公转周期', () => {
  const nodes = [mk('a', 100, 0), mk('b', 100000, 3), mk('c', 50, 0)];
  computeMass(nodes, { params });
  computeRotation(nodes, { params, nowMs: Date.now() });
  const orbits = computeOrbits(nodes, { params, nowMs: Date.now() });
  assert.equal(orbits.length, 1);
  assert.equal(orbits[0].centerId, 'b');
  assert.ok(nodes.every(n => n.orbitKey === 'm1'));
  assert.ok(nodes.every(n => typeof n.nextSurfaceAt === 'string'));
});

test('变更次数估计可数日期', () => {
  assert.equal(changeEvents('没有日期'), 1);
  assert.equal(changeEvents('2026-01-01 与 2026-01-02 与 2026-01-03'), 3);
});
