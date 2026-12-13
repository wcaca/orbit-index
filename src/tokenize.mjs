// orbit-index · 分词（确定性，无外部词典、无模型）
// 规则：ASCII 词（>=2 字符）+ CJK 二元组；大小写归一。

export const CJK = /[\u3400-\u9fff\u3040-\u30ff]/;

export function tokenize(s) {
  const out = [];
  if (!s) return out;
  const low = String(s).toLowerCase();
  let i = 0;
  while (i < low.length) {
    const ch = low[i];
    if (/[a-z0-9_]/.test(ch)) {
      let j = i;
      while (j < low.length && /[a-z0-9_]/.test(low[j])) j++;
      const w = low.slice(i, j);
      if (w.length >= 2) out.push(w);
      i = j;
    } else if (CJK.test(ch)) {
      let j = i;
      while (j < low.length && CJK.test(low[j])) j++;
      const run = low.slice(i, j);
      if (run.length === 1) out.push(run);
      else for (let k = 0; k + 1 < run.length; k++) out.push(run.slice(k, k + 2));
      i = j;
    } else {
      i++;
    }
  }
  return out;
}

export function termSet(s) {
  return new Set(tokenize(s));
}
