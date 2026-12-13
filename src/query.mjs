// orbit-index · 检索：BM25 为主，天体量与合力做有上限的加成
import fs from 'node:fs';
import path from 'node:path';
import { tokenize } from './tokenize.mjs';

export function loadIndex(indexDir) {
  const entries = JSON.parse(fs.readFileSync(path.join(indexDir, 'entries.json'), 'utf8'));
  const postings = JSON.parse(fs.readFileSync(path.join(indexDir, 'postings.json'), 'utf8'));
  const meta = JSON.parse(fs.readFileSync(path.join(indexDir, 'meta.json'), 'utf8'));
  let edges = { threshold: 0, edges: [] };
  try { edges = JSON.parse(fs.readFileSync(path.join(indexDir, 'edges.json'), 'utf8')); } catch {}
  return { entries, postings, meta, edges };
}

// 命中片段：从源文件里按行找命中，回行号（字节偏移可由 offsetOf 计算）。
export function findSnippets(node, terms, max = 3) {
  const file = node.path;
  if (!file || !fs.existsSync(file)) return [];
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  if (text.length > 4000000) return [];
  const lines = text.split(/\r?\n/);
  const lowerTerms = terms.map(t => t.toLowerCase()).filter(t => t.length >= 2);
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    const low = lines[i].toLowerCase();
    let score = 0;
    for (const t of lowerTerms) if (low.includes(t)) score += t.length;
    if (score > 0) hits.push({ line: i + 1, score, text: lines[i].trim().slice(0, 240) });
  }
  hits.sort((a, b) => (b.score - a.score) || (a.line - b.line));
  const out = [];
  for (const h of hits) {
    if (out.length >= max) break;
    if (out.some(o => Math.abs(o.line - h.line) < 3)) continue;
    out.push(h);
  }
  out.sort((a, b) => a.line - b.line);
  return out;
}

export function byteOffsetOf(text, lineNo) {
  if (lineNo <= 1) return 0;
  let n = 1; let idx = 0;
  while (n < lineNo) {
    const next = text.indexOf('\n', idx);
    if (next < 0) return -1;
    idx = next + 1; n++;
  }
  return idx;
}

export function search(indexDir, query, opts) {
  const o = opts || {};
  const { entries, postings, meta, edges } = loadIndex(indexDir);
  const P = o.params || {};
  const bm = (P.query && P.query.bm25) || { k1: 1.2, b: 0.75 };
  const gravityBoost = (P.query && P.query.gravityBoost) || 0.35;
  const forceBoostMax = (P.query && P.query.forceBoostMax) || 0.25;
  const statusPenalty = (P.query && P.query.statusPenalty) || { 作废: 0.35, 待定: 1.0 };
  const topK = o.topK || (P.query && P.query.defaultTopK) || 5;
  const typeFilter = o.type;
  const pathFilter = o.path;

  const qTokens = tokenize(query);
  const N = entries.length;
  const avgLen = meta.avgDocLen || 1;
  const scores = new Float64Array(N);
  const docLen = new Float64Array(N);
  for (let i = 0; i < N; i++) docLen[i] = entries[i].docLen || avgLen;
  const tfCache = new Map();
  for (const t of qTokens) {
    const pl = postings[t];
    if (!pl) continue;
    const df = pl.length;
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    for (const [i, tf] of pl) {
      const dl = docLen[i];
      const norm = 1 - bm.b + bm.b * (dl / Math.max(1, avgLen));
      scores[i] += idf * (tf * (bm.k1 + 1)) / (tf + bm.k1 * norm);
    }
  }
  // 合力加成：条目与查询的邻接边越强，越相关（有上限，不许压过语义匹配本身）
  const edgeAdj = new Map();
  const idIndex = new Map(entries.map((x, i) => [x.id, i]));
  for (const e of edges.edges) {
    const ia = idIndex.get(e.a);
    const ib = idIndex.get(e.b);
    if (ia === undefined || ib === undefined) continue;
    if (!edgeAdj.has(ia)) edgeAdj.set(ia, []);
    if (!edgeAdj.has(ib)) edgeAdj.set(ib, []);
    edgeAdj.get(ia).push(e.total);
    edgeAdj.get(ib).push(e.total);
  }
  const results = [];
  for (let i = 0; i < N; i++) {
    const n = entries[i];
    if (!scores[i]) continue;
    if (typeFilter && n.type !== typeFilter) continue;
    if (pathFilter && !String(n.path).toLowerCase().includes(String(pathFilter).toLowerCase())) continue;
    const rel = scores[i];
    const g = n.gravity || n.mass || 0;
    const gravAdj = 1 + gravityBoost * g;
    const fb = Math.min(forceBoostMax, forceBoostMax * (edgeAdj.get(i) || []).reduce((a, b) => a + b, 0) / Math.max(1, edges.edges.length));
    const penalty = statusPenalty[n.status] !== undefined ? statusPenalty[n.status] : 1;
    const final = (rel * gravAdj + fb) * penalty;
    results.push({ i, score: final, rel, gravAdj, fb, node: n });
  }
  results.sort((a, b) => (b.score - a.score) || (a.node.id < b.node.id ? -1 : 1));
  const top = results.slice(0, topK);
  const terms = qTokens.filter(t => t.length >= 2);
  for (const r of top) r.snippets = findSnippets(r.node, terms, o.snippetCount || 3);
  return { meta, query, top, total: results.length, threshold: edges.threshold };
}
