# CompChem Paper Analyzer · 计算化学论文审读

Offline analysis of computational chemistry methods, numerical claims and supporting information. Includes a Python library, CLI, 13 MCP tools, two prompts and eight bilingual review guides. No API key, separate Node installation or web server required. The local engine runs the same bundled TypeScript rules as the web app.

## 快速体验 / Quick start

Requires Python 3.10+ on a platform with a compatible `mini-racer` wheel. Install the distribution from a local wheel.

```bash
python -m pip install ./compchem_paper_analyzer-2.3.0-py3-none-any.whl
compchem-paper skills
compchem-paper analyze paper.pdf --si SI.docx --format md -o review.md
compchem-paper review paper.txt --skill compchem-mlip
compchem-paper evidence paper.pdf "plane-wave cutoff"
compchem-paper compare first.pdf second.pdf -o matrix.json
compchem-paper deck paper.pdf orca
```

Use `-` for UTF-8 stdin. Outputs are JSON by default. New files are created exclusively. For `compchem-paper verify paper.txt claims.json`, put a JSON array in `claims.json`, for example `[{"metric":"E_ads","value":"-0.34","unit":"eV"}]`.

```python
from compchem_paper_analyzer import analyze_paper, find_evidence, verify_numbers

text = "[Page 3]\nPeriodic DFT with VASP 6.3 used a plane-wave cutoff of 520 eV."
si = "[Page 2]\nA 3x3x1 Monkhorst-Pack k-point mesh was used."
report = analyze_paper(text, supplement=si)
print(report["audit"]["summary"])
for item in report["settings"]:  # each with the sentence, page and section it came from
    print(item["label"], item["values"], item.get("evidence"))
print(report["reviews"][0]["checks"])
print(find_evidence(text, "k-point", supplement=si))
print(verify_numbers(text, [{"metric": "cutoff", "value": "520", "unit": "eV"}]))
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

- **Review** with `list_skills`, `analyze_paper`, `analyze_file`, `review_methods` and `compare_papers`.
- **Trace evidence** with `find_evidence` and `verify_numbers`.
- **Draft inputs** with `generate_input` for VASP, Quantum ESPRESSO, LAMMPS, Gaussian or ORCA. Review defaults, coordinates and placeholders before running anything.
- **Check calculations** with `convert_energy`, `eyring_rate`, `population_ratio`, `md_sanity` and `suggest_kpoints`.
- **Read guides** at `compchem://skills/catalog` or `compchem://skills/{skill_id}`. Prompts are `peer_review` and `compare_protocols`.

File access via MCP is off by default. Set the server environment variable `COMPCHEM_PAPER_ROOT` to a dedicated absolute directory containing only papers you intend to expose. The client receives findings and excerpts. Check your client's data handling before using unpublished material. CLI file arguments are independent of this MCP setting.

## 适用范围与限制

支持周期性 DFT、分子量子化学、分子动力学、增强采样与自由能、机器学习势、激发态与光谱、吸附与 GCMC、过渡态与反应路径。默认自动识别，手动指定时可重复使用 `--skill`。用 `compchem-paper skills compchem-md` 查看单个指南。

PDF 只读取可提取的文字，扫描件需先做 OCR。DOCX 读取正文和表格，TXT / Markdown 使用 UTF-8。每个文件最多 24 MiB，PDF 最多 300 页，DOCX 主 XML 最多 8 MiB。每篇正文与 SI 合计最多 300,000 个字符。中英文问题均可用，术语识别以常见英文方法名和缩写为主。

每个识别项和审计项尽量附原句、页码与章节。仅在引言等处提到而未使用的方法带 `mentionOnly` 标记，不参与审计和比较。规则命中仅供定位。六维分数衡量规则覆盖，不能证明论文结论正确。数值核验检查带符号的数字、指数、相邻单位与局部数字序列，不判定指标归属、统计有效性或单位等价。保留 `[Page N]` 标签可帮助追溯页码。主文和 SI 使用各自页码。网络文献导入和基于大模型的问答仍由原网页提供。

[Project repository](https://github.com/FelixJiashengFu/compchem-paper-analyzer) · MIT
