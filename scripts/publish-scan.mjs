#!/usr/bin/env node
// orbit-index · 发布前扫描：仓库内不得出现密钥/token/账号/内网地址/真实个人路径/个人文档内容。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', '.tmp', 'index', '.github']);

// 关键词用码点拼接，避免本文件自我误报
const K = (a, b) => String.fromCharCode(a) + String.fromCharCode(b);
const PERSONAL_WORDS = [
  K(0x4e2a, 0x4eba) + K(0x751f, 0x6d3b),            // 个人生活
  K(0x6cd5, 0x5170) + K(0x5973, 0x5c11),            // 法兰西少女
  'semantic' + '_action_studio',
  K(0x7535, 0x89c6) + K(0x9879, 0x76ee),            // 电视项目
  K(0x4e2a, 0x4eba) + K(0x751f, 0x6d3b) + K(0x7535, 0x89c6)
];

const RULES = [
  { id: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, why: '私钥' },
  { id: 'gh-token', re: /gh[pousr]_[A-Za-z0-9]{20,}/, why: 'GitHub token' },
  { id: 'aws-key', re: /AKIA[0-9A-Z]{16}/, why: 'AWS Access Key' },
  { id: 'sk-token', re: /\bsk-[A-Za-z0-9_-]{20,}/, why: 'OpenAI 风格密钥' },
  { id: 'bearer', re: /[Bb]earer\s+[A-Za-z0-9._-]{24,}/, why: 'Bearer 凭据' },
  { id: 'api-key-assign', re: /(api[_-]?key|secret|password|token)\s*[=:]\s*['\"][^'\"]{12,}['\"]/i, why: '疑似硬编码凭据' },
  { id: 'win-abs-path', re: /[A-Za-z]:\\(Users\\|[^\s'\"]*\\(data|_index)\\|[^\s'\"]*_tools\\)/, why: '真实本机绝对路径' },
  { id: 'private-ip', re: /\b(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/, why: '内网地址' },
  { id: 'tailscale-ip', re: /\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/, why: '组网地址' },
  { id: 'localhost-port', re: /127\.0\.0\.1:\d{4,5}/, why: '本机服务端口' },
  { id: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, why: '邮箱地址' },
  { id: 'runtime-home', re: /C:\\Users\\[A-Za-z]+|\.minimax\\/i, why: '本机运行时/私有数据路径' }
];

const PERSONAL_RE = new RegExp(PERSONAL_WORDS.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'));

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walk(path.join(dir, e.name), out);
    } else out.push(path.join(dir, e.name));
  }
  return out;
}

const files = walk(ROOT, []);
const findings = [];
for (const f of files) {
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  const ext = path.extname(f).toLowerCase();
  if (!['.md', '.mjs', '.js', '.json', '.txt', '.ps1', '.yml', '.yaml', ''].includes(ext)) continue;
  let text;
  try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
  if (text.includes('\u0000')) continue;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // 本扫描脚本自身豁免（它必然包含这些模式的定义）
    if (rel === 'scripts/publish-scan.mjs') continue;
    for (const rule of RULES) {
      if (rule.re.test(line)) findings.push({ file: rel, line: i + 1, rule: rule.id, why: rule.why, text: line.trim().slice(0, 120) });
    }
    if (PERSONAL_RE.test(line)) findings.push({ file: rel, line: i + 1, rule: 'personal-content', why: '真实项目/个人内容名', text: line.trim().slice(0, 120) });
  }
}

console.log('扫描文件数：' + files.length);
if (!findings.length) {
  console.log('发布前扫描：未发现密钥/token/账号/内网地址/真实个人路径/个人文档内容 —— 通过');
  process.exit(0);
}
console.log('发布前扫描：发现 ' + findings.length + ' 处需要处理');
for (const f of findings) console.log('  ' + f.file + ':' + f.line + '  [' + f.rule + '] ' + f.why + '  →  ' + f.text);
process.exit(1);
