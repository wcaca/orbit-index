# orbit-index

**确定性项目/页面索引引擎** —— 把散落的源码、文档、页面与结论建成可按需检索的索引，
让「开工前先查索引、任务中优先扩索引」这件事有工具可依。

全程**零大模型调用**：所有量（质量、引力、自转、公转、材质、密度、四项基本力）都由确定性公式算出，
同一份输入两次运行**逐位一致**。

## 这是什么

一个索引引擎 + 一套可公开阅读的算法：

- **检索**：BM25 打分，结果带**行号命中片段**，只取此刻该用的那部分，不必整篇塞进上下文。
- **天体层**：每个条目带质量、有效质量、材质、密度、自转周期、公转周期与所属轨道。
- **关系层**：四项基本力（引力 / 电磁力 / 强相互作用 / 弱相互作用）合成合力，
  合力同时喂给检索排序与关联图。
- **流程层**：定义表 → 参数表 → 分阶段管线 → 确定性校验 → 敏感性分析 → 扩展指引，都在
  [`docs/ALGORITHM.md`](docs/ALGORITHM.md)。

> 「质量 / 引力 / 自转 / 公转 / 四项基本力」是**借用的组织语言**，不是物理定律。
> 每个量都给了可操作定义（取什么输入、怎么归一化、输出什么量纲），可用脚本复算。

## 安装

零依赖，Node ≥ 18 即可：

```bash
git clone https://github.com/wcaca/orbit-index.git
cd orbit-index
npm test          # 18 条单元测试
```

## 用法

### 构建索引

```bash
node src/cli.mjs build --sources config/sources.example.json --out ./data
```

`--sources` 指向一份数据源配置（哪些目录、哪些扩展名、排除什么）。
真实使用时请写自己的配置文件放在仓库外，用 `--sources` 指定。

### 查询

```bash
node src/cli.mjs query '卡片 形状' --index ./data --top 5
node src/cli.mjs query '卡顿' --index ./data --type 文档 --json
```

输出形如：

```
[1] demo-docs::samples/corpus/demo-project/docs/卡片视觉规格.md
    路径 .../卡片视觉规格.md
    说明 规定示例项目里卡片的形状编码与状态轨，供检索演示。
    类型 文档 / 材质 文档 / 状态 现行（文件头无作废/被取代声明，按现行收录）
    归属 demo-project　质量 0.74　有效质量 0.50　密度 0.06　引力 0.93
    自转 1h（下次复访 ...）　公转 139h（下次回浮 ...）
    片段 L1  # 卡片视觉规格（示例）
```

每条结果都带：**id、路径、一句话说明、命中片段（带行号）**。

### PowerShell

```powershell
.\scripts\query.ps1 '卡片 形状' -Top 5
$env:ORBIT_INDEX = 'D:\path\to\index'; .\scripts\query.ps1 '卡顿'
```

## 参数与算法

所有权重、阈值、衰减系数集中在 [`config/params.json`](config/params.json)，代码里没有魔法数字。
定义、公式、归一化方式、量纲、默认值与取值范围见 [`docs/ALGORITHM.md`](docs/ALGORITHM.md)。

## 校验与敏感性

```bash
npm run verify      # 同一份输入连跑两次，比对规范化哈希
node scripts/sensitivity.mjs config/sources.example.json .tmp/sens '卡片,形状'
node scripts/measure-context.mjs ./data '卡片 形状'   # 上下文体积对照
node scripts/publish-scan.mjs                          # 发布前扫描
```

## 扩展

- **加一个新量**：见 `docs/ALGORITHM.md` §7.1。
- **加第五种力**：见 `docs/ALGORITHM.md` §7.2 —— 实现一个 `(nodes, ctx) => edges` 函数即可，主干管线不用改。

## 数据与代码分离

仓库里只有代码、算法文档、测试、**假示例数据**与许可证。
真实索引数据、真实路径、个人文档内容一律不进仓库（见 [`CONTRIBUTING.md`](CONTRIBUTING.md)）。

## 许可

[MIT](LICENSE)
