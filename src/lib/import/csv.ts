import { z } from "zod";

export interface CsvRowError {
  rowNumber: number;
  message: string;
}

export interface CsvParseResult<T> {
  rows: T[];
  errors: CsvRowError[];
}

export function parseCsvText(input: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  const text = input.replace(/^\uFEFF/, "");

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && next === "\n") {
        i += 1;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function mapRowsToObjects(rawRows: string[][]): {
  records: Array<{ rowNumber: number; data: Record<string, string> }>;
  error?: string;
} {
  if (rawRows.length < 2) {
    return {
      records: [],
      error: "CSV must include a header row and at least one data row.",
    };
  }

  const headers = rawRows[0].map((h) => h.trim().toLowerCase());
  const records = rawRows.slice(1).map((cells, idx) => {
    const data: Record<string, string> = {};
    headers.forEach((header, colIdx) => {
      if (header) {
        data[header] = (cells[colIdx] ?? "").trim();
      }
    });
    return { rowNumber: idx + 2, data };
  });

  return { records };
}

const memberRowSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Valid email is required"),
  role: z.enum(["admin", "analyst", "member", "portfolio_company"]),
  phone: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  committees: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(";")
            .map((item) => item.trim())
            .filter(Boolean)
        : []
    ),
});

export type ParsedMemberRow = z.infer<typeof memberRowSchema>;

export function parseMembersCsv(csvText: string): CsvParseResult<ParsedMemberRow> {
  const rawRows = parseCsvText(csvText);
  const mapped = mapRowsToObjects(rawRows);
  if (mapped.error) {
    return { rows: [], errors: [{ rowNumber: 1, message: mapped.error }] };
  }

  const rows: ParsedMemberRow[] = [];
  const errors: CsvRowError[] = [];

  for (const record of mapped.records) {
    const parsed = memberRowSchema.safeParse(record.data);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join("; ");
      errors.push({ rowNumber: record.rowNumber, message: msg });
    } else {
      rows.push(parsed.data);
    }
  }

  return { rows, errors };
}

const portfolioRowSchema = z.object({
  name: z.string().min(1, "Company name is required"),
  sector: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : "Other")),
  instrument: z.string().min(1, "Instrument is required"),
  amount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Amount must be a positive number"),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .length(3, "Currency must be a 3-letter ISO 4217 code"),
  invested_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "invested_on must be YYYY-MM-DD"),
  status: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : "active"))
    .pipe(z.enum(["active", "exited", "written_off"])),
  investors: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(";")
            .map((item) => item.trim().toLowerCase())
            .filter(Boolean)
        : []
    ),
  company_email: z
    .string()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.trim().toLowerCase() : null))
    .pipe(z.string().email("Invalid company_email").nullable()),
});

export type ParsedPortfolioRow = z.infer<typeof portfolioRowSchema>;

export function parsePortfolioCsv(
  csvText: string
): CsvParseResult<ParsedPortfolioRow> {
  const rawRows = parseCsvText(csvText);
  const mapped = mapRowsToObjects(rawRows);
  if (mapped.error) {
    return { rows: [], errors: [{ rowNumber: 1, message: mapped.error }] };
  }

  const rows: ParsedPortfolioRow[] = [];
  const errors: CsvRowError[] = [];

  for (const record of mapped.records) {
    const parsed = portfolioRowSchema.safeParse(record.data);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join("; ");
      errors.push({ rowNumber: record.rowNumber, message: msg });
    } else {
      rows.push(parsed.data);
    }
  }

  return { rows, errors };
}
