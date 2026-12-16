import { randomUUID } from "node:crypto";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type UploadField = "deck" | "financials" | "report";

export type FileValidationResult =
  | {
      ok: true;
      mimeType: string;
      sizeBytes: number;
    }
  | {
      ok: false;
      reason: string;
    };

const PDF_MAGIC = Buffer.from("%PDF-", "ascii");
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE2_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const XLS_MIME = "application/vnd.ms-excel";

export function generateStorageKey(networkSlug: string): string {
  const safeSlug = networkSlug.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return `${safeSlug}/${randomUUID()}`;
}

function isPdf(bytes: Buffer): boolean {
  return bytes.length >= PDF_MAGIC.length && bytes.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC);
}

function isZip(bytes: Buffer): boolean {
  return bytes.length >= ZIP_MAGIC.length && bytes.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC);
}

function isOle2(bytes: Buffer): boolean {
  return bytes.length >= OLE2_MAGIC.length && bytes.subarray(0, OLE2_MAGIC.length).equals(OLE2_MAGIC);
}

function isValidUtf8TextCsv(bytes: Buffer): boolean {
  if (bytes.includes(0x00)) return false;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const text = decoder.decode(bytes.subarray(0, Math.min(bytes.length, 64 * 1024)));
    return text.trim().length > 0;
  } catch {
    return false;
  }
}

export function validateUploadedFile(
  bytes: Buffer,
  options: {
    field: UploadField;
    fileName: string;
    declaredMimeType: string;
    maxSizeBytes?: number;
  }
): FileValidationResult {
  const maxBytes = options.maxSizeBytes ?? MAX_UPLOAD_BYTES;
  if (bytes.byteLength === 0) {
    return { ok: false, reason: "Uploaded file is empty." };
  }
  if (bytes.byteLength > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return { ok: false, reason: `File exceeds the ${maxMb} MB size limit.` };
  }

  const ext = options.fileName.trim().toLowerCase().split(".").pop() ?? "";
  const declared = options.declaredMimeType.trim().toLowerCase();

  if (options.field === "deck" || options.field === "report") {
    if (!isPdf(bytes)) {
      return { ok: false, reason: "File must be a valid PDF document." };
    }
    if (declared && declared !== "application/pdf" && declared !== "application/octet-stream") {
      return { ok: false, reason: "File must have PDF content type." };
    }
    return {
      ok: true,
      mimeType: "application/pdf",
      sizeBytes: bytes.byteLength,
    };
  }

  // Financials: PDF or spreadsheet (.xlsx, .xls, .csv)
  if (isPdf(bytes)) {
    return {
      ok: true,
      mimeType: "application/pdf",
      sizeBytes: bytes.byteLength,
    };
  }

  if (isZip(bytes) && (ext === "xlsx" || declared === XLSX_MIME)) {
    return {
      ok: true,
      mimeType: XLSX_MIME,
      sizeBytes: bytes.byteLength,
    };
  }

  if (isOle2(bytes) && (ext === "xls" || declared === XLS_MIME)) {
    return {
      ok: true,
      mimeType: XLS_MIME,
      sizeBytes: bytes.byteLength,
    };
  }

  if (
    (ext === "csv" || declared === "text/csv" || declared === "application/csv") &&
    isValidUtf8TextCsv(bytes)
  ) {
    return {
      ok: true,
      mimeType: "text/csv",
      sizeBytes: bytes.byteLength,
    };
  }

  return {
    ok: false,
    reason:
      "Financial statements must be a valid PDF or spreadsheet (.xlsx, .xls, .csv).",
  };
}
