// orbit-index · 计算管线（分阶段，每阶段可单独测试与打印）
// 阶段：scan → extract → nodes → celestial → forces → compose → index
import fs from 'node:fs';
import path from 'node:path';
import { tokenize } from './tokenize.mjs';
import { mdInfo, htmlInfo, codeInfo, judgeStatus, lineCount, firstLines } from './extract.mjs';
import { readText, fileStat, walkFiles, sha256, canonicalJson, nowIso } from './util.mjs';
import { validateEntry } from './validate.mjs';
import { computeMass, computeGravity, computeRotation, computeOrbits, computeActivity, changeEvents } from './celestial.mjs';
import { electromagneticEdges, strongEdges, weakEdges, gravityEdges, composeEdges, autoThreshold } from './forces.mjs';

// ---------- 阶段 1：扫描 ----------
export function scanSources(sources) {
  const files = [];
  const base = sources.baseDir || process.cwd();
  const resolve = (p) => (path.isAbsolute(p) ? p : path.resolve(base, p));
  for (const scope of sources.scopes || []) {
    for (const root of scope.roots || []) {
      const list = walkFiles(resolve(root.path), {
        recursive: root.recursive !== false,
        ext: root.ext || ['.md', '.html', '.js', '.mjs', '.ts', '.tsx', '.json', '.ets', '.ps1', '.py'],
        excludeDirs: scope.excludeDirs || [],
        excludeFiles: scope.excludeFiles || []
      });
      for (const f of list) files.push({ file: f, scope });
    }
  }
  files.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return files;
}

// ---------- 阶段 2：抽取 ----------
export function extractOne(file, scope) {
  const text = readText(file);
  if (text == null || text.length < 40) return null;
  const ext = path.extname(file).toLowerCase();
  let info;
  if (ext === '.md') info = mdInfo(text, file);
  else if (ext === '.html' || ext === '.htm') info = htmlInfo(text, file);
  else info = codeInfo(text, file);
  const st = judgeStatus(text, path.basename(file));
  return { info, status: st, text };
}

// ---------- 阶段 3：节点 ----------
function matterOf(scope, info, spaces) {
  const hay = (info.title + ' ' + (info.keywords || []).join(' ') + ' ' + (scope.tags || []).join(' ')).toLowerCase();
  let best = null; let bestScore = 0;
  for (const s of spaces) {
    let score = 0;
    const name = s.name.toLowerCase();
    if (name.length >= 4 && hay.includes(name)) score += 6;
    for (const t of (s.tags || [])) if (t.length >= 2 && hay.includes(t.toLowerCase())) score += 3;
    if (score > bestScore) { bestScore = score; best = s.name; }
  }
  if (best && bestScore >= 3) return { matter: best, how: '标题/关键词命中事项名或事项标签' };
  return { matter: scope.owner || '未归类', how: '按数据源归属（未命中具体事项）' };
}

export function loadSpaces(sources) {
  const out = [];
  const base = sources.baseDir || process.cwd();
  const raw0 = sources.spaces && sources.spaces.root;
  if (!raw0) return out;
  const root = path.isAbsolute(raw0) ? raw0 : path.resolve(base, raw0);
  if (!fs.existsSync(root)) return out;
  let ents = [];
  try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (!e.isDirectory()) continue;
    const full = path.join(root, e.name);
    const raw = e.name.replace(/-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, '');
    const ctxFile = path.join(full, 'context.md');
    let goal = ''; const decided = []; const pending = []; const prog = [];
    try {
      const c = fs.readFileSync(ctxFile, 'utf8');
      const gm = c.match(/<goal>([\s\S]*?)<\/goal>/);
      if (gm) goal = gm[1].trim().replace(/\s+/g, ' ');
      const sec = (name) => {
        const i = c.indexOf('## ' + name);
        if (i < 0) return '';
        const j = c.indexOf('\n## ', i + 1);
        return c.slice(i, j < 0 ? undefined : j);
      };
      for (const l of sec('已定事项').split(/\r?\n/)) if (/^\s*[-*]\s+/.test(l)) decided.push(l.replace(/^\s*[-*]\s+/, '').trim());
      for (const l of sec('待定问题').split(/\r?\n/)) if (/^\s*[-*]\s+/.test(l)) pending.push(l.replace(/^\s*[-*]\s+/, '').trim());
      for (const l of sec('进展').split(/\r?\n/)) if (/^\s*[-*]\s+/.test(l)) prog.push(l.replace(/^\s*[-*]\s+/, '').trim());
    } catch {}
    out.push({ id: e.name, name: raw, ctxFile, goal, decided, pending, prog, tags: (sources.spaceTags && sources.spaceTags[raw]) || [] });
  }
  out.sort((a, b) => (a.name < b.name ? -1 : 1));
  return out;
}

export function buildNodes(sources, spaces) {
  const nodes = [];
  const files = scanSources(sources);
  for (const { file, scope } of files) {
    const ex = extractOne(file, scope);
    if (!ex) continue;
    const { info, status, text } = ex;
    const st = fileStat(file);
    const mm = matterOf(scope, info, spaces);
    const headText = firstLines(text, 60).join('\n');
    const indexText = [info.title, info.summary, ...(info.keywords || []), ...(info.headings || []).map(h => h.text), headText].join('\n').slice(0, 20000);
    const toks = tokenize(indexText);
    const tf = new Map();
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
    const topTerms = Array.from(tf.entries()).sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1)).slice(0, 40).map(e => e[0]);
    nodes.push({
      id: scope.id + '::' + path.relative(sources.baseDir || '.', file).replace(/\\/g, '/'),
      type: scope.type || '文档',
      path: file,
      title: info.title,
      summary: info.summary,
      keywords: Array.from(new Set([...(info.keywords || []), ...(info.title ? [info.title] : [])])).slice(0, 24),
      sizeBytes: st.bytes,
      sizeLines: info.lines || lineCount(text),
      mtime: st.mtime,
      mtimeMs: st.mtimeMs,
      changeEvents: changeEvents(text),
      matter: mm.matter,
      matterHow: mm.how,
      status: status.status,
      statusEvidence: status.evidence,
      supersededBy: status.supersededBy,
      anchors: (info.headings || []).slice(0, 40),
      scope: scope.id,
      sourceFile: file,
      head: headText.slice(0, 4000),
      docLen: toks.length,
      topTerms,
      weakTerms: Array.from(new Set([...(info.keywords || []), ...topTerms.slice(0, 12)])).slice(0, 12),
      inboundLinks: 0,
      indexText
    });
  }
  // 事项简报条目
  for (const s of spaces) {
    const ctext = readText(s.ctxFile);
    if (!ctext) continue;
    const cLines = ctext.split(/\r?\n/);
    const st = fileStat(s.ctxFile);
    const mk = (kind, text, idx) => {
      const t = String(text || '').trim();
      if (!t) return;
      const type = kind === 'dec' ? '决策' : (kind === 'pend' ? '待定' : '结论');
      const prefix = kind === 'dec' ? '已定 · ' : (kind === 'pend' ? '待定 · ' : '进展 · ');
      const section = kind === 'dec' ? '已定事项' : (kind === 'pend' ? '待定问题' : '进展');
      const toks = tokenize([s.name, ...s.tags, t].join(' '));
      const tf = new Map();
      for (const x of toks) tf.set(x, (tf.get(x) || 0) + 1);
      const topTerms = Array.from(tf.entries()).sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1)).slice(0, 40).map(e => e[0]);
      nodes.push({
        id: 'space::' + s.id + '::' + kind + '::' + idx,
        type,
        path: s.ctxFile,
        title: prefix + t.slice(0, 90),
        summary: t.slice(0, 300),
        keywords: [s.name, ...s.tags, section],
        sizeBytes: st.bytes,
        sizeLines: cLines.length,
        mtime: st.mtime,
        mtimeMs: st.mtimeMs,
        changeEvents: changeEvents(ctext),
        matter: s.name,
        matterHow: '事项简报条目（' + section + '）',
        status: kind === 'pend' ? '待定' : '现行',
        statusEvidence: ['事项简报「' + section + '」节'],
        supersededBy: null,
        anchors: [],
        scope: 'space',
        sourceFile: s.ctxFile,
        entryLevel: true,
        ownBytes: Buffer.byteLength(t, 'utf8'),
        docLen: toks.length,
        topTerms,
        weakTerms: Array.from(new Set([s.name, ...s.tags])).slice(0, 12),
        inboundLinks: 0,
        indexText: [s.name, ...s.tags, t].join(' ')
      });
    };
    if (s.goal) mk('dec', '事项目标：' + s.goal, -1);
    s.decided.forEach((d, i) => mk('dec', d, i));
    s.pending.forEach((d, i) => mk('pend', d, i));
    s.prog.forEach((d, i) => mk('prog', d, i));
  }
  // 侧栏项目
  try {
    const sf = sources.sidebarProjects && sources.sidebarProjects.file;
    if (!sf) throw new Error('未配置 sidebarProjects.file');
    const sp = JSON.parse(fs.readFileSync(path.isAbsolute(sf) ? sf : path.resolve(sources.baseDir || process.cwd(), sf), 'utf8'));
    sp.projects.forEach(p => {
      if (p.is_default) return;
      const toks = tokenize([p.name, p.workspace_dir || '', '侧栏项目 工作目录'].join(' '));
      const tf = new Map();
      for (const x of toks) tf.set(x, (tf.get(x) || 0) + 1);
      const topTerms = Array.from(tf.entries()).sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1)).slice(0, 40).map(e => e[0]);
      nodes.push({
        id: 'project::' + p.project_id,
        type: '页面',
        path: p.workspace_dir || '(无目录)',
        title: '项目 · ' + p.name,
        summary: 'MCode 侧栏项目「' + p.name + '」，工作目录 ' + (p.workspace_dir || '无') + '，会话 ' + p.session_count + ' 个。',
        keywords: [p.name, '侧栏项目', '工作目录'],
        sizeBytes: 0, sizeLines: 0,
        mtime: sp.fetched_at, mtimeMs: Date.parse(sp.fetched_at) || Date.now(),
        changeEvents: 1,
        matter: p.name, matterHow: '侧栏项目清单（project_list 实读）',
        status: '现行', statusEvidence: ['侧栏项目清单实时读'], supersededBy: null,
        anchors: [], scope: 'project', sourceFile: null,
        docLen: toks.length, topTerms,
        weakTerms: [p.name], inboundLinks: 0,
        indexText: [p.name, p.workspace_dir || '', '侧栏项目 工作目录'].join(' ')
      });
    });
  } catch (e) { console.error('侧栏项目清单读取失败:', e.message); }
  // 人工补写条目（自增）：校验不过就报错并跳过，不静默入库
  if (sources.manualEntries && sources.manualEntries.file) {
    const mf = sources.manualEntries.file;
    const abs = path.isAbsolute(mf) ? mf : path.resolve(sources.baseDir || process.cwd(), mf);
    if (fs.existsSync(abs)) {
      const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('//'));
      lines.forEach((line, i) => {
        let obj;
        try { obj = JSON.parse(line); } catch (e) {
          console.error('自增条目第 ' + (i + 1) + ' 行不是合法 JSON：' + e.message + '（已跳过）');
          return;
        }
        const v = validateEntry(obj, { pathExists: (p) => fs.existsSync(p) });
        if (!v.ok) {
          console.error('自增条目第 ' + (i + 1) + ' 行校验未过：' + v.errors.join('；') + '（已跳过）');
          return;
        }
        const toks = tokenize([obj.title, obj.summary, ...(obj.keywords || [])].join(' '));
        const tf = new Map();
        for (const x of toks) tf.set(x, (tf.get(x) || 0) + 1);
        const topTerms = Array.from(tf.entries()).sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1)).slice(0, 40).map(e => e[0]);
        const st = fileStat(obj.path);
        nodes.push({
          id: obj.id, type: obj.type, path: obj.path, title: obj.title, summary: obj.summary,
          keywords: obj.keywords, sizeBytes: st.bytes, sizeLines: 0,
          mtime: st.mtime, mtimeMs: st.mtimeMs, changeEvents: 1,
          matter: obj.matter, matterHow: '人工补写条目', status: obj.status,
          statusEvidence: obj.statusEvidence, supersededBy: null, anchors: [], scope: 'manual',
          sourceFile: obj.path, entryLevel: true, ownBytes: Buffer.byteLength(obj.summary || '', 'utf8'),
          docLen: toks.length, topTerms, weakTerms: (obj.keywords || []).slice(0, 12),
          inboundLinks: 0, indexText: [obj.title, obj.summary, ...(obj.keywords || [])].join(' ')
        });
      });
    }
  }
  return nodes;
}
