# CompChem Paper Analyzer · 计算化学论文审读

Offline analysis of computational chemistry methods, numerical claims, computational artifacts, and supporting information. Includes a Python library, CLI (**11 subcommands**), **17 MCP tools**, **3 prompts**, and **10 bilingual review guides (50 checks)**. No API key, separate Node installation or web server required. The local engine runs the same bundled TypeScript rules as the web app.

## 快速体验 / Quick start

Requires Python 3.10+ on a platform with a compatible `mini-racer` wheel. Install the distribution from a local wheel.

```bash
python -m pip install ./compchem_paper_analyzer-2.4.0-py3-none-any.whl
compchem-paper skills
compchem-paper analyze paper.pdf --si SI.docx --format md -o review.md
compchem-paper review paper.txt --skill compchem-electrocatalysis
compchem-paper evidence paper.pdf "plane-wave cutoff"
compchem-paper compare first.pdf second.pdf third.pdf --format md -o matrix.md
compchem-paper batch papers_dir/ --format csv -o summary.csv
compchem-paper check-artifacts paper.pdf POSCAR INCAR KPOINTS --format md
compchem-paper peer-review paper.pdf --venue nature --lang bilingual
compchem-paper deck paper.pdf vasp --structure POSCAR
```

Use `-` for UTF-8 stdin. Outputs are JSON by default (with `--format md|csv|latex` on `compare`/`batch`). New files are created exclusively unless overwritten by tool design. For `compchem-paper verify paper.txt claims.json`, put a JSON array in `claims.json`, for example `[{"metric":"E_ads","value":"-0.34","unit":"eV"}]`.

```python
from pathlib import Path
from compchem_paper_analyzer import (
    ArtifactInput,
    analyze_paper,
    draft_peer_review,
    find_evidence,
    generate_input,
    parse_artifact,
    verify_artifacts,
    verify_numbers,
)

text = "[Page 3]\nPeriodic DFT with VASP 6.3 used PBE-D3(BJ), ENCUT = 520 eV, 3x3x1 k-points."
si = "[Page 2]\nRelaxed coordinates converged within 0.02 eV/A."
report = analyze_paper(text, supplement=si)
print(report["audit"]["summary"])
print(find_evidence(text, "k-points", supplement=si))
print(verify_numbers(text, [{"metric": "cutoff", "value": "520", "unit": "eV"}]))

poscar = Path("POSCAR").read_text(encoding="utf-8")
parsed = parse_artifact("POSCAR", poscar)
diff = verify_artifacts(text, [ArtifactInput(filename="POSCAR", content=poscar)], supplement=si)
review = draft_peer_review(text, venue="acs", lang="bilingual", supplement=si)
deck = generate_input(text, "cp2k", structure_artifact=parsed)
```

## MCP over stdio

Use the absolute path to the installed executable when the client does not inherit the virtual environment's PATH. An equivalent command is `python -m compchem_paper_analyzer.mcp_server`.

```json
{
  "mcpServers": {
    "compchem": {
      "command": "compchem-paper-mcp",
      "args": []
    }
  }
}
```

- **Review & Batch Compare** with `list_skills`, `analyze_paper`, `analyze_file`, `review_methods`, `compare_papers` (2–20 papers, cross-protocol warnings, MD/CSV/LaTeX), and `draft_peer_review` (`general`/`nature`/`acs`/`rsc`/`jcp`).
- **Artifacts & Evidence** with `parse_artifact`, `verify_artifacts`, `verify_artifact_files` (14 formats: `POSCAR`, `CIF`, `XYZ`, `INCAR`, `KPOINTS`, `OUTCAR`, `pw.in`, LAMMPS, GROMACS `.mdp`, CP2K `.inp`, Gaussian `.gjf`/`.log`, ORCA `.inp`/`.out`), `find_evidence`, and `verify_numbers`.
- **Draft structure-aware inputs** with `generate_input` for **7 targets**: `vasp`, `qe`, `lammps`, `gaussian`, `orca`, `gromacs`, and `cp2k` (accepts optional `structure_artifact`). Review defaults, coordinates, and placeholders before running anything.
- **Check calculations** with `convert_energy`, `eyring_rate`, `population_ratio`, `md_sanity`, and `suggest_kpoints`.
- **Read guides & prompts** at `compchem://skills/catalog` or `compchem://skills/{skill_id}` (**10 skills**). Prompts are `peer_review`, `compare_protocols`, and `reproducibility_audit`.

File access via MCP (`analyze_file`, `verify_artifact_files`) is off by default. Set the server environment variable `COMPCHEM_PAPER_ROOT` to a dedicated absolute directory containing only papers and artifact files you intend to expose. The client receives findings and excerpts. Check your client's data handling before using unpublished material. CLI file arguments are independent of this MCP setting.

## 适用范围与限制

支持周期性 DFT、分子量子化学、分子动力学、增强采样与自由能、机器学习势、激发态与光谱、吸附与 GCMC、过渡态与反应路径、**电催化与电化学界面（`compchem-electrocatalysis`）**、**多尺度 QM/MM 模拟（`compchem-qmmm`）**。默认自动识别，手动指定时可重复使用 `--skill`。用 `compchem-paper skills compchem-qmmm` 查看单个指南。

PDF 只读取可提取的文字，扫描件需先做 OCR。DOCX 读取正文和表格，TXT / Markdown 与计算附件使用 UTF-8。每个文件最多 24 MiB，PDF 最多 300 页，DOCX 主 XML 最多 8 MiB。每篇正文与 SI 合计最多 300,000 个字符。中英文问题均可用，术语识别以常见英文方法名和缩写为主。

每个识别项和审计项尽量附原句、页码与章节。仅在引言等处提到而未使用的方法带 `mentionOnly` 标记，不参与审计和比较。规则命中仅供定位。六维分数衡量规则覆盖，不能证明论文结论正确。物理一致性（光谱、Gibbs–Helmholtz、Eyring、k 点、CHE 过电位）与附件交叉核查依赖文本可解析数值，重要结论仍须人工对照原输入文件与补充材料复核。

[Project repository](https://github.com/FelixJiashengFu/compchem-paper-analyzer) · MIT
