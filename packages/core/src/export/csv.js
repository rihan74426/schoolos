// CSV for spreadsheets. Any text cell that a spreadsheet could run as a formula (=, +, -, @, tab, CR first)
// gets a leading apostrophe, so a student named "=HYPERLINK(...)" is shown, not executed.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** headers: string[]; rows: unknown[][]. CRLF line ends (what Excel expects). */
export function toCsv(headers, rows) {
  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
