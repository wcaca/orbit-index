# 贡献指南

## 数据与代码分离（硬要求）

仓库里**只有**：代码、算法文档、测试、假示例数据、许可证、配置模板。

**不进仓库**：真实索引数据、真实绝对路径、个人文档正文、账本、事件流、私有地址、任何凭据。
本地真实配置请写成 `config/sources.local.json`（已被 `.gitignore` 忽略），
运行时用 `--sources config/sources.local.json` 指定。

## 提交前自查

1. `npm test` 通过。
2. `npm run verify` 的确定性校验输出「一致」。
3. 新增的示例数据必须是虚构的（假项目名、假路径）。
4. 不引入任何模型调用：所有量必须由确定性公式算出。
5. 不在代码里写魔法数字：权重与阈值进 `config/params.json`。

## 加一个新量

1. 在 `docs/ALGORITHM.md` 的定义表里写清：定义、输入、归一化、输出量纲、默认值、取值范围。
2. 在 `config/params.json` 里加参数与默认值（带 `_说明`）。
3. 在 `src/` 里实现纯函数（输入 → 输出，无副作用、无随机、无时间依赖）。
4. 在 `tests/` 里补单测：至少一条正常输入、一条边界输入。
5. 跑 `npm test` 与 `npm run verify`。

## 加第五种力

力是「边」的来源，接口见 `src/forces.mjs`：`{ from, to, type, strength }`。
新增一种力只需实现一个函数 `(nodes, ctx) => edges`，
然后在 `src/pipeline2.mjs` 的 `computeForces()` 里把它并入 `composeEdges()` 的输入，
并在 `config/params.json` 的 `forces.combine` 里给它一个权重。
主干管线不用改。最小示例见 `docs/ALGORITHM.md` 的「扩展指引」一节。
