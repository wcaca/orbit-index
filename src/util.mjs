// orbit-index · 通用工具（无外部依赖）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}
export function fileStat(p) {
  try { const s = fs.statSync(p); return { bytes: s.size, mtime: s.mtime.toISOString(), mtimeMs: s.mtime.getTime() }; } catch { return { bytes: 0, mtime: null, mtimeMs: 0 }; }
}
export function walkFiles(root, opt) {
  const res = [];
  if (!fs.existsSync(root)) return res;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (opt.recursive === false) continue;
        if ((opt.excludeDirs || []).some(d => e.name === d || e.name.includes(d))) continue;
        if (e.name.startsWith('.')) continue;
        stack.push(p);
      } else {
        const ext = path.extname(e.name).toLowerCase();
        if (opt.ext && !opt.ext.includes(ext)) continue;
        if ((opt.excludeFiles || []).some(f => e.name === f || e.name.includes(f))) continue;
        res.push(p);
      }
    }
  }
  res.sort();
  return res;
}
export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}
export function sha256(text) { return crypto.createHash('sha256').update(text).digest('hex'); }
export function nowIso() { return new Date().toISOString(); }
export function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
export function median(nums) {
  if (!nums.length) return 0;
  const a = nums.slice().sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}
export function quantile(nums, q) {
  if (!nums.length) return 0;
  const a = nums.slice().sort((x, y) => x - y);
  const pos = clamp(q, 0, 1) * (a.length - 1);
  const lo = Math.floor(pos); const hi = Math.ceil(pos);
  if (lo === hi) return a[lo];
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}
export function minMax(vals) {
  let lo = Infinity; let hi = -Infinity;
  for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!isFinite(lo) || hi - lo < 1e-12) return vals.map(() => (vals.length ? 0.5 : 0));
  return vals.map(v => (v - lo) / (hi - lo));
}
