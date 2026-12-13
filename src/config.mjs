// orbit-index · 参数装载：所有权重/阈值集中在 config/params.json，代码里不写魔法数字。
import fs from 'node:fs';
import path from 'node:path';

export function loadParams(configPath) {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const params = raw.params || raw;
  return {
    params,
    meta: raw._meta || {}
  };
}

export function defaultParamsPath() {
  const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  return path.join(here, '..', 'config', 'params.json');
}
