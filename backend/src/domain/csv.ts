/** RFC 4180 CSV with protection against spreadsheet formula injection. */

export type CsvValue = string | number | boolean | null | undefined;

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function escapeCsvValue(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // A cell starting with = + - @ would be executed by Excel/Sheets. Numbers are safe.
  if (typeof value === 'string' && FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(headers: readonly string[], rows: readonly CsvValue[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(escapeCsvValue).join(','));
  // BOM so Excel opens UTF-8 (Arabic names etc.) correctly
  return `﻿${lines.join('\r\n')}\r\n`;
}

export const minutesToHours = (minutes: number): number => Math.round((minutes / 60) * 100) / 100;
