import { describe, expect, it } from "vitest";
import zlib from "node:zlib";
import {
  extractDocxTextFromBytes,
  extractLocalDocument,
  extractPdfTextFromBytes,
} from "../client/src/lib/localFileParser";

function buildStoredOrDeflateZip(entryName: string, payload: Buffer, deflate: boolean): Uint8Array {
  const nameBuf = Buffer.from(entryName, "utf8");
  const compData = deflate ? zlib.deflateRawSync(payload) : payload;
  const method = deflate ? 8 : 0;

  const localHeader = Buffer.alloc(30 + nameBuf.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(method, 8);
  localHeader.writeUInt32LE(compData.length, 18);
  localHeader.writeUInt32LE(payload.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(localHeader, 30);

  const cdHeader = Buffer.alloc(46 + nameBuf.length);
  cdHeader.writeUInt32LE(0x02014b50, 0);
  cdHeader.writeUInt16LE(20, 4);
  cdHeader.writeUInt16LE(20, 6);
  cdHeader.writeUInt16LE(method, 10);
  cdHeader.writeUInt32LE(compData.length, 20);
  cdHeader.writeUInt32LE(payload.length, 24);
  cdHeader.writeUInt16LE(nameBuf.length, 28);
  cdHeader.writeUInt32LE(0, 42);
  nameBuf.copy(cdHeader, 46);

  const cdOffset = localHeader.length + compData.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cdHeader.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return new Uint8Array(Buffer.concat([localHeader, compData, cdHeader, eocd]));
}

function buildSyntheticPdf(streamBytes: Buffer, compressed: boolean, cmap?: Buffer): Uint8Array {
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n", "latin1")];
  const objs: string[] = [];
  if (cmap) {
    const cDef = zlib.deflateSync(cmap);
    objs.push(
      `1 0 obj\n<< /Type /Page /Resources << /Font << /F1 3 0 R >> >> /Contents 2 0 R >>\nendobj\n`,
      `3 0 obj\n<< /Type /Font /Subtype /Type0 /ToUnicode 4 0 R >>\nendobj\n`
    );
    const sBody = compressed ? zlib.deflateSync(streamBytes) : streamBytes;
    const streamObj = Buffer.concat([
      Buffer.from(`2 0 obj\n<< /Length ${sBody.length}${compressed ? " /Filter /FlateDecode" : ""} >>\nstream\n`, "latin1"),
      sBody,
      Buffer.from("\nendstream\nendobj\n", "latin1"),
    ]);
    const cmapObj = Buffer.concat([
      Buffer.from(`4 0 obj\n<< /Length ${cDef.length} /Filter /FlateDecode >>\nstream\n`, "latin1"),
      cDef,
      Buffer.from("\nendstream\nendobj\n", "latin1"),
    ]);
    return new Uint8Array(Buffer.concat([...parts, Buffer.from(objs.join(""), "latin1"), streamObj, cmapObj, Buffer.from("%%EOF", "latin1")]));
  }
  const sBody = compressed ? zlib.deflateSync(streamBytes) : streamBytes;
  const pageObj = Buffer.from("1 0 obj\n<< /Type /Page /Contents 2 0 R >>\nendobj\n", "latin1");
  const streamObj = Buffer.concat([
    Buffer.from(`2 0 obj\n<< /Length ${sBody.length}${compressed ? " /Filter /FlateDecode" : ""} >>\nstream\n`, "latin1"),
    sBody,
    Buffer.from("\nendstream\nendobj\n", "latin1"),
  ]);
  return new Uint8Array(Buffer.concat([...parts, pageObj, streamObj, Buffer.from("%%EOF", "latin1")]));
}

describe("localFileParser", () => {
  it("extracts text and tables from deflated DOCX files", async () => {
    const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>VASP 6.3</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>ENCUT</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>520 eV</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`;
    const bytes = buildStoredOrDeflateZip("word/document.xml", Buffer.from(xml, "utf8"), true);
    const out = await extractDocxTextFromBytes(bytes);
    expect(out).toBe("VASP 6.3\nENCUT\t520 eV");
  });

  it("extracts text from FlateDecode PDFs with ToUnicode CMap and rejects encrypted PDFs", async () => {
    const cmap = Buffer.from(
      "begincmap\n1 beginbfchar\n<01> <0050>\n<02> <0042>\n<03> <0045>\nendbfchar\nendcmap",
      "latin1"
    );
    const content = Buffer.from("BT /F1 12 Tf <010203> Tj [( 520 eV)] TJ ET", "latin1");
    const pdfBytes = buildSyntheticPdf(content, true, cmap);
    const text = await extractPdfTextFromBytes(pdfBytes);
    expect(text).toBe("[Page 1]\nPBE 520 eV");

    const encrypted = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n", "latin1");
    await expect(extractPdfTextFromBytes(encrypted)).rejects.toThrow("加密 PDF");
  });

  it("extracts computational text files with UTF-8 or Latin-1 fallback", async () => {
    const raw = Buffer.from("ENCUT = 520 ! Temp 300\xb0C\n", "latin1");
    const res = await extractLocalDocument({
      name: "INCAR",
      size: raw.length,
      async arrayBuffer() {
        return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      },
    });
    expect(res.kind).toBe("artifact");
    expect(res.text).toContain("ENCUT = 520");
    expect(res.warnings.length).toBe(1);
  });
});
