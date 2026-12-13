// orbit-index · 天体层：质量 mass / 引力 gravity / 自转 rotation / 公转 orbit
// 全部为确定性公式，输入只来自索引条目与 config/params.json，不调用模型。
import { median, quantile, minMax, clamp } from './util.mjs';

const DAY = 86400000;
const HOUR = 3600000;

// 变更次数的确定性估计：内容里出现的不同日期标记数（报告/改动记录习惯带日期）。
export function changeEvents(text) {
  if (!text) return 1;
  const set = new Set();
  const re1 = /\b(20\d{2})[-年]\s?(\d{1,2})[-月]\s?(\d{1,2})/g;
  const re2 = /\b(20\d{2})(\d{2})(\d{2})\b/g;
  let m;
  while ((m = re1.exec(text))) set.add(m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0'));
  while ((m = re2.exec(text))) set.add(m[1] + '-' + m[2] + '-' + m[3]);
  return Math.max(1, set.size);
}

// ---- 质量 ----
// mass = w_size·ŝ_size + w_link·ŝ_link + w_scope·ŝ_scope + w_act·ŝ_act
// 归一化：各分项先做 min-max（或按配置用分位数裁剪），再线性加权，值域 [0,1]。
export function computeMass(nodes, ctx) {
  const P = ctx.params.mass;
  const raw = [];
  for (const n of nodes) {
    const size = Math.log1p(n.sizeBytes || 0);
    const link = n.inboundLinks || 0;
    const scope = P.scopeLevel[n.scope] !== undefined ? P.scopeLevel[n.scope] : 0.5;
    const act = n.activityScore || 0;
    raw.push({ n, size, link, scope, act });
  }
  const sizeN = minMax(raw.map(r => r.size));
  const linkN = minMax(raw.map(r => r.link));
  const actN = minMax(raw.map(r => r.act));
  raw.forEach((r, i) => {
    r.n.mass = clamp(
      P.w.size * sizeN[i] + P.w.link * linkN[i] + P.w.scope * r.scope + P.w.act * actN[i],
      0, 1);
    r.n.massParts = {
      size: +sizeN[i].toFixed(6), link: +linkN[i].toFixed(6),
      scope: r.scope, activity: +actN[i].toFixed(6)
    };
  });
  return nodes;
}

// ---- 引力（条目对查询的牵引力） ----
// gravity_i = m_i · (1 + w_link·ŝ_inbound)  → 命中分乘 (1 + β·gravity)
export function computeGravity(nodes, ctx) {
  const P = ctx.params.gravity;
  const inboundN = minMax(nodes.map(n => n.inboundLinks || 0));
  nodes.forEach((n, i) => {
    n.gravity = +(n.mass * (1 + P.w_inbound * inboundN[i])).toFixed(6);
  });
  return nodes;
}

// ---- 自转周期 ----
// rotation_hours = clamp(age_hours / changeEvents, min_hours, max_hours)
// 含义：这条多久该重新看一眼。改得勤 → 周期短；久未动 → 周期长。
export function computeRotation(nodes, ctx) {
  const P = ctx.params.rotation;
  const now = ctx.nowMs;
  for (const n of nodes) {
    const ageH = Math.max(0, (now - (n.mtimeMs || now)) / HOUR);
    const ev = Math.max(1, n.changeEvents || 1);
    const raw = ageH / ev;
    n.rotationHours = +(clamp(raw, P.min_hours, P.max_hours)).toFixed(2);
    n.rotationRawHours = +raw.toFixed(2);
    n.nextReviewAt = new Date(now + n.rotationHours * HOUR).toISOString();
  }
  return nodes;
}

// ---- 公转周期 ----
// orbit（归属轨道）= 归属事项；轨道周期 = 成员自转周期中位数的轨道因子
// 轨道引力中心 = 轨道内 mass 最高者；条目角位置 = 轨道内按 (mass desc, id asc) 排名归一化到 [0,1)
export function computeOrbits(nodes, ctx) {
  const P = ctx.params.orbit;
  const orbits = new Map();
  for (const n of nodes) {
    const key = n.orbitKey || n.matter || 'unassigned';
    if (!orbits.has(key)) orbits.set(key, []);
    orbits.get(key).push(n);
  }
  const out = [];
  for (const [key, members] of orbits) {
    members.sort((a, b) => (b.mass - a.mass) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const center = members[0];
    const memberRot = members.map(m => m.rotationHours);
    const base = median(memberRot);
    const periodH = clamp(base * P.periodFactor, P.min_hours, P.max_hours);
    const cadence = P.cadenceBuckets.find(b => periodH <= b.max_hours) || P.cadenceBuckets[P.cadenceBuckets.length - 1];
    members.forEach((m, i) => {
      m.orbitKey = key;
      m.orbitAngle = +(i / Math.max(1, members.length)).toFixed(6);
      m.orbitRank = i + 1;
      m.orbitSize = members.length;
      m.orbitCenterId = center.id;
      m.orbitIsCenter = m.id === center.id;
      m.orbitPeriodHours = +periodH.toFixed(2);
      m.nextSurfaceAt = new Date(ctx.nowMs + periodH * HOUR).toISOString();
    });
    out.push({
      key, size: members.length, centerId: center.id, centerMass: +center.mass.toFixed(6),
      periodHours: +periodH.toFixed(2), cadence: cadence.label,
      memberIds: members.map(m => m.id)
    });
  }
  out.sort((a, b) => (a.key < b.key ? -1 : 1));
  return out;
}

export function computeActivity(nodes, nowMs) {
  const now = nowMs || Date.now();
  for (const n of nodes) {
    const ageH = Math.max(0, (now - (n.mtimeMs || now)) / HOUR);
    n.activityScore = 1 / (1 + ageH / 24);
  }
  return nodes;
}
