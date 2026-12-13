// orbit-index · 四项基本力（借用的类比语言，操作定义见 docs/ALGORITHM.md）
// gravity(引力/长程) / electromagnetic(电磁/短程定向) / strong(强作用/紧耦合) / weak(弱作用/共现)
import { clamp, minMax, quantile } from './util.mjs';
import { MATERIALS } from './material.mjs';

export const FORCE_TYPES = ['gravity', 'electromagnetic', 'strong', 'weak'];

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const t of small) if (big.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

export function termSets(nodes) {
  const m = new Map();
  for (const n of nodes) m.set(n.id, new Set(n.topTerms || []));
  return m;
}

// ---- 电磁力：显式指向（A 引 B 与 B 引 A 不等价） ----
// strength = relationWeight × min(1, 1/log2(2+refs))，方向由引用方决定。
export function electromagneticEdges(nodes, refs, ctx) {
  const P = ctx.params.forces.electromagnetic;
  const edges = [];
  for (const r of refs) {
    const w = P.relationWeight[r.relation];
    if (w === undefined) continue;
    const s = w * (1 / Math.log2(2 + r.count));
    edges.push({ from: r.from, to: r.to, type: 'electromagnetic', strength: +s.toFixed(6), relation: r.relation, count: r.count });
  }
  return edges;
}

// ---- 强作用：同一文件/同一记录内的紧耦合块（拆开就没意义） ----
// strength = w · 1/(1+Δrank)，同一 sourceFile 的条目成簇。
export function strongEdges(nodes, ctx) {
  const P = ctx.params.forces.strong;
  const groups = new Map();
  for (const n of nodes) {
    if (!n.sourceFile) continue;
    // 强作用只在强耦合适用材质之间成立（code/decision/contract/config）
    if (!MATERIALS[n.material || 'other'].strongCoupled) continue;
    if (!groups.has(n.sourceFile)) groups.set(n.sourceFile, []);
    groups.get(n.sourceFile).push(n);
  }
  const edges = [];
  for (const [file, members] of groups) {
    if (members.length < 2) continue;
    members.sort((a, b) => (a.id < b.id ? -1 : 1));
    for (let i = 0; i + 1 < members.length; i++) {
      const a = members[i]; const b = members[i + 1];
      edges.push({
        from: a.id, to: b.id, type: 'strong',
        strength: +(P.w / (1 + P.rankDecay)).toFixed(6),
        relation: 'same-source-file', count: members.length
      });
    }
  }
  return edges;
}

// ---- 弱作用：共现（同关键词/同轨道/同时间窗/偶然同名），强度低 ----
// strength = w · 衰减因子：同关键词 exp(-|Δlog2(orbitRank)|)、同时间窗 exp(-Δdays/τ)
export function weakEdges(nodes, ctx) {
  const P = ctx.params.forces.weak;
  const edges = [];
  // 弱作用多发生在同材质共现上：按「材质 + 词项」分组
  const byTerm = new Map();
  for (const n of nodes) {
    const mat = n.material || 'other';
    for (const t of (n.weakTerms || [])) {
      const key = mat + '\u0000' + t;
      if (!byTerm.has(key)) byTerm.set(key, []);
      byTerm.get(key).push(n);
    }
  }
  const seen = new Set();
  for (const [groupKey, members] of byTerm) {
    if (members.length < 2 || members.length > P.maxCoocur) continue;
    const term = groupKey.split('\u0000')[1];
    members.sort((a, b) => (a.id < b.id ? -1 : 1));
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const a = members[i]; const b = members[j];
        const key = a.id + '|' + b.id + '|' + term;
        if (seen.has(key)) continue;
        seen.add(key);
        const dDays = Math.abs((a.mtimeMs || 0) - (b.mtimeMs || 0)) / 86400000;
        const timeDecay = Math.exp(-dDays / P.timeTauDays);
        const sameOrbit = a.orbitKey === b.orbitKey ? P.sameOrbitBonus : 1;
        edges.push({
          from: a.id, to: b.id, type: 'weak',
          strength: +(P.w * timeDecay * sameOrbit).toFixed(6),
          relation: 'cooccur:' + term, count: members.length
        });
      }
    }
  }
  return edges;
}

// ---- 引力（长程、普遍、随质量与距离衰减） ----
// F = G · m_i·m_j / (r² + ε)，r = 语义距离（1 - Jaccard(topTerms)）与结构距离的加权。
export function gravityEdges(nodes, ctx) {
  const P = ctx.params.forces.gravity;
  const sets = termSets(nodes);
  const ids = nodes.map(n => n.id);
  const byId = new Map(nodes.map(n => [n.id, n]));
  const edges = [];
  const seen = new Set();
  for (let i = 0; i < ids.length; i++) {
    const a = byId.get(ids[i]);
    const aTerms = sets.get(a.id);
    if (!aTerms || !aTerms.size) continue;
    for (let j = i + 1; j < ids.length; j++) {
      const b = byId.get(ids[j]);
      const sim = jaccard(aTerms, sets.get(b.id));
      if (sim < P.minSimilarity) continue;
      const key = a.id + '|' + b.id;
      if (seen.has(key)) continue;
      seen.add(key);
      const struct = a.scope === b.scope ? 0 : 1;
      const r = clamp(P.wSemantic * (1 - sim) + P.wStructural * struct, 0.05, 4);
      const s = P.G * a.mass * b.mass / (r * r + P.epsilon);
      edges.push({ from: a.id, to: b.id, type: 'gravity', strength: +s.toFixed(8), similarity: +sim.toFixed(4) });
    }
  }
  return edges;
}

// ---- 合力合成 ----
// total = w_g·F_g + w_em·F_em + w_s·saturate(F_s) + w_w·F_w
// 强作用做饱和：saturate(x) = k·x/(x+k)，避免紧耦合块压过语义匹配本身。
export function composeEdges(edges, ctx) {
  const P = ctx.params.forces;
  const map = new Map();
  for (const e of edges) {
    const key = e.from < e.to ? e.from + '|' + e.to : e.to + '|' + e.from;
    if (!map.has(key)) map.set(key, { a: e.from < e.to ? e.from : e.to, b: e.to < e.from ? e.to : e.from, parts: {} });
    const rec = map.get(key);
    rec.parts[e.type] = (rec.parts[e.type] || 0) + e.strength;
    rec.raw = rec.raw || [];
    rec.raw.push(e);
  }
  const out = [];
  for (const rec of map.values()) {
    const g = rec.parts.gravity || 0;
    const em = rec.parts.electromagnetic || 0;
    const sRaw = rec.parts.strong || 0;
    const sSat = P.saturate.k * sRaw / (sRaw + P.saturate.k);
    const w = rec.parts.weak || 0;
    const total = P.combine.w_gravity * g + P.combine.w_electromagnetic * em + P.combine.w_strong * sSat + P.combine.w_weak * w;
    out.push({ a: rec.a, b: rec.b, gravity: +g.toFixed(8), electromagnetic: +em.toFixed(6), strong: +sRaw.toFixed(6), strongSaturated: +sSat.toFixed(6), weak: +w.toFixed(6), total: +total.toFixed(8) });
  }
  return out;
}

// ---- 阈值：默认按真实数据分位数定，不拍脑袋 ----
export function autoThreshold(composed, params) {
  if (!composed.length) return params.minTotal;
  const vals = composed.map(c => c.total);
  const q = quantile(vals, params.autoQuantile);
  return Math.max(params.minTotal, +q.toFixed(8));
}
