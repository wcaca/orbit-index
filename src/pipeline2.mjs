// orbit-index · 计算管线后半段：天体量 → 四力 → 合成 → 索引落盘
import fs from 'node:fs';
import path from 'node:path';
import { computeMass, computeGravity, computeRotation, computeOrbits, computeActivity } from './celestial.mjs';
import { detectMaterial, computeDensity, MATERIALS } from './material.mjs';
import { electromagneticEdges, strongEdges, weakEdges, gravityEdges, composeEdges, autoThreshold } from './forces.mjs';
import { sha256, canonicalJson, nowIso, clamp } from './util.mjs';
import { tokenize } from './tokenize.mjs';

// ---------- 阶段 4：天体量 ----------
export function computeCelestial(nodes, ctx) {
  // 基准时刻默认取语料里最新的 mtime（确定性，不依赖墙上时钟）
  if (!ctx.nowMs) {
    let mx = 0;
    for (const n of nodes) if ((n.mtimeMs || 0) > mx) mx = n.mtimeMs;
    ctx.nowMs = mx || Date.UTC(2020, 0, 1);
  }
  // 手动条目可能指向较新的文件，但基准时刻仍只由语料决定（确定性）
  computeActivity(nodes, ctx.nowMs);
  computeMass(nodes, ctx);
  computeDensity(nodes, ctx.params.density || { densityPenalty: 0.35, weights: { heading: 1, listItem: 1, tableRow: 0.6, codeBlock: 0.3 } });
  computeGravity(nodes, ctx);
  computeRotation(nodes, ctx);
  const orbits = computeOrbits(nodes, ctx);
  return orbits;
}

// ---------- 阶段 5：材质 ----------
export function assignMaterials(nodes) {
  for (const n of nodes) {
    const d = detectMaterial(n, {});
    n.material = d.material;
    n.materialLabel = MATERIALS[d.material].label;
    n.materialRule = d.rule;
  }
  return nodes;
}

// ---------- 阶段 6：四力 ----------
// 电磁力：显式指向关系（A 引 B ≠ B 引 A）。关系由「谁引用了谁」的方向决定。
export function collectReferences(nodes) {
  const refs = [];
  const byBase = new Map();
  for (const n of nodes) {
    if (!n.path) continue;
    const base = path.basename(n.path).toLowerCase();
    if (!base) continue;
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(n.id);
  }
  const pathRe = /(?:^|[\\s\"'`(<])((?:[A-Za-z]:[\\/])?[\\w.\-/\\\\]+\.(?:js|mjs|cjs|ts|tsx|ets|json|jsonl|md|html|htm|css|ps1|py|yaml|yml|txt|csv))(?=$|[\\s\"'`)>,;:)])/g;
  const importRe = /(?:import\s+[^'\"]*from\s*|require\s*\(\s*|import\s*\(\s*)['\"]([^'\"]+)['\"]/g;
  for (const n of nodes) {
    const text = n.indexText || '';
    const seen = new Map();
    let m;
    const re = new RegExp(pathRe.source, 'g');
    while ((m = re.exec(text))) {
      const base = path.basename(m[1].replace(/\\/g, '/')).toLowerCase();
      if (!base || base === path.basename(n.path || '').toLowerCase()) continue;
      const targets = byBase.get(base);
      if (!targets) continue;
      for (const t of targets) {
        if (t === n.id) continue;
        const key = t + '|' + base;
        seen.set(key, (seen.get(key) || 0) + 1);
      }
    }
    const ire = new RegExp(importRe.source, 'g');
    while ((m = ire.exec(text))) {
      const base = path.basename(m[1].replace(/\\/g, '/')).toLowerCase();
      const targets = byBase.get(base);
      if (!targets) continue;
      for (const t of targets) {
        if (t === n.id) continue;
        const key = t + '|import:' + base;
        seen.set(key, (seen.get(key) || 0) + 1);
      }
    }
    for (const [key, count] of seen) {
      const [to, rel] = key.split('|');
      const relation = rel.startsWith('import:') ? 'import' : 'path-mention';
      refs.push({ from: n.id, to: to, relation, count });
    }
  }
  return refs;
}

export function computeForces(nodes, ctx, refs) {
  const P = ctx.params.forces;
  const em = electromagneticEdges(nodes, refs, ctx);
  const st = strongEdges(nodes, ctx);
  const wk = weakEdges(nodes, ctx);
  const gr = gravityEdges(nodes, ctx);
  const composed = composeEdges(em.concat(st, wk, gr), ctx);
  const threshold = P.edge.autoThreshold ? autoThreshold(composed, P.edge) : P.edge.minTotal;
  const kept = composed.filter(c => c.total >= threshold).sort((a, b) => (b.total - a.total) || (a.a < b.a ? -1 : 1));
  // 每节点只保留最强的若干条边，保证图规模可控且确定性
  const perNode = new Map();
  const finalEdges = [];
  for (const c of kept) {
    const na = perNode.get(c.a) || 0; const nb = perNode.get(c.b) || 0;
    if (na < P.edge.maxEdgesPerNode && nb < P.edge.maxEdgesPerNode) {
      finalEdges.push(c);
      perNode.set(c.a, na + 1); perNode.set(c.b, nb + 1);
    }
  }
  // 入链数回填（供质量/引力使用）
  const inbound = new Map();
  for (const e of em) inbound.set(e.to, (inbound.get(e.to) || 0) + 1);
  for (const n of nodes) n.inboundLinks = inbound.get(n.id) || 0;
  return { em, st, wk, gr, composed, edges: finalEdges, threshold };
}

// ---------- 阶段 7：索引落盘 ----------
export function writeIndex(outDir, nodes, orbits, forces, ctx) {
  fs.mkdirSync(outDir, { recursive: true });
  const postings = {};
  const docs = [];
  for (const n of nodes) {
    const toks = tokenize(n.indexText || '');
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    docs.push({ id: n.id, len: toks.length, tf });
  }
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const inv = new Map();
  docs.forEach((d, i) => { for (const [t, c] of d.tf) { if (!inv.has(t)) inv.set(t, []); inv.get(t).push([i, c]); } });
  for (const [t, arr] of inv) postings[t] = arr;

  const clean = nodes.map(n => {
    const c = Object.assign({}, n);
    delete c.indexText;
    delete c.mtimeMs;
    delete c.densityRaw;
    return c;
  });
  const meta = {
    builtAt: nowIso(),
    docCount: nodes.length,
    termCount: inv.size,
    avgDocLen: Math.round(docs.reduce((a, d) => a + d.len, 0) / Math.max(1, docs.length)),
    edgeThreshold: forces.threshold,
    edgeCount: forces.edges.length,
    forceCounts: { electromagnetic: forces.em.length, strong: forces.st.length, weak: forces.wk.length, gravity: forces.gr.length },
    byType: {}, byStatus: {}, byScope: {}, byMaterial: {},
    orbits: orbits.length,
    matterCount: new Set(nodes.map(n => n.matter)).size,
    paramsVersion: ctx.params._version || '1'
  };
  for (const n of nodes) {
    meta.byType[n.type] = (meta.byType[n.type] || 0) + 1;
    meta.byStatus[n.status] = (meta.byStatus[n.status] || 0) + 1;
    meta.byScope[n.scope] = (meta.byScope[n.scope] || 0) + 1;
    meta.byMaterial[n.material] = (meta.byMaterial[n.material] || 0) + 1;
  }
  fs.writeFileSync(path.join(outDir, 'entries.json'), JSON.stringify(clean, null, 1));
  fs.writeFileSync(path.join(outDir, 'postings.json'), JSON.stringify(postings));
  fs.writeFileSync(path.join(outDir, 'edges.json'), JSON.stringify({ threshold: forces.threshold, edges: forces.edges }));
  fs.writeFileSync(path.join(outDir, 'orbits.json'), JSON.stringify(orbits, null, 1));
  fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 2));
  return meta;
}
