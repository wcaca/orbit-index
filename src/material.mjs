// orbit-index · 材质 material 与密度 density
// 材质判定：可判定的规则（扩展名 / 路径约定 / 首部声明 / 内容特征），零模型调用。
import { clamp, minMax } from './util.mjs';

// 材质表：取值、判定规则、对老化/作废的影响、可视化图形种类。
export const MATERIALS = {
  code:      { label: '代码',   aging: '随版本改',     graphic: '结构剖面',   strongCoupled: true },
  decision:  { label: '决策',   aging: '被推翻即作废', graphic: '决策关系图', strongCoupled: true },
  doc:       { label: '文档',   aging: '缓慢过时',     graphic: '流程图',     strongCoupled: false },
  report:    { label: '报告',   aging: '一次性快照',   graphic: '时间轴',     strongCoupled: false },
  contract:  { label: '契约',   aging: '长期有效',     graphic: '接口图',     strongCoupled: true },
  data:      { label: '数据',   aging: '随采集刷新',   graphic: '分布图',     strongCoupled: false },
  material:  { label: '素材',   aging: '基本不变',     graphic: '时间轴',     strongCoupled: false },
  conclusion:{ label: '结论',   aging: '被新证据推翻即作废', graphic: '结论卡', strongCoupled: false },
  config:    { label: '配置',   aging: '随部署改',     graphic: '结构剖面',   strongCoupled: true },
  ledger:    { label: '账本',   aging: '持续追加',     graphic: '清单图',     strongCoupled: false },
  other:     { label: '其它',   aging: '不定',         graphic: '文本块',     strongCoupled: false }
};

// 判定顺序：显式声明 > 路径约定 > 扩展名 > 内容特征 > 兜底。
const DECL_RE = /(?:材质|material)[：:]\s*([A-Za-z_一-龥]+)/i;

export function detectMaterial(node, opts) {
  const o = opts || {};
  const p = String(node.path || '');
  const lower = p.toLowerCase();
  const ext = (p.match(/\.([a-z0-9]+)$/i) || [])[1] || '';
  const base = p.split(/[\\/]/).pop() || '';
  const text = node.indexText || '';

  // 1) 首部显式声明（最优先）
  const decl = String(node.head || '').match(DECL_RE);
  if (decl) {
    const v = decl[1].toLowerCase();
    for (const k of Object.keys(MATERIALS)) if (k === v) return { material: k, rule: '首部声明 material' };
  }
  // 2) 路径约定
  if (/_docs[\\/]长期工作台账[\\/]/.test(p) || /台账\.md$/.test(base)) return { material: 'ledger', rule: '路径约定：长期工作台账' };
  if (/契约|contract/i.test(base)) return { material: 'contract', rule: '路径约定：契约文档' };
  if (/结案来源台账|索引\.md$|变更摘要/.test(base) && /_docs/.test(p)) return { material: 'ledger', rule: '路径约定：台账/索引类' };
  if (/(^|[\\/])(node_modules|dist|vendor|assets?|media|素材|images?|img|shots?)[\\/]/i.test(p)) return { material: 'material', rule: '路径约定：素材目录' };
  if (/(^|[\\/])\.lib[\\/]|\.jsonl$/i.test(p)) return { material: 'data', rule: '路径约定：运行期数据' };
  if (/^space::.*::dec::/.test(node.id)) return { material: 'decision', rule: '事项简报「已定事项」条目' };
  if (/^space::.*::prog::/.test(node.id)) return { material: 'conclusion', rule: '事项简报「进展」条目' };
  if (/^space::.*::pend::/.test(node.id)) return { material: 'decision', rule: '事项简报「待定问题」条目' };
  if (/^project::/.test(node.id)) return { material: 'config', rule: '侧栏项目登记项' };
  // 3) 扩展名
  if (['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'ets', 'kt', 'java', 'py', 'ps1', 'sh', 'css'].includes(ext)) return { material: 'code', rule: '扩展名 .' + ext };
  if (['json', 'yaml', 'yml', 'toml', 'ini', 'env'].includes(ext)) return { material: 'config', rule: '扩展名 .' + ext };
  if (['jsonl', 'csv', 'tsv', 'db', 'sqlite'].includes(ext)) return { material: 'data', rule: '扩展名 .' + ext };
  if (ext === 'md' || ext === 'markdown' || ext === 'txt') {
    if (/报告|取证实测|复验|盘点|体检|压测|测评/i.test(base)) return { material: 'report', rule: '文档名含报告/实测类词' };
    if (/口径|契约|规范|约定|清单|台账|账本|索引|说明|方案/i.test(base)) return { material: 'contract', rule: '文档名含口径/契约/规范类词' };
    return { material: 'doc', rule: '扩展名 .md 且无更强特征' };
  }
  if (['html', 'htm'].includes(ext)) return { material: 'code', rule: '扩展名 .html（页面代码）' };
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'mp4', 'wav', 'mp3'].includes(ext)) return { material: 'material', rule: '扩展名为媒体文件' };
  // 4) 内容特征（兜底）
  if (/一句话结论|结论先行/.test(text)) return { material: 'conclusion', rule: '内容特征：含结论段' };
  return { material: 'other', rule: '兜底：其它' };
}

// ---------- 密度 density ----------
// 口径选择：单位篇幅的「要点数」——以标题/小节/列表项这类结构化要点的密度衡量。
// 选它的理由：要点是可被索引、可被片段取用的最小有用单元；术语数依赖分词稳定性，
// 实体数需要 NER（不可零模型保证），表格行数只对表格类文档有效，命中关键词密度依赖查询。
// 要点密度 = 结构化要点数 / (字节数 / 1024)，再对全库 min-max 归一化到 [0,1]。
export function computeDensity(nodes, opts) {
  const o = opts || {};
  const w = (o.weights) || { heading: 1.0, listItem: 1.0, tableRow: 0.6, codeBlock: 0.3 };
  for (const n of nodes) {
    const t = n.indexText || '';
    const lines = t.split('\n');
    let headings = 0; let listItems = 0; let tableRows = 0; let codeLines = 0;
    let inCode = false;
    for (const L of lines) {
      if (/^\s*```/.test(L)) { inCode = !inCode; continue; }
      if (inCode) { codeLines++; continue; }
      if (/^#{1,6}\s+/.test(L)) headings++;
      else if (/^\s*[-*+]\s+/.test(L)) listItems++;
      else if (/^\s*\|.*\|\s*$/.test(L)) tableRows++;
    }
    // 条目级条目（事项简报的已定事项/进展等）本身就是「一条要点」
    const points = n.entryLevel ? 1 : (w.heading * headings + w.listItem * listItems + w.tableRow * tableRows);
    // ownBytes：条目自身正文的字节数（文件条目=文件大小；条目级条目=该条目自己的文字长度）
    const ownBytes = n.ownBytes !== undefined ? n.ownBytes : (n.sizeBytes || 0);
    const kb = Math.max(0.001, ownBytes / 1024);
    n.densityRaw = +(points / kb).toFixed(6);
    n.densityPoints = Math.round(points);
    n.densityKindCounts = { headings, listItems, tableRows, codeLines };
  }
  const norm = minMax(nodes.map(n => n.densityRaw));
  nodes.forEach((n, i) => {
    n.density = +norm[i].toFixed(6);
    // 有效质量 = 原始质量 × 密度修正；排序真正用的是有效质量
    n.effectiveMass = +(n.mass * (1 - o.densityPenalty + o.densityPenalty * n.density)).toFixed(6);
  });
  return nodes;
}
