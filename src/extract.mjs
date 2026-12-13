// orbit-index · 字段抽取（标题 / 一句话说明 / 小节锚点 / 关键词 / 现行作废判定）
import path from 'node:path';

export function lineCount(t) { let n = 1; for (let i = 0; i < t.length; i++) if (t.charCodeAt(i) === 10) n++; return n; }

export function firstLines(t, n) {
  const out = []; let s = 0;
  for (let i = 0; i < n; i++) {
    const idx = t.indexOf('\n', s);
    if (idx < 0) { out.push(t.slice(s)); break; }
    out.push(t.slice(s, idx)); s = idx + 1;
  }
  return out;
}

export function stripHtml(s) { return String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); }

function pickKeywords(lines) {
  const kw = [];
  for (const L of lines.slice(0, 60)) {
    const m = L.match(/定位关键词[：:]\s*(.+)/);
    if (m) {
      for (const t of m[1].split(/[、,，\/|]/)) { const v = t.trim(); if (v) kw.push(v); }
      break;
    }
  }
  return kw;
}

export function mdInfo(text, file) {
  const lines = text.split(/\r?\n/);
  const headings = [];
  let title = null; let titleLine = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(#{1,4})\s+(.+?)\s*$/);
    if (!m) continue;
    const t = m[2].replace(/[*_\[\]`]/g, '').trim();
    headings.push({ line: i + 1, text: t, level: m[1].length });
    if (!title && m[1].length === 1) { title = t; titleLine = i + 1; }
  }
  if (!title) {
    const fb = lines.findIndex(l => l.trim().length > 0);
    title = fb >= 0 ? lines[fb].replace(/^[#>\s-]+/, '').slice(0, 120) : path.basename(file);
    titleLine = fb >= 0 ? fb + 1 : 1;
  }
  let summary = '';
  for (const L of lines) {
    if (/^\s*[-*>|]?\s*(一句话结论|结论先行|一句话说明|用途|功能名称|目标)[:：]/.test(L)) {
      const v = L.replace(/^\s*[-*>|]?\s*(一句话结论|结论先行|一句话说明|用途|功能名称|目标)[:：]\s*/, '').trim();
      if (v.length > 8) { summary = v.slice(0, 220); break; }
    }
  }
  if (!summary) {
    for (let i = titleLine; i < lines.length; i++) {
      const L = lines[i].trim();
      if (!L || L.startsWith('#') || L.startsWith('|') || L.startsWith('>') || L.startsWith('<!--')) continue;
      if (/^[-|:\s]+$/.test(L)) continue;
      summary = L.slice(0, 220); break;
    }
  }
  if (!summary) summary = title.slice(0, 200);
  return { title, titleLine, summary, headings, keywords: pickKeywords(lines), lines: lines.length };
}

export function htmlInfo(text, file) {
  const stripped = text.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  const titleM = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleM ? stripHtml(titleM[1]).slice(0, 160) : path.basename(file);
  const h1 = stripped.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const descM = text.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i);
  const summary = (descM ? stripHtml(descM[1]) : (h1 ? stripHtml(h1[1]) : title)).slice(0, 220);
  const headings = [];
  const re = /<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m;
  while ((m = re.exec(stripped))) {
    const line = text.slice(0, m.index).split('\n').length;
    headings.push({ line, text: stripHtml(m[2]).slice(0, 160), level: Number(m[1]) });
  }
  return { title, titleLine: 1, summary, headings, keywords: pickKeywords(text.split(/\r?\n/)), lines: lineCount(text) };
}

export function codeInfo(text, file) {
  const lines = text.split(/\r?\n/);
  let headComments = [];
  for (let i = 0; i < Math.min(lines.length, 12); i++) {
    const L = lines[i].trim();
    if (/^\/\*|^\/\/|^\*|^#/.test(L)) headComments.push(L.replace(/^\/\*+|\*+\/$|^\/\/|^#\s*/, '').trim());
    else if (headComments.length) break;
  }
  // 过滤纯装饰行（分隔线 / 等号串）
  headComments = headComments.filter(h => h.length > 0 && !/^[=*_\-~\s]+$/.test(h));
  const title = (headComments.find(h => h.length > 4) || path.basename(file)).slice(0, 160);
  const summary = (headComments.find(h => h.length > 12 && h.length < 220) || title).slice(0, 220);
  const headings = [];
  const fnRe = /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)|^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(/gm;
  let m;
  while ((m = fnRe.exec(text))) {
    const name = m[1] || m[2];
    const line = text.slice(0, m.index).split('\n').length;
    if (name) headings.push({ line, text: name, level: 3 });
  }
  return { title, titleLine: 1, summary, headings, keywords: pickKeywords(lines), comment: headComments.join(' '), lines: lines.length };
}

// 现行 / 作废：只认文件里的实际标记，不按 mtime 猜。
const SUP_RE = /(?:已被|被)\s*[「『《\"]?([^「」『』《》\"\n]{2,60}?)[」』》\"]?\s*取代/g;

export function judgeStatus(text, fileName) {
  const head = firstLines(text, 60).join('\n');
  const evidence = [];
  const sup = [];
  let m;
  const re = new RegExp(SUP_RE.source, 'g');
  while ((m = re.exec(head))) sup.push(m[1].trim());
  let status = '现行';
  if (/不再作为现行口径|不再作为当前口径/.test(head) && sup.length) {
    status = '作废';
    evidence.push('文件头声明已被「' + sup[0] + '」取代，不再作为现行口径');
  } else if (/(?:全文|本文|本文档)[^\n]{0,12}作废|^作废[:：]/.test(head)) {
    status = '作废';
    evidence.push('文件头声明全文作废');
  }
  // 文件名里的作废标记：必须是「本文件被作废」的写法，
  // 而不是「本文档作废了别的东西」（如「…作废1人工修正」讲的是别处的作废）
  const VOID_NAME = /(^作废|作废版|_作废$|-作废$|已作废|作废的|已废弃|deprecated)/i;
  if (VOID_NAME.test(fileName)) { status = '作废'; evidence.push('文件名含作废/废弃标记'); }
  else if (/作废/.test(fileName)) evidence.push('文件名含「作废」但属「记录他处作废」，不作废判定');
  if (/\.bak|bak_|_backup|before-/i.test(fileName)) { status = '作废'; evidence.push('备份/快照文件，非现行口径'); }
  if (status === '现行') evidence.push('文件头无作废/被取代声明，按现行收录');
  return { status, evidence, supersededBy: sup.length ? sup : null };
}
