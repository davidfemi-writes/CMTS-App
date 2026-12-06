interface ActiveExportScope {
  safeHarbor: boolean;
  capturedCount: number;
}

let activeExportScope: ActiveExportScope | null = null;

export function runWithSafeHarborScope<T>(
  safeHarbor: boolean,
  fn: () => T
): { result: T; recordCount: number } {
  activeExportScope = { safeHarbor, capturedCount: 0 };
  try {
    const result = fn();
    return { result, recordCount: activeExportScope.capturedCount };
  } finally {
    activeExportScope = null;
  }
}

const SENSITIVE_HEADER_PATTERNS = [
  'notes',
  'summary',
  'description',
  'capa',
  'message',
  'initials',
  'investigator',
  'principal investigator',
  'cra',
  'auditor',
  'assignee',
  'staff name',
  'personnel',
  'entered by',
  'signed by',
  'approved by',
  'actor',
  'member id',
  'uid',
  'createdby',
  'summary data',
];

const SENSITIVE_JSON_KEYS = new Set([
  'initials',
  'principalInvestigator',
  'craName',
  'leadAuditor',
  'staffName',
  'assigneeName',
  'enteredBy',
  'signedBy',
  'piApprovedBy',
  'displayName',
  'actorName',
  'actorUid',
  'uid',
  'createdBy',
  'updatedBy',
  'notes',
  'summary',
  'description',
  'capaNotes',
  'capaSummary',
  'screeningNotes',
  'messagePreview',
  'summaryData',
  'dpoContact',
  'email',
]);

function isSensitiveHeader(header: string): boolean {
  const norm = header.trim().toLowerCase();
  return SENSITIVE_HEADER_PATTERNS.some((pat) => norm.includes(pat));
}

function sanitizeSpreadsheetFormula(str: string): string {
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCell(val: string | number | boolean | null | undefined): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const safe = sanitizeSpreadsheetFormula(raw);
  if (safe.includes('"') || safe.includes(',') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function redactRowsForSafeHarbor(
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): (string | number | boolean | null | undefined)[][] {
  const maskedIndices = new Set<number>();
  headers.forEach((h, idx) => {
    if (isSensitiveHeader(h)) maskedIndices.add(idx);
  });
  if (maskedIndices.size === 0) return rows;
  return rows.map((row) =>
    row.map((cell, idx) => {
      if (!maskedIndices.has(idx)) return cell;
      if (cell === null || cell === undefined || String(cell).trim() === '') return '';
      return '[SAFE HARBOR REDACTED]';
    })
  );
}

function redactJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactJsonValue(item));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_JSON_KEYS.has(k)) {
        out[k] = v === '' || v === null || v === undefined ? v : '[SAFE HARBOR REDACTED]';
      } else {
        out[k] = redactJsonValue(v);
      }
    }
    return out;
  }
  return value;
}

function countJsonRecords(data: unknown): number {
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === 'object') {
    let total = 0;
    for (const val of Object.values(data as Record<string, unknown>)) {
      if (Array.isArray(val)) total += val.length;
    }
    return total || 1;
  }
  return 1;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const effectiveRows = activeExportScope?.safeHarbor
    ? redactRowsForSafeHarbor(headers, rows)
    : rows;
  if (activeExportScope) {
    activeExportScope.capturedCount += effectiveRows.length;
  }

  const lines = [
    headers.map(escapeCell).join(','),
    ...effectiveRows.map((row) => row.map(escapeCell).join(',')),
  ];

  triggerDownload(filename, lines.join('\n'), 'text/csv;charset=utf-8;');
}

export interface CsvSection {
  title: string;
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}

export function downloadMultiSectionCsv(filename: string, sections: CsvSection[]): void {
  const chunks: string[] = [];
  for (const section of sections) {
    const effectiveRows = activeExportScope?.safeHarbor
      ? redactRowsForSafeHarbor(section.headers, section.rows)
      : section.rows;
    if (activeExportScope) {
      activeExportScope.capturedCount += effectiveRows.length;
    }
    chunks.push(escapeCell(`=== ${section.title} ===`));
    chunks.push(section.headers.map(escapeCell).join(','));
    for (const row of effectiveRows) {
      chunks.push(row.map(escapeCell).join(','));
    }
    chunks.push('');
  }

  triggerDownload(filename, chunks.join('\n'), 'text/csv;charset=utf-8;');
}

export function downloadJson(filename: string, data: unknown): void {
  const effectiveData = activeExportScope?.safeHarbor ? redactJsonValue(data) : data;
  if (activeExportScope) {
    activeExportScope.capturedCount += countJsonRecords(effectiveData);
  }
  const content = JSON.stringify(effectiveData, null, 2);
  triggerDownload(filename, content, 'application/json;charset=utf-8;');
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeFilename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface LinearRegressionResult {
  slope: number;
  intercept: number;
  fitted: number[];
}

/**
 * Computes least-squares linear regression parameters (y = mx + b) and fitted values.
 */
export function computeLinearRegression(values: number[]): LinearRegressionResult {
  const n = values.length;
  if (n === 0) return { slope: 0, intercept: 0, fitted: [] };
  if (n === 1) {
    const val = Math.round(values[0] * 10) / 10;
    return { slope: 0, intercept: val, fitted: [val] };
  }

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }

  const denom = n * sumXX - sumX * sumX;
  const slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  return {
    slope,
    intercept,
    fitted: values.map((_, i) => Math.max(0, Math.round((slope * i + intercept) * 10) / 10)),
  };
}

/**
 * Computes least-squares linear regression values (y = mx + b) for a numeric series.
 */
export function computeLinearTrend(values: number[]): number[] {
  return computeLinearRegression(values).fitted;
}

/**
 * Steps a YYYY-MM calendar month string forward or backward by offsetMonths.
 */
export function shiftYearMonth(yearMonth: string, offsetMonths: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return yearMonth;
  const totalMonths = y * 12 + (m - 1) + offsetMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
}
