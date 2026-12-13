// orbit-index · 条目字段校验：人工补写条目入库前必过这一关。
// 规则：字段缺失 / 类型不符 / 路径不存在 → 报错并跳过该条目，不静默入库。

export const TYPES = ['页面', '源码', '文档', '决策', '结论', '待定'];
export const STATUSES = ['现行', '作废', '待定'];

const REQUIRED = [
  { field: 'id', type: 'string', max: 200 },
  { field: 'type', type: 'enum', values: TYPES },
  { field: 'path', type: 'string', max: 1000 },
  { field: 'title', type: 'string', max: 200 },
  { field: 'summary', type: 'string', max: 400 },
  { field: 'keywords', type: 'array', minItems: 1, itemMax: 80 },
  { field: 'status', type: 'enum', values: STATUSES },
  { field: 'statusEvidence', type: 'array', minItems: 1, itemMax: 200 },
  { field: 'matter', type: 'string', max: 120 }
];

export function validateEntry(entry, opts) {
  const o = opts || {};
  const errors = [];
  if (!entry || typeof entry !== 'object') {
    return { ok: false, errors: ['条目不是对象'] };
  }
  for (const spec of REQUIRED) {
    const v = entry[spec.field];
    if (v === undefined || v === null || v === '') {
      errors.push('缺字段 ' + spec.field);
      continue;
    }
    if (spec.type === 'string' && typeof v !== 'string') { errors.push(spec.field + ' 必须是字符串'); continue; }
    if (spec.type === 'array' && !Array.isArray(v)) { errors.push(spec.field + ' 必须是数组'); continue; }
    if (spec.type === 'enum' && !spec.values.includes(v)) { errors.push(spec.field + ' 取值非法（应为 ' + spec.values.join('/') + '）'); continue; }
    if (spec.type === 'string' && spec.max && v.length > spec.max) { errors.push(spec.field + ' 超过 ' + spec.max + ' 字'); continue; }
    if (spec.type === 'array') {
      if (spec.minItems && v.length < spec.minItems) { errors.push(spec.field + ' 至少 ' + spec.minItems + ' 项'); continue; }
      if (spec.itemMax && v.some(x => typeof x !== 'string' || x.length > spec.itemMax)) { errors.push(spec.field + ' 元素必须是短字符串'); continue; }
      if (v.some(x => !String(x || '').trim())) { errors.push(spec.field + ' 有空元素'); continue; }
    }
  }
  // id 允许：字母数字、CJK、: - _ . / \
  if (typeof entry.id === 'string' && entry.id && !/^[A-Za-z0-9\u3400-\u9fff_:\-./\\]+$/.test(entry.id)) {
    errors.push('id 只允许字母数字、中文与 : - _ . / \\');
  }
  if (o.pathExists) {
    if (typeof entry.path === 'string' && entry.path && !o.pathExists(entry.path)) {
      errors.push('path 不存在：' + entry.path);
    }
  }
  return { ok: errors.length === 0, errors };
}
