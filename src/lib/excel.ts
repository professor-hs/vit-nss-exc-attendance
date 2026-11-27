import * as XLSX from 'xlsx';
import { triggerFileDownload } from './format';

export interface ParsedExcelSheet {
  headers: string[];
  rows: Array<Record<string, string>>;
}

/**
 * Normalizes an Excel column header for resilient matching (handles extra spaces, tabs, BOM, punctuation).
 */
export function normalizeHeaderName(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Reads the first worksheet of an uploaded .xlsx / .xls Excel workbook into normalized row objects.
 */
export async function parseExcelFile(file: File): Promise<ParsedExcelSheet> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { headers: [], rows: [] };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (rawMatrix.length === 0) {
    return { headers: [], rows: [] };
  }

  // Locate the header row (handles optional title rows above the actual table headers)
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(rawMatrix.length, 10); i++) {
    const candidate = rawMatrix[i].map((cell) => normalizeHeaderName(String(cell ?? '')));
    const looksLikeHeader = candidate.some(
      (h) =>
        h.includes('register') ||
        h.includes('reg no') ||
        h === 'regno' ||
        h === 'registration number' ||
        h === 'programme' ||
        h === 'school'
    );
    if (looksLikeHeader) {
      headerRowIdx = i;
      break;
    }
  }

  const rawHeaders = rawMatrix[headerRowIdx].map((cell) =>
    normalizeHeaderName(String(cell ?? ''))
  );

  const rows: Array<Record<string, string>> = [];
  for (let i = headerRowIdx + 1; i < rawMatrix.length; i++) {
    const rawRow = rawMatrix[i];
    if (!Array.isArray(rawRow)) continue;
    const obj: Record<string, string> = {};
    let hasValue = false;
    rawHeaders.forEach((h, colIdx) => {
      if (!h) return;
      const val = String(rawRow[colIdx] ?? '').trim();
      if (val) hasValue = true;
      obj[h] = val;
    });
    if (hasValue) {
      rows.push(obj);
    }
  }

  return {
    headers: rawHeaders.filter(Boolean),
    rows,
  };
}

/**
 * Generates and downloads a formatted Microsoft Excel (.xlsx) file in the browser.
 */
export function downloadExcelTemplate(params: {
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  filename: string;
}): void {
  const aoa = [params.headers, ...params.rows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);

  worksheet['!cols'] = params.headers.map((header, colIdx) => {
    const maxLen = Math.max(
      header.length,
      ...params.rows.map((r) => String(r[colIdx] ?? '').length)
    );
    return { wch: Math.min(48, Math.max(14, maxLen + 4)) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, params.sheetName.slice(0, 31));

  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const safeName = params.filename.toLowerCase().endsWith('.xlsx')
    ? params.filename
    : `${params.filename}.xlsx`;
  triggerFileDownload(blob, safeName);
}
