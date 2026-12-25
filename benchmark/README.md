# 提取准确率与一致性基准

`papers.json` 记录 **34 篇** Europe PMC 开放获取论文的 PMCID 与按方法/正文人工核对标注的计算设置，分为三组：
- **Set A（14 篇）** 与 **Set B（11 篇）**：共 25 篇开发集论文（`v2.3` 遗留的 4 类已知错误已在 `v2.4` 中全部修复）。
- **Set C（9 篇）**：`v2.4` 新增盲测留出集（覆盖电催化周期 DFT、酶/DNA QM/MM、经典蛋白–配体 MD、DLPNO-CCSD(T) 反应路径、CP2K AIMD + VASP OT-MLFF + LAMMPS MACE + PLUMED 元动力学，以及 TeraChem/VASP + NequIP/DeePMD 机器学习势），**标注完成后保持规则代码完全未针对 Set C 调参**，用于测量对未知文献的真实泛化能力。

仓库不含论文原文，`run.py` 会从 Europe PMC 自动下载并缓存到指定目录（默认 `benchmark/.cache`）。

```bash
pnpm build:engine
python -m pip install -e .
python benchmark/run.py
```

脚本会逐篇输出漏报与多报明细，并打印三组（A / B / C）与总计的 **precision / recall / F1**、**逐字段精确率/召回率**以及全部 34 篇论文上的 **`consistency-*` 物理与单位一致性检查汇总**。

## 最新基准结果（v2.4.0）

| 数据集 | 论文数 | 查准率 (Precision) | 查全率 (Recall) | F1 | 统计 |
|---|---:|---:|---:|---:|---|
| Set A（开发集修复后） | 14 | 100.0% | 100.0% | 100.0% | 151 ok / 0 extra / 0 missed |
| Set B（开发集修复后） | 11 | 100.0% | 100.0% | 100.0% | 141 ok / 0 extra / 0 missed |
| **Set C（盲测留出集，未调参）** | **9** | **90.3%** | **88.2%** | **89.2%** | **149 ok / 16 extra / 20 missed** |
| **全部合并（Set A + B + C）** | **34** | **96.5%** | **95.7%** | **96.1%** | **441 ok / 16 extra / 20 missed** |

- **`consistency-*` 误报检验**：34 篇论文共触发 `{'pass': 3, 'info': 6}`（均为多尺度/多体系 MD 时长并列提示），**0 条虚假 warning/error**。

## 如何理解分数

- 每个标注值计一分。只统计 `expected` 中列出的字段，空列表表示该论文确无此项设置。
- 仅计入论文实际执行的方法；规则标为 `mentionOnly`（仅在引言/综述/参照文献提到）的项不计入得分。
- **Set A + B（25 篇）在 `v2.4` 中达到 100.0% / 100.0%**：此前 `v2.3` 的 4 类已知错误（平衡段与生产段混淆、结果/讨论温度或阈值误提取、D3 与 D3(BJ) 并存遗漏、被拒/对比软件及微溶剂化水分子误计）均已在 `shared/evidence.ts` 与 `server/compchemExtractor.ts` 中系统性修复。
- **Set C 为未调参盲测结果**：真实反映遇到未见写作风格与新缩写时的泛化基线，禁止事后为了刷分而修改提取规则或篡改标准答案。

## 盲测 Set C 暴露的泛化待改进点（留作后续版本基准）

1. **未收录方法/软件别名**：`ωB97X-V` 未收录于 `FUNCTIONALS` 表；`TeraChem` 未列入 `SOFTWARE_PATTERNS`；隐式溶剂模型 `ALPB`、力场 `Madrid-2019`、`VASP MLFF` 未收录；`CP2K/Quickstep code, version 4.1` 写法未匹配版本正则。
2. **缩写撞车与否决上下文**：`"Bayesian-estimated error of force (BEEF)"` 中的 `(BEEF)` 误触发 `BEEF-vdW`（PMC13592074）；探索性失败测试 `"exploratory tests revealed that PBE and PBE0 failed"` 仍被收入（PMC13573614）；`C-rescale` barostat 与 `sander` 等未完整映射。
3. **数值上下文边界**：`1000 Ry`（CP2K `Ecut`）与 `±49 K` 温度容差（PMC13648042）、`3.1 Å` 配位判据与 `3.5 Å` PLUMED RATIONAL 截止半径被误识为 PBC cutoff；微溶剂化显式水在未显式写作“explicit water molecules”变体时触发 `Explicit Water`；`MACE 5.8`/`MACE 0b3` 误解析为版本号；`30 ns` / `6 ns` 长期平衡与生产时长、以及 `0.01 ns`（10 ps 数据集切片）等时间尺度偶有交叉。
