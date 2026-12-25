import os
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from compchem_paper_analyzer.documents import (
    MAX_BYTES,
    MAX_CHARS,
    MAX_XML_BYTES,
    read_artifact_document,
    read_document,
)
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject


def test_text_and_root(tmp_path: Path):
    paper = tmp_path / "正文.MD"
    paper.write_text("  PBE 泛函\n截断能 520 eV  ", encoding="utf-8-sig")
    for path, root in [(paper, None), (paper, tmp_path), (paper.name, tmp_path)]:
        assert read_document(path, root=root) == "PBE 泛函\n截断能 520 eV"


@pytest.mark.parametrize("data", [b"", b" \n\t", b"\x00data", b"\xff\xfd"])
def test_reject_nontext(tmp_path: Path, data: bytes):
    paper = tmp_path / "paper.txt"
    paper.write_bytes(data)
    with pytest.raises(ValueError):
        read_document(paper)


def test_limits(tmp_path: Path):
    paper = tmp_path / "paper.txt"
    paper.write_bytes(b"a" * MAX_CHARS)
    assert len(read_document(paper)) == MAX_CHARS
    paper.write_bytes(b"a" * (MAX_CHARS + 1))
    with pytest.raises(ValueError, match="characters"):
        read_document(paper)
    with paper.open("wb") as stream:
        stream.truncate(MAX_BYTES + 1)
    with pytest.raises(ValueError, match="MiB"):
        read_document(paper)


@pytest.mark.parametrize(
    "path",
    [
        r"\\server\share\paper.pdf",
        "//example.org/data/paper.docx",
        r"\\?\C:\paper.txt",
        r"\\.\pipe\paper.md",
        "C:paper.txt",
        "NUL.txt",
        "COM1.md",
        "paper.txt:hidden.md",
        "https://example.org/paper.pdf",
    ],
)
def test_reject_nonlocal_or_device_names_before_access(path: str):
    with pytest.raises(ValueError, match="local file path"):
        read_document(path)


def test_root_restrictions(tmp_path: Path):
    root = tmp_path / "papers"
    root.mkdir()
    outside = tmp_path / "outside.txt"
    outside.write_text("external", encoding="utf-8")
    for path in (outside, "../outside.txt", root / ".." / outside.name):
        with pytest.raises(ValueError, match="inside"):
            read_document(path, root=root)
    with pytest.raises(ValueError, match="Cannot open"):
        read_document("missing.txt", root=root)
    with pytest.raises(ValueError, match="formats"):
        read_document("paper.exe", root=root)
    (root / "directory.pdf").mkdir()
    with pytest.raises(ValueError, match="regular"):
        read_document("directory.pdf", root=root)


def test_reject_link_outside_root(tmp_path: Path):
    root = tmp_path / "papers"
    root.mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "paper.txt").write_text("external", encoding="utf-8")
    link = root / "link"
    if os.name == "nt":
        # Directory junctions do not require the Windows symlink privilege.
        import _winapi

        try:
            _winapi.CreateJunction(str(outside), str(link))
        except PermissionError:
            pytest.skip("Sandbox blocks Windows directory junction creation.")
    else:
        link.symlink_to(outside, target_is_directory=True)
    with pytest.raises(ValueError, match="Links"):
        read_document(link / "paper.txt", root=root)


def _write_docx(path: Path, xml: str):
    with ZipFile(path, "w", ZIP_DEFLATED) as archive:
        archive.writestr("word/document.xml", xml)
        archive.writestr("word/ignored.xml", "Must not appear")


def test_docx_runs_tables_and_unicode(tmp_path: Path):
    paper = tmp_path / "paper.docx"
    _write_docx(
        paper,
        """<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
        <w:p><w:r><w:t>V</w:t></w:r><w:r><w:t>ASP 6</w:t></w:r></w:p>
        <w:tbl><w:tr>
          <w:tc><w:p><w:r><w:t>截断能</w:t></w:r></w:p></w:tc>
          <w:tc><w:p><w:r><w:t>520 eV</w:t></w:r></w:p></w:tc>
        </w:tr></w:tbl>
        <w:p><w:r><w:t>DFT</w:t><w:br/><w:t>PBE</w:t></w:r></w:p>
        </w:body></w:document>""",
    )
    assert read_document(paper) == "VASP 6\n截断能\t520 eV\nDFT\nPBE"


def test_docx_limits_and_entities(tmp_path: Path):
    paper = tmp_path / "paper.docx"
    _write_docx(paper, "x" * (MAX_XML_BYTES + 1))
    with pytest.raises(ValueError, match="XML exceeds"):
        read_document(paper)
    _write_docx(paper, '<!DOCTYPE t [<!ENTITY word "hello">]><t>&word;</t>')
    with pytest.raises(ValueError, match="Cannot parse"):
        read_document(paper)


def test_pdf_preserves_physical_page_numbers(tmp_path: Path):
    paper = tmp_path / "paper.pdf"
    pdf = PdfWriter()
    pdf.add_blank_page(300, 300)
    page = pdf.add_blank_page(300, 300)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
    )
    contents = DecodedStreamObject()
    contents.set_data(b"BT /F1 12 Tf 20 100 Td (PBE 520 eV) Tj ET")
    page.replace_contents(contents)
    pdf.write(paper)
    assert read_document(paper) == "[Page 2]\nPBE 520 eV"


def test_pdf_empty_or_invalid(tmp_path: Path):
    paper = tmp_path / "paper.pdf"
    pdf = PdfWriter()
    pdf.add_blank_page(300, 300)
    pdf.write(paper)
    with pytest.raises(ValueError, match="OCR"):
        read_document(paper)
    paper.write_bytes(b"invalid")
    with pytest.raises(ValueError, match="Invalid PDF"):
        read_document(paper)


def test_read_artifact_document_and_security(tmp_path: Path):
    root = tmp_path / "work"
    root.mkdir()
    incar = root / "INCAR"
    incar.write_text("ENCUT = 520\n", encoding="utf-8")
    assert read_artifact_document("INCAR", root=root) == "ENCUT = 520"
    (root / "bad.exe").write_text("bad", encoding="utf-8")
    with pytest.raises(ValueError, match="Unsupported computational file"):
        read_artifact_document("bad.exe", root=root)
    with pytest.raises(ValueError, match="inside"):
        read_artifact_document("../outside.xyz", root=root)
    (root / "nullbyte.log").write_bytes(b"abc\x00def")
    with pytest.raises(ValueError, match="NUL"):
        read_artifact_document("nullbyte.log", root=root)
