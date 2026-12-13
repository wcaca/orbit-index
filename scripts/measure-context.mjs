#!/usr/bin/env node
// orbit-index · 上下文体积量化对照：有索引（只取命中片段） vs 无索引（整篇入上下文）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { search, loadIndex } from '../src/query.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const indexDir = process.argv[2];
const params = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'config', 'params.json'), 'utf8')).params;
const queries = process.argv.slice(3);

// 中文文本的经验换算：约 1 token ≈ 1.6 个中文字符（保守取 1.5）
const CHARS_PER_TOKEN = 1.5;

function fileSize(p) {
  try { return fs.statSync(p).size; } catch { return 0; }
}

const rows = [];
for (const q of queries) {
  const r = search(indexDir, q, { topK: 5, params, snippetCount: 3 });
  let snippetChars = 0;
  const snippetLines = [];
  for (const t of r.top) {
    for (const s of (t.snippets || [])) { snippetChars += s.text.length; snippetLines.push(t.node.path + ':' + s.line); }
  }
  // 无索引情形：命中条目的整篇文件都进上下文（去重）
  const seen = new Set();
  let fullChars = 0;
  for (const t of r.top) {
    if (seen.has(t.node.path)) continue;
    seen.add(t.node.path);
    fullChars += fileSize(t.node.path);
  }
  rows.push({
    query: q,
    hits: r.top.length,
    snippetChars,
    snippetTokens: Math.round(snippetChars / CHARS_PER_TOKEN),
    fullChars,
    fullTokens: Math.round(fullChars / CHARS_PER_TOKEN),
    savedChars: fullChars - snippetChars,
    savedPct: fullChars ? +(100 * (1 - snippetChars / fullChars)).toFixed(1) : 0,
    snippetLines
  });
}

console.log('查询\t命中\t片段字符\t片段token\t整篇字符\t整篇token\t省下%\t可直取片段数');
let sc = 0; let fc = 0;
for (const r of rows) {
  sc += r.snippetChars; fc += r.fullChars;
  console.log(r.query + '\t' + r.hits + '\t' + r.snippetChars + '\t' + r.snippetTokens + '\t' + r.fullChars + '\t' + r.fullTokens + '\t' + r.savedPct + '%\t' + r.snippetLines.length);
}
console.log('合计\t\t' + sc + '\t' + Math.round(sc / CHARS_PER_TOKEN) + '\t' + fc + '\t' + Math.round(fc / CHARS_PER_TOKEN) + '\t' + (fc ? (100 * (1 - sc / fc)).toFixed(1) : 0) + '%');
