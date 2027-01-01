import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  generateStorageKey,
  validateUploadedFile,
} from "@/lib/storage/validation";

describe("generateStorageKey", () => {
  it("generates random UUID keys scoped under network slug without company or file names", () => {
    const k1 = generateStorageKey("demo");
    const k2 = generateStorageKey("demo");
    expect(k1).not.toBe(k2);
    expect(k1).toMatch(/^demo\/[0-9a-f-]{36}$/);
  });
});

describe("validateUploadedFile", () => {
  it("accepts valid PDF bytes for deck uploads", () => {
    const pdfBytes = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
    const result = validateUploadedFile(pdfBytes, {
      field: "deck",
      fileName: "MaizeLink Deck.pdf",
      declaredMimeType: "application/pdf",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mimeType).toBe("application/pdf");
    }
  });

  it("rejects spoofed HTML or executable bytes disguised as a PDF deck", () => {
    const htmlBytes = Buffer.from("<html><script>alert(1)</script></html>");
    const result = validateUploadedFile(htmlBytes, {
      field: "deck",
      fileName: "evil.pdf",
      declaredMimeType: "application/pdf",
    });
    expect(result.ok).toBe(false);
  });

  it("rejects empty or oversized (>25 MB) files", () => {
    expect(
      validateUploadedFile(Buffer.alloc(0), {
        field: "deck",
        fileName: "empty.pdf",
        declaredMimeType: "application/pdf",
      }).ok
    ).toBe(false);

    const oversized = Buffer.concat([
      Buffer.from("%PDF-1.4\n"),
      Buffer.alloc(MAX_UPLOAD_BYTES + 1),
    ]);
    expect(
      validateUploadedFile(oversized, {
        field: "deck",
        fileName: "huge.pdf",
        declaredMimeType: "application/pdf",
      }).ok
    ).toBe(false);
  });

  it("accepts XLSX, XLS, and UTF-8 CSV spreadsheets for financials, while rejecting binary spoofs", () => {
    const xlsxBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    expect(
      validateUploadedFile(xlsxBytes, {
        field: "financials",
        fileName: "model.xlsx",
        declaredMimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }).ok
    ).toBe(true);

    const xlsBytes = Buffer.from([
      0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1,
    ]);
    expect(
      validateUploadedFile(xlsBytes, {
        field: "financials",
        fileName: "legacy.xls",
        declaredMimeType: "application/vnd.ms-excel",
      }).ok
    ).toBe(true);

    const csvBytes = Buffer.from("year,revenue\n2025,120000\n", "utf8");
    expect(
      validateUploadedFile(csvBytes, {
        field: "financials",
        fileName: "projections.csv",
        declaredMimeType: "text/csv",
      }).ok
    ).toBe(true);

    const binarySpoof = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]);
    expect(
      validateUploadedFile(binarySpoof, {
        field: "financials",
        fileName: "payload.csv",
        declaredMimeType: "text/csv",
      }).ok
    ).toBe(false);
  });
});
