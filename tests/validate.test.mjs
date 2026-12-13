import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEntry, TYPES, STATUSES } from '../src/validate.mjs';

const good = {
  id: 'manual::x::1', type: '结论', path: '/tmp/x.md', title: '标题',
  summary: '一句话说明', keywords: ['a', 'b'], status: '现行',
  statusEvidence: ['2026-01-01 实测'], matter: '事项A'
};

test('合法条目通过校验', () => {
  const v = validateEntry(good, {});
  assert.equal(v.ok, true, JSON.stringify(v.errors));
});

test('缺字段被拒', () => {
  const bad = Object.assign({}, good);
  delete bad.keywords;
  const v = validateEntry(bad, {});
  assert.equal(v.ok, false);
  assert.ok(v.errors.some(e => /keywords/.test(e)));
});

test('类型与状态取值受限', () => {
  assert.equal(validateEntry(Object.assign({}, good, { type: '乱写' }), {}).ok, false);
  assert.equal(validateEntry(Object.assign({}, good, { status: '未知' }), {}).ok, false);
});

test('keywords 至少一项且不为空', () => {
  assert.equal(validateEntry(Object.assign({}, good, { keywords: [] }), {}).ok, false);
  assert.equal(validateEntry(Object.assign({}, good, { keywords: ['a', ''] }), {}).ok, false);
});

test('路径存在性可校验', () => {
  const v = validateEntry(Object.assign({}, good, { path: '/definitely/not/here.md' }), { pathExists: () => false });
  assert.equal(v.ok, false);
  assert.ok(v.errors.some(e => /path 不存在/.test(e)));
});

test('id 字符集受限', () => {
  assert.equal(validateEntry(Object.assign({}, good, { id: 'bad id with spaces' }), {}).ok, false);
});

test('词表常量非空', () => {
  assert.ok(TYPES.length > 0 && STATUSES.length > 0);
});
