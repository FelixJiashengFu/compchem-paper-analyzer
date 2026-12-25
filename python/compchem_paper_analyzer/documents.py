"""Read local paper text without fetching external resources or extracting archives."""

from __future__ import annotations

import io
import os
import re
import stat
import subprocess
import sys
import zipfile
from pathlib import Path, PureWindowsPath

MAX_CHARS = 300_000
MAX_ARTIFACT_CHARS = 4_000_000
MAX_BYTES = 24 * 1024 * 1024
MAX_PAGES = 300
MAX_XML_BYTES = 8 * 1024 * 1024
_EXTENSIONS = {".txt", ".md", ".pdf", ".docx"}
_ARTIFACT_EXTENSIONS = {
    ".txt",
    ".md",
    ".cif",
    ".xyz",
    ".inp",
    ".gjf",
    ".com",
    ".mdp",
    ".out",
    ".log",
    ".in",
    ".lmp",
    ".vasp",
}
_ARTIFACT_BASENAMES = {"incar", "poscar", "contcar", "kpoints", "outcar"}
_DEVICE = re.compile(
    r"^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³]) *(?:\.|$)", re.IGNORECASE
)


class DocumentError(ValueError):
    """A document cannot be safely read or has no usable text layer."""


def _local_path(value: str | Path) -> Path:
    raw = os.fspath(value)
    windows = PureWindowsPath(raw)
    # Check the raw spelling before pathlib or OS calls can interpret network
    # shares, Win32 device names, alternate data streams or drive-relative paths.
    if (
        not raw.strip()
        or "\x00" in raw
        or raw.replace("\\", "/").startswith("//")
        or raw.startswith("\\")
        or (windows.drive and not windows.root)
        or (os.name == "nt" and windows.root and not windows.drive)
        or any(
            ":" in part or _DEVICE.match(part) for part in windows.parts if part != windows.anchor
        )
    ):
        raise DocumentError("Use a local file path. URLs, UNC and device paths are unsupported.")
    return Path(raw)


def _read_bytes(path: Path, root: Path | None) -> bytes:
    if root is not None:
        base = _local_path(root).absolute()
        target = path if path.is_absolute() else base / path
        if not target.is_relative_to(base) or ".." in target.parts:
            raise DocumentError("The document must be inside the configured paper directory.")
        relative = target.relative_to(base)
        if not base.is_dir():
            raise DocumentError("The configured paper directory is unavailable.")
        base = _local_path(base.resolve(strict=True))
        path = base
        for part in relative.parts:
            path = path / part
            info = path.lstat()
            if stat.S_ISLNK(info.st_mode) or (
                getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
            ):
                raise DocumentError("Links are not allowed in the configured paper directory.")
        path = path.resolve(strict=True)
        if not path.is_relative_to(base):
            raise DocumentError("The document must be inside the configured paper directory.")
    else:
        path = _local_path(path.resolve(strict=True))

    info = path.stat()
    if not stat.S_ISREG(info.st_mode):
        raise DocumentError("Expected a regular document file.")
    if info.st_size > MAX_BYTES:
        raise DocumentError("Document exceeds the 24 MiB file limit.")
    with path.open("rb") as stream:
        if not os.path.samestat(info, os.fstat(stream.fileno())):
            raise DocumentError("Document changed while opening it.")
        data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise DocumentError("Document exceeds the 24 MiB file limit.")
    return data


def _check_length(length: int) -> None:
    if length > MAX_CHARS:
        raise DocumentError(f"Document exceeds {MAX_CHARS} characters. Supply a shorter excerpt.")


def _pdf(data: bytes) -> str:
    from pypdf import PdfReader

    if not data.startswith(b"%PDF-"):
        raise DocumentError("Invalid PDF header.")
    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted:
        raise DocumentError("Encrypted PDFs are unsupported. Supply an unlocked copy.")
    if len(reader.pages) > MAX_PAGES:
        raise DocumentError(f"PDF exceeds {MAX_PAGES} pages. Supply a shorter excerpt.")
    pages = []
    length = 0
    for number, page in enumerate(reader.pages, 1):
        body = (page.extract_text() or "").strip()
        if body:
            block = f"[Page {number}]\n{body}"
            length += len(block) + (2 if pages else 0)
            _check_length(length)
            pages.append(block)
    if not pages:
        raise DocumentError("PDF has no extractable text. Run OCR on scanned pages first.")
    return "\n\n".join(pages)


def _docx(data: bytes) -> str:
    from defusedxml.ElementTree import iterparse

    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entry = archive.getinfo("word/document.xml")
        if entry.file_size > MAX_XML_BYTES:
            raise DocumentError("The DOCX document XML exceeds 8 MiB.")
        if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
            raise DocumentError("Unsupported DOCX compression.")
        # Only read the main XML. Ignore relationships, macros and embedded files.
        chunks: list[str] = []
        length = 0
        with archive.open(entry) as xml:
            for _, element in iterparse(xml, forbid_dtd=True):
                tag = element.tag.rsplit("}", 1)[-1]
                if tag == "t":
                    piece = element.text or ""
                elif tag in {"p", "br", "cr", "tr"}:
                    piece = "\n"
                elif tag in {"tab", "tc"}:
                    piece = "\t"
                else:
                    piece = ""
                if tag in {"tc", "tr"} and chunks and chunks[-1] in {"\n", "\t"}:
                    chunks.pop()
                    length -= 1
                element.clear()
                if piece:
                    length += len(piece)
                    _check_length(length)
                    chunks.append(piece)
    return "".join(chunks)


def _extract_binary(data: bytes, suffix: str) -> str:
    # A malformed PDF must not stall the stdio MCP server indefinitely. Pass
    # only bytes to the parser so it never resolves a user-supplied filename.
    try:
        result = subprocess.run(
            [sys.executable, __file__, suffix],
            check=False,
            input=data,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=30,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
    except subprocess.TimeoutExpired:
        raise DocumentError("Document parsing exceeded 30 seconds.") from None
    if result.returncode == 2 and result.stdout:
        raise DocumentError(result.stdout.decode("utf-8"))
    if result.returncode:
        raise DocumentError(f"Cannot parse this {suffix[1:].upper()} document.")
    return result.stdout.decode("utf-8")


def read_document(path: str | Path, *, root: Path | None = None) -> str:
    """Read UTF-8 TXT/Markdown, PDF or DOCX. Relative paths use root when set."""
    file = _local_path(path)
    suffix = file.suffix.lower()
    if suffix not in _EXTENSIONS:
        raise DocumentError("Supported document formats are .txt, .md, .pdf and .docx.")
    try:
        data = _read_bytes(file, root)
    except (OSError, RuntimeError):
        raise DocumentError("Cannot open the document. Check its path and permissions.") from None
    if suffix in {".txt", ".md"}:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise DocumentError("Please save this text document as UTF-8.") from None
    else:
        text = _extract_binary(data, suffix)
    _check_length(len(text))
    if "\x00" in text:
        raise DocumentError("Document contains binary data or invalid text encoding.")
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        raise DocumentError("Document contains no extractable text.")
    return text


def _is_supported_artifact(file: Path) -> bool:
    name = file.name.lower()
    suffix = file.suffix.lower()
    return (
        suffix in _ARTIFACT_EXTENSIONS
        or name in _ARTIFACT_BASENAMES
        or name.startswith(("in.", "incar", "poscar", "contcar", "kpoints", "outcar"))
    )


def read_artifact_document(path: str | Path, *, root: Path | None = None) -> str:
    """Read a computational input, output log or crystal structure safely."""
    file = _local_path(path)
    if not _is_supported_artifact(file):
        raise DocumentError(
            "Unsupported computational file format. Expected POSCAR/INCAR/KPOINTS/OUTCAR, CIF, XYZ, pw.in, LAMMPS, MDP, CP2K, Gaussian or ORCA files."
        )
    try:
        data = _read_bytes(file, root)
    except (OSError, RuntimeError):
        raise DocumentError("Cannot open the computational file. Check its path and permissions.") from None
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("latin-1")
    if "\x00" in text:
        raise DocumentError("Computational file contains binary NUL bytes.")
    if len(text) > MAX_ARTIFACT_CHARS:
        raise DocumentError(
            f"Computational file exceeds {MAX_ARTIFACT_CHARS} characters. Supply a trimmed excerpt."
        )
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        raise DocumentError("Computational file is empty.")
    return text


if __name__ == "__main__":
    parser = {".pdf": _pdf, ".docx": _docx}[sys.argv[1]]
    try:
        sys.stdout.buffer.write(parser(sys.stdin.buffer.read(MAX_BYTES + 1)).encode("utf-8"))
    except DocumentError as error:
        sys.stdout.buffer.write(str(error).encode("utf-8"))
        sys.exit(2)
