#!/usr/bin/env node
// orbit-index · 命令行入口：build / query / verify
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildNodes, loadSpaces } from './pipeline.mjs';
import { computeCelestial, assignMaterials, computeForces, collectReferences, writeIndex } from './pipeline2.mjs';
import { search } from './query.mjs';
import { sha256, canonicalJson, nowIso } from './util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) { out[key] = next; i++; } else out[key] = true;
    } else out._.push(a);
  }
  return out;
}

function loadParamsFile(p) {
  if (p && typeof p === 'object') return p.params || p;   // 允许直接传对象（敏感性分析用）
  const file = p ? p : path.join(ROOT, 'config', 'params.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return raw.params || raw;
}

function loadSourcesFile(p) {
  const file = p ? p : path.join(ROOT, 'config', 'sources.json');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function build(opts) {
  const params = loadParamsFile(opts.params);
  const sources = loadSourcesFile(opts.sources);
  // baseDir 相对配置文件所在目录解析；绝对路径原样使用
  const configDir = opts.sources ? path.dirname(path.resolve(opts.sources)) : path.join(ROOT, 'config');
  sources.baseDir = sources.baseDir
    ? (path.isAbsolute(sources.baseDir) ? sources.baseDir : path.resolve(configDir, sources.baseDir))
    : configDir;
  const spaces = loadSpaces(sources);
  const nodes = buildNodes(sources, spaces);
  assignMaterials(nodes);
  // 基准时刻不取墙上时钟（那会让两次构建不一致）；默认由 computeCelestial 从语料推导
  const ctx = { params, nowMs: opts.nowMs };
  const orbits = computeCelestial(nodes, ctx);
  const refs = collectReferences(nodes);
  const forces = computeForces(nodes, ctx, refs);
  const outDir = opts.out || path.join(ROOT, 'index');
  const meta = writeIndex(outDir, nodes, orbits, forces, ctx);
  return { nodes, orbits, forces, meta, outDir };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'help';
  if (cmd === 'build') {
    const r = build(args);
    console.log('节点', r.nodes.length, '| 边', r.forces.edges.length, '| 轨道', r.orbits.length);
    console.log('输出', r.outDir);
    if (args.verify) {
      const a = JSON.parse(fs.readFileSync(path.join(r.outDir, 'entries.json'), 'utf8'));
      const r2 = build(args);
      const b = JSON.parse(fs.readFileSync(path.join(r.outDir, 'entries.json'), 'utf8'));
      const ha = sha256(canonicalJson(a));
      const hb = sha256(canonicalJson(b));
      if (ha === hb) {
        console.log('确定性校验：一致 ' + ha.slice(0, 16));
      } else {
        console.log('确定性校验：不一致 ' + ha.slice(0, 12) + ' vs ' + hb.slice(0, 12));
        const byId = new Map(b.map(x => [x.id, x]));
        let shown = 0;
        for (const x of a) {
          const y = byId.get(x.id);
          if (!y) { console.log('  缺失条目 ' + x.id); shown++; continue; }
          const dx = canonicalJson(x); const dy = canonicalJson(y);
          if (dx !== dy) {
            const keys = Object.keys(x).filter(k => canonicalJson(x[k]) !== canonicalJson(y[k]));
            console.log('  差异 ' + x.id + ' 字段 ' + keys.join(',') + ' :: ' + keys.map(k => k + '=' + JSON.stringify(x[k]) + ' -> ' + JSON.stringify(y[k])).join(' | '));
            shown++;
            if (shown >= 5) break;
          }
        }
        process.exitCode = 1;
      }
    }
    return;
  }
  if (cmd === 'query') {
    const q = args._.slice(1).join(' ');
    if (!q) { console.error('用法：orbit-index query <关键词...> [--index DIR] [--top N] [--type T] [--path P] [--json]'); process.exit(2); }
    const params = loadParamsFile(args.params);
    const r = search(args.index || path.join(ROOT, 'index'), q, {
      topK: args.top ? Number(args.top) : undefined,
      type: args.type, path: args.path, params, snippetCount: args.snippets ? Number(args.snippets) : 3
    });
    if (args.json) { console.log(JSON.stringify(r, null, 2)); return; }
    console.log('查询：' + q + '　命中节点 ' + r.total + '　（阈值 ' + r.threshold + '）');
    let i = 0;
    for (const t of r.top) {
      i++;
      const n = t.node;
      console.log('');
      console.log('[' + i + '] ' + n.id);
      console.log('    路径 ' + n.path);
      console.log('    说明 ' + n.summary);
      console.log('    类型 ' + n.type + ' / 材质 ' + n.materialLabel + ' / 状态 ' + n.status + '（' + (n.statusEvidence || []).join('；') + '）');
      console.log('    归属 ' + n.matter + '　质量 ' + n.mass + '　有效质量 ' + n.effectiveMass + '　密度 ' + n.density + '　引力 ' + n.gravity);
      console.log('    自转 ' + n.rotationHours + 'h（下次复访 ' + n.nextReviewAt + '）　公转 ' + n.orbitPeriodHours + 'h（下次回浮 ' + n.nextSurfaceAt + '）');
      if (t.snippets && t.snippets.length) {
        for (const s of t.snippets) console.log('    片段 L' + s.line + '  ' + s.text);
      } else {
        console.log('    片段 （源文件不可读，仅给标题与说明）');
      }
    }
    return;
  }
  console.log('orbit-index —— 确定性项目/页面索引引擎');
  console.log('');
  console.log('  build   --sources FILE --params FILE --out DIR [--verify]');
  console.log('  query   <关键词...> [--index DIR] [--top N] [--type T] [--path P] [--json]');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) main();
