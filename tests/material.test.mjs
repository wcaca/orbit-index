import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMaterial, MATERIALS } from '../src/material.mjs';

function node(id, path, extra) {
  return Object.assign({ id, path: path, indexText: '', head: '' }, extra || {});
}

test('材质判定：扩展名规则', () => {
  assert.equal(detectMaterial(node('a', 'src/app.js'), {}).material, 'code');
  assert.equal(detectMaterial(node('b', 'conf/settings.json'), {}).material, 'config');
  assert.equal(detectMaterial(node('c', 'data/events.jsonl'), {}).material, 'data');
  assert.equal(detectMaterial(node('d', 'pic/a.png'), {}).material, 'material');
});

test('材质判定：路径约定优先于扩展名', () => {
  assert.equal(detectMaterial(node('a', 'docs/长期工作台账/台账.md'), {}).material, 'ledger');
  assert.equal(detectMaterial(node('b', 'docs/信息卡契约.md'), {}).material, 'contract');
});

test('材质判定：首部声明优先', () => {
  const d = detectMaterial(node('a', 'x.js', { head: '材质：decision' }), {});
  assert.equal(d.material, 'decision');
  assert.match(d.rule, /首部声明/);
});

test('材质判定：文档名特征', () => {
  assert.equal(detectMaterial(node('a', 'docs/某次实测报告.md'), {}).material, 'report');
  assert.equal(detectMaterial(node('b', 'docs/口径说明.md'), {}).material, 'contract');
});

test('材质表字段完整', () => {
  for (const k of Object.keys(MATERIALS)) {
    const m = MATERIALS[k];
    assert.ok(m.label && m.aging && m.graphic, k + ' 缺字段');
    assert.equal(typeof m.strongCoupled, 'boolean', k + ' strongCoupled 必须是布尔');
  }
});
