# orbit-index 算法文档

> **语言说明**：本文用「质量 / 引力 / 自转 / 公转 / 四项基本力」作为**组织语言（类比）**，
> 不是物理定律。每个量都在下面给出**可操作定义**：取什么输入、怎么归一化、输出什么量纲。
> 类比的作用是让人记住结构，**不能替代公式与事实核对**——所有结论都可以用仓库里的脚本复算。

---

## 0. 术语与总图

```
轨道（项目 / 事项 / 主题）
    └── 节点 = 索引条目
          属性：mass 质量
                 effectiveMass 有效质量 = mass × 密度修正
                 material 材质（代码/文档/决策/数据/素材/结论/配置/契约/报告/账本）
                 density 密度（单位篇幅的要点数）
                 rotation 自转周期（多久该重新看一眼）
                 orbit 公转周期（多久回到中心视野一次）
          边：引力 / 电磁力 / 强相互作用 / 弱相互作用 → 合成合力

计算与定义的流程：
  定义表 → 参数表 → 分阶段管线 → 确定性校验 → 敏感性分析 → 扩展指引
```

三层对应关系：

| 层 | 是什么 | 本文的哪一节 |
| --- | --- | --- |
| 节点属性层 | 质量 / 有效质量 / 材质 / 密度 / 自转 / 公转 | §2 |
| 关系层 | 四项基本力与合成合力 | §3 |
| 轨道与节奏层 | 轨道划分、引力中心、角位置、回浮节奏 | §2.5 |
| 流程层 | 定义 → 计算 → 校验 → 扩展 | §4–§7 |

---

## 1. 索引条目（节点）的字段

| 字段 | 含义 | 必填 | 产出位置 |
| --- | --- | --- | --- |
| `id` | 稳定标识：`<scope>::<相对路径>` 或 `space::<事项>::<节>::<序号>` | 是 | `src/pipeline.mjs` |
| `type` | 页面 / 源码 / 文档 / 决策 / 结论 / 待定 | 是 | 同上 |
| `path` | 文件绝对路径（本地数据）；侧栏项目条目为工作目录 | 是 | 同上 |
| `title` | 标题：Markdown 一级标题、HTML `<title>`、源码首部注释 | 是 | `src/extract.mjs` |
| `summary` | 一句话说明：优先「一句话结论/结论先行/用途」段，否则首个正文段 | 是 | 同上 |
| `keywords` | 关键词：文档内「定位关键词：」行优先，否则标题派生 | 是 | 同上 |
| `sizeBytes` / `sizeLines` | 规模（字节 / 行数） | 是 | 文件系统 |
| `mtime` | 最后改动时间（ISO8601） | 是 | 文件系统 |
| `matter` | 归属事项：命中事项名或事项标签则用事项名，否则用数据源归属 | 是 | `matterOf()` |
| `status` | 现行 / 作废 / 待定 —— **只认文件里的实际标记**，不按 mtime 猜 | 是 | `judgeStatus()` |
| `statusEvidence` | 判定依据的文字说明（为什么是现行或作废） | 是 | 同上 |
| `mass` | 质量（0–1） | 是 | `src/celestial.mjs` |
| `effectiveMass` | 有效质量 = 质量 × 密度修正（排序真正用的量） | 是 | `src/material.mjs` |
| `material` / `materialLabel` / `materialRule` | 材质与判定规则出处 | 是 | `src/material.mjs` |
| `density` | 密度（0–1，归一化后的要点密度） | 是 | 同上 |
| `gravity` | 对查询的牵引力（0–1+） | 是 | `src/celestial.mjs` |
| `rotationHours` / `nextReviewAt` | 自转周期（小时）与建议下次复访时间 | 是 | 同上 |
| `orbitKey` / `orbitAngle` / `orbitRank` / `orbitCenterId` / `orbitPeriodHours` / `nextSurfaceAt` | 公转：所属轨道、角位置、轨道引力中心、周期与回浮时间 | 是 | 同上 |

---

## 2. 节点属性：量的定义表

所有归一化都用**同一套做法**：先取原始值 → 对全库做 min–max 归一化到 `[0,1]`（全库同值时取 0.5）→
再参与加权。归一化的结果因此**依赖全库分布**：语料变了，质量会跟着变，这是刻意的（相对量）。

### 2.1 质量 mass

**定义**：条目自身的分量（体量、影响力、活跃度、归属层级）。

**公式**（四个分项各自 min–max 归一化后线性加权，权重见 `config/params.json → mass.w`）：

```
mass = w_size·ŝ_size + w_link·ŝ_link + w_scope·s_scope + w_act·ŝ_act

ŝ_size = minmax( log(1 + sizeBytes) )        // 体量：对数压缩，避免大文件一家独大
ŝ_link = minmax( inboundLinks )               // 影响力：被多少条目显式指向（电磁力入链数）
s_scope = scopeLevel[scope]                   // 归属层级：事项级 1.0 > 项目级 0.8 > 页面级 0.7 > 源码 0.6 > 全局 0.5
ŝ_act  = minmax( 1 / (1 + ageHours/24) )      // 近期活跃度：mtime 越近越高
```

**量纲**：无量纲，0–1。**边界**：单条目语料时 min–max 退化为 0.5。

**与既有机制的关系**：对应看板/仪表盘里的「权重与优先级」——大体量、被频繁引用、层级高的条目权重更高。

### 2.2 有效质量 effectiveMass（质量 × 密度修正）

**定义**：排序真正使用的分量。原始体量大的条目，如果单位篇幅没信息（比如大段自动生成代码），
实际价值低于同体量但密度高的条目。

```
effectiveMass = mass × (1 − p + p·density)      // p = params.density.densityPenalty，默认 0.35
```

**为什么要分两个**：`mass` 描述「有多大」（体量与影响力，适合统计与轨道引力中心）；
`effectiveMass` 描述「有多大用」（排序与检索加成时用）。两者都写进索引，便于分别解读。

### 2.3 材质 material

**定义**：条目的「成分」。取值与判定规则（**全部可判定，零模型**）：

| 材质 | 含义 | 老化/作废规则 | 可视化图形 | 强耦合适用 |
| --- | --- | --- | --- | --- |
| `code` 代码 | 可执行实现 | 随版本改 | 结构剖面 | 是 |
| `decision` 决策 | 已定事项、拍板结论 | 被推翻即作废 | 决策关系图 | 是 |
| `doc` 文档 | 说明、指南 | 缓慢过时 | 流程图 | 否 |
| `report` 报告 | 一次性取证/实测快照 | 一次性快照 | 时间轴 | 否 |
| `contract` 契约 | 口径、接口约定、规范 | 长期有效 | 接口图 | 是 |
| `data` 数据 | 运行期采集、账本原始数据 | 随采集刷新 | 分布图 | 否 |
| `material` 素材 | 图片、音视频、样例 | 基本不变 | 时间轴 | 否 |
| `conclusion` 结论 | 一次调研/复盘得出的结论 | 被新证据推翻即作废 | 结论卡 | 否 |
| `config` 配置 | 参数、路由表、项目登记 | 随部署改 | 结构剖面 | 是 |
| `ledger` 账本 | 台账、索引、变更摘要 | 持续追加 | 清单图 | 否 |
| `other` 其它 | 兜底 | 不定 | 文本块 | 否 |

**判定顺序**（先命中先算，规则出处写进条目的 `materialRule`）：

1. 首部声明 `材质：xxx` / `material: xxx`（最优先）。
2. 路径约定：`长期工作台账/` 与 `台账.md` → `ledger`；文件名含「契约/contract」→ `contract`；
   `node_modules|dist|vendor|assets|素材|images|img|shots` 目录 → `material`；`.lib/` 或 `.jsonl` → `data`；
   事项简报的「已定事项/待定问题」条目 → `decision`；「进展」条目 → `conclusion`；侧栏项目条目 → `config`。
3. 扩展名：`.js/.mjs/.ts/.tsx/.ets/.kt/.py/.ps1/.css` → `code`；`.json/.yaml/.yml/.toml/.ini` → `config`；
   `.jsonl/.csv/.tsv/.db/.sqlite` → `data`；`.html` → `code`；媒体扩展名 → `material`。
4. `.md` 按文件名判别：含「报告/取证实测/复验/盘点/体检/压测」→ `report`；
   含「口径/契约/规范/约定/清单/台账/账本/索引/说明/方案」→ `contract`；否则 `doc`。
5. 内容特征兜底：含「一句话结论/结论先行」→ `conclusion`。
6. 都不命中 → `other`。

**材质决定三件事**：① 适用的力——强相互作用只在 `strongCoupled: true` 的材质之间成立，
弱相互作用多发生在**同材质**共现上；② 老化与作废规则（见上表）；③ 能画成什么（可视图形的映射列）。

### 2.4 密度 density

**定义**：单位篇幅里的信息浓度。

**选定口径**：**每 KB 的结构化要点数**。

```
points = 1.0·headings + 1.0·listItems + 0.6·tableRows     // 代码块行不计权（0.3）
densityRaw = points / max(0.25, sizeBytes/1024)           // 每 KB 要点数
density    = minmax(densityRaw)                            // 全库归一化到 [0,1]
```

**为什么选它**：要点（标题、列表项、表格行）是**可被索引、可被片段取用的最小有用单元**，
密度高意味着同样 token 能塞更多直接可用的东西——这正是本项目省 token 的主线。

**其它候选口径作为对照**：

| 候选 | 为什么不用 |
| --- | --- |
| 每 KB 术语数 | 依赖分词口径，CJK 二元组下不稳定，且术语未必是可用要点 |
| 每 KB 实体数 | 需要实体识别，无法保证零模型与跨语言一致 |
| 表格行数密度 | 只对表格类文档有效，大部分文档为 0，失去区分度 |
| 命中关键词密度 | 依赖具体查询，不能作为条目固有属性 |
| 该条目在自身轨道里的占比 | 是相对位置，不是信息浓度，混用会与轨道语义冲突 |

**用途**：① 取片段时优先取高密度片段；② 面板展示时高密度少给几行、低密度多给几行；
③ 作为「值不值得展开 / 要不要自动复检」的判据之一（与 `effectiveMass` 一起用）。

### 2.5 自转 rotation 与公转 orbit

**自转周期（rotation）**：条目自身的状态轮转节奏——多久该重新看一眼。

```
rotationHours = clamp( ageHours / changeEvents , min_hours=1 , max_hours=720 )
ageHours      = (now − mtime) / 3600
changeEvents  = 条目内容里出现的不同日期标记数（YYYY-MM-DD / YYYYMMDD），至少 1
```

含义：改得勤（变更次数多）→ 周期短；久未动 → 周期长。
`nextReviewAt = now + rotationHours` 就是「建议下次复访时间」。

**与既有机制的关系**：对应「一条任务多久没动静算停滞」。

**公转周期（orbit）**：条目绕所属轨道（项目 / 事项 / 主题）转的周期——多久回到中心视野一次。

```
orbitKey        = 归属事项（matter）；轨道成员 = 同 matter 的全部条目
orbitPeriodHours = clamp( median(members.rotationHours) × periodFactor , min_hours=6 , max_hours=2160 )
cadence          = 按周期落在哪个档：每日 / 每三日 / 每周 / 每月 / 每季回浮
orbitCenterId    = 轨道内 mass 最高者（引力中心）
orbitAngle       = 成员按 (mass desc, id asc) 排名后归一化到 [0,1) 的角位置
nextSurfaceAt    = now + orbitPeriodHours
```

**与既有机制的关系**：对应「未处置条目回到主视野的节奏」（处置后回浮、公转回浮）。

---

## 3. 关系层：四项基本力

> 四项基本力是**借用的语言**。每种力给出：作用对象、强度公式、作用范围与衰减、是否可定向、噪声阈值。

### 3.1 引力 gravity（长程、普遍、随质量与距离变化）

- **作用对象**：任意两个节点。
- **强度公式**：`F = G · m_i · m_j / (r² + ε)`。
- **距离 r**：语义距离与结构距离的加权和，`r = clamp(w_sem·(1 − Jaccard(topTerms)) + w_struct·structDiff, 0.05, 4)`；
  `Jaccard` 取两节点 top-40 词项集合的交并比，`structDiff = 0` 同 scope、`1` 跨 scope。
- **衰减**：∝ 1/r²，长程但必然衰减。
- **可定向**：否（无向）。
- **噪声阈值**：`minSimilarity`（默认 0.12）以下的配对根本不成边；
  成边总阈值由 `forces.edge.autoQuantile`（默认 0.85 分位）在真实数据上定。

### 3.2 电磁力 electromagnetic（短程、强方向性、成键）

- **作用对象**：**显式指向**的关系：A 引用 B、超链接、import/require、路径包含、字段指向。
- **强度公式**：`strength = relationWeight × 1/log₂(2 + count)`；
  `relationWeight`：import 1.0、hyperlink 0.9、path-mention 0.7、field-pointer 0.6、same-namespace 0.35。
- **作用范围**：短程——只作用于有显式指向的一对节点。
- **衰减**：同一目标被引用次数越多，单条边越弱（对数衰减）。
- **可定向**：**是**。A 引 B 与 B 引 A 不等价——这正是它区别于引力的地方。
- **噪声阈值**：关系权重表里未列出的关系类型直接丢弃；每节点最多 `maxEdgesPerNode`（200）条电磁边。

### 3.3 强相互作用 strong（极短程、极强、不可分）

- **作用对象**：**同一源文件 / 同一记录内紧耦合的块**（例如事项简报同一节的多个条目、同一文件的不同小节）。
- **强度公式**：`strength = w / (1 + rankDecay·Δrank)`，`w = 0.9`，`Δrank` 为同组内序号差。
- **作用范围**：极短程——只在同 `sourceFile` 的节点之间。
- **衰减**：随组内距离快速衰减；只连相邻成员（chain），保证是「簇」而不是全连接。
- **可定向**：否（对称的耦合）。
- **噪声阈值**：材质必须 `strongCoupled = true`（code / decision / contract / config）才适用；
  其余材质的同文件关系归入弱相互作用。

### 3.4 弱相互作用 weak（极短程、随机、易衰变）

- **作用对象**：**只是共现**——同一关键词、同批次、同时间窗、偶然同名。
- **强度公式**：`strength = w · exp(−Δdays / τ) · sameOrbitBonus`，`w = 0.25`、`τ = 30 天`、
  `sameOrbitBonus = 1.4`（同轨道共现更可能相关）。
- **作用范围**：极短程——同一弱词表项的成员两两之间。
- **衰减**：随时间差指数衰减；同名同批的偶然性由 `maxCoocur`（默认 40）截断——
  一个词项关联超过 40 个节点时视为公共词，丢弃（噪声阈值）。
- **可定向**：否。
- **噪声阈值**：`maxCoocur`；此外强度必须 ≥ 总阈值才成边。

### 3.5 合成合力

```
saturate(x) = k·x / (x + k)          // k = 0.35，强作用的饱和函数
total = w_gravity·F_g + w_electromagnetic·F_em + w_strong·saturate(F_s) + w_weak·F_w
```

默认权重：gravity 1.0、electromagnetic 1.2、strong 0.8、weak 0.5。

**为什么这样合成**：

- **加权求和**而非乘积：乘积会让任一弱项把整条边压成 0，失去「多证据累积」的意义。
- **强作用做饱和**：`saturate` 让再紧耦合的簇也有上界，
  防止「同一文件里的两个条目」压过真正的语义匹配——这是硬约束。
- **引力的长程项单独留给排序**：引力边数量多、幅度小，它在图里是「背景骨架」；
  真正影响检索名次的是节点自身 `gravity`（质量 + 入链），见 §5。

### 3.6 合力喂给两处

1. **检索排序**：`final = (rel × (1 + β·gravity) + forceBonus) × statusPenalty`，
   其中 `rel` 是 BM25 原始分，**语义匹配永远优先**；`forceBonus` 有上限 `forceBoostMax = 0.25`，
   不允许合力喧宾夺主。
2. **关联图**：`total ≥ threshold` 才成边；阈值默认由真实数据分位数确定（`autoQuantile = 0.85`），
   另有 `minTotal = 0.02` 兜底；每节点最多 `maxEdgesPerNode = 40` 条边。

---

## 4. 计算管线（分阶段）

```
1 scan      遍历数据源，按扩展名与排除规则收集文件
2 extract   抽 title / summary / keywords / anchors / status
3 nodes     组装条目（含事项简报拆条、侧栏项目条目）
4 material  判定材质（可判定规则）
5 celestial 算 activity → mass → density(+effectiveMass) → gravity → rotation → orbit
6 forces    抽引用关系 → 电磁/强/弱/引力四力 → 合成 → 定阈值 → 裁边
7 index     写 entries.json / postings.json / edges.json / orbits.json / meta.json
```

每个阶段都是**纯函数或无外部依赖的步骤**，可单独测试：
单元测试直接调用 `src/` 里的函数；`src/cli.mjs build --verify` 连跑两次比对哈希。

---

## 5. 检索排序

```
BM25: score(q,d) = Σ_t idf(t) · (tf·(k1+1)) / (tf + k1·(1−b+b·dl/avgdl))
      k1 = 1.2, b = 0.75
final = (score × (1 + 0.35·gravity) + forceBonus≤0.25) × statusPenalty
statusPenalty: 作废 ×0.35, 待定 ×1.0, 现行 ×1.0
```

**为什么这样加权**：语义匹配是主项；质量与引力只做**乘法小加成**（大体量、同类高价值条目略微靠前）；
合力加成有硬上限；作废条目大幅降权但不被完全排除（有时正需要查历史结论）。

**命中片段**：命中后回源文件按行扫描，输出 `行号 + 该行文本`（可附字节偏移），
默认取 3 条、彼此间隔 ≥3 行，按命中词长计分后按行号排序输出。

---

## 6. 可复算校验与敏感性分析

### 6.1 确定性要求

- 同一份索引数据 + 同一份参数 → 两次运行结果**逐位一致**（`npm run verify` 比对 entries 的规范化哈希）。
- 不使用随机数、不使用当前时间参与任何被哈希的字段（`builtAt` 单独放在 meta 里）。
- 排序全部带**确定性 tie-break**（分数相等时按 id 字典序）。
- 所有集合遍历前排序（文件列表、边列表、轨道成员）。

### 6.2 黄金样例

`tests/golden.test.mjs` 固定一组输入（假语料 + 固定参数），断言输出快照哈希与关键字段；
改动算法必须同步更新快照，并在 PR 里说明为什么变。

### 6.3 参数敏感性

`scripts/sensitivity.mjs` 对每个权重做单参数扰动（默认 ±30%），输出：

| 报告 | 含义 |
| --- | --- |
| top-1 命中率变化 | 排名对参数有多敏感 |
| 平均名次漂移 | 结论稳定性 |
| 边数变化 | 图规模对阈值有多敏感 |

结论型结论最敏感的是 `query.gravityBoost` 与 `forces.combine.w_electromagnetic`；
图规模最敏感的是 `forces.edge.autoQuantile`。

---

## 7. 扩展指引

### 7.1 加一个新量

1. 在 §2 的定义表里写：定义、输入、归一化、输出量纲、默认值、取值范围。
2. 在 `config/params.json` 加参数（带 `_说明`），**不要在代码里写魔法数字**。
3. 在 `src/` 实现纯函数（无副作用、无随机、无当前时间依赖）。
4. 在 `tests/` 加单测：至少一条正常输入、一条边界输入。
5. 跑 `npm test` 与 `npm run verify`。

### 7.2 加第五种力（最小示例）

力的接口只有一个形状：`{ from, to, type, strength }`。以「加一种同目录力」为例：

```js
// src/forces.mjs
export function siblingDirEdges(nodes, ctx) {
  const P = ctx.params.forces.siblingDir;
  const byDir = new Map();
  for (const n of nodes) {
    if (!n.path) continue;
    const dir = path.dirname(n.path);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(n);
  }
  const edges = [];
  for (const members of byDir.values()) {
    members.sort((a, b) => (a.id < b.id ? -1 : 1));
    for (let i = 0; i + 1 < members.length; i++) {
      edges.push({ from: members[i].id, to: members[i + 1].id, type: 'siblingDir', strength: P.w });
    }
  }
  return edges;
}
```

```js
// src/pipeline2.mjs —— 只改这一处主干
const sib = siblingDirEdges(nodes, ctx);
const composed = composeEdges(em.concat(st, wk, gr, sib), ctx);
```

```json
// config/params.json
"forces": { "siblingDir": { "w": 0.3 } },
"combine": { "w_siblingDir": 0.6 }
```

再把 `w_siblingDir` 加进 `composeEdges()` 的求和即可。**主干管线不用改**。

---

## 8. 与已有机制的对应

| 本项目 | 已有机制 | 对应关系 |
| --- | --- | --- |
| 质量 mass | 看板里的权重与优先级 | 体量、影响力、层级、活跃度决定一条内容值多少 |
| 有效质量 effectiveMass | 同上，但按信息浓度折算 | 排序真正使用的分量 |
| 引力 gravity | 检索排序与「相关文件」连线 | 大体量、被引用的条目对查询更有牵引力 |
| 自转 rotation | 一条任务多久没动静算停滞 | 变更频率估计复访节奏 |
| 公转 orbit | 未处置条目回到主视野的节奏 | 轨道周期决定回浮节奏 |
| 电磁力 | 页面/文档之间的显式引用 | import、链接、路径包含 |
| 强相互作用 | 同一文件/同一事务内的紧耦合块 | 决策、契约、配置、代码内部 |
| 弱相互作用 | 关键词共现带来的「相关推荐」 | 同名同批的偶然关联 |

---

## 9. 边界与已知限制

- 四项基本力与天体量是**类比语言 + 可操作定义**，不是物理量；
  每个量的输入与归一化都写在本文与 `config/params.json` 里，可用脚本复算。
- 归一化依赖全库分布：语料规模变化会改变质量与密度的绝对值（相对关系不变）。
- 中文分词用**二元组**而非词典分词：无外部依赖，但会切出跨词边界的噪声词，
  靠 BM25 的 idf 与阈值消化。
- 电磁力目前从**首部 60 行 + 索引文本**抽取引用关系，
  全文件级的 import 扫描未做（成本与收益的取舍，写在 `config/params.json` 的注释里可调）。
- 强相互作用按「同源文件相邻成员」成链，不做函数级的语义切分。
