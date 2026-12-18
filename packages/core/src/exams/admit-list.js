// Turns a sheet (array of rows of cells) into admit-card rows. Pure: no files, no database.
export const ADMIT_LIST_MAX = 600;
const NAME_MAX = 100;

const ALIASES = {
  name: ['name', 'student', 'student name', 'students name', 'student s name', 'full name', 'নাম', 'শিক্ষার্থীর নাম', 'ছাত্রের নাম', 'ছাত্র ছাত্রীর নাম'],
  className: ['class', 'ক্লাস', 'শ্রেণি', 'শ্রেণী'],
  roll: ['roll', 'roll no', 'roll number', 'rollno', 'রোল', 'রোল নং', 'রোল নম্বর'],
  section: ['section', 'শাখা'],
  date: ['exam date', 'date', 'পরীক্ষার তারিখ', 'তারিখ'],
};

const norm = (v) => String(v ?? '').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
// eslint-disable-next-line no-control-regex
const clean = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();

function columnsOf(row) {
  const out = {};
  row.forEach((cell, i) => {
    const h = norm(cell);
    for (const [key, names] of Object.entries(ALIASES)) if (out[key] === undefined && names.map(norm).includes(h)) out[key] = i;
  });
  return out;
}

/** matrix: rows of cells (strings or numbers). Returns { ok, rows:[{name,className,roll,section,date}], warnings } or { ok:false, error }. */
export function mapAdmitRows(matrix, { max = ADMIT_LIST_MAX } = {}) {
  const rows = Array.isArray(matrix) ? matrix.filter((r) => Array.isArray(r)) : [];
  let headerAt = -1;
  let cols = {};
  for (let i = 0; i < Math.min(rows.length, 5); i += 1) {
    const c = columnsOf(rows[i]);
    if (c.name !== undefined) { headerAt = i; cols = c; break; }
  }
  let body;
  if (headerAt >= 0) body = rows.slice(headerAt + 1);
  else if (rows.length && rows.every((r) => r.filter((x) => clean(x)).length <= 1)) { cols = { name: 0 }; body = rows; } // a bare list of names
  else return { ok: false, error: 'Add a header row with a Name column (and optionally Class, Roll, Section, Exam date).' };

  const out = [];
  const warnings = [];
  const seen = new Set();
  body.forEach((r, i) => {
    const line = (headerAt >= 0 ? headerAt + 2 : 1) + i; // 1-based sheet row
    const get = (k) => (cols[k] === undefined ? '' : clean(r[cols[k]]));
    const name = get('name');
    if (!name) { if (r.some((x) => clean(x))) warnings.push(`Row ${line}: no name, skipped.`); return; }
    if (name.length > NAME_MAX) { warnings.push(`Row ${line}: name is longer than ${NAME_MAX} characters, skipped.`); return; }
    const row = { name, className: get('className'), roll: get('roll'), section: get('section'), date: get('date') };
    const key = `${row.className}|${row.section}|${row.roll}`.toLowerCase();
    if (row.roll && seen.has(key)) warnings.push(`Row ${line}: roll ${row.roll} appears twice in the same class and section.`);
    seen.add(key);
    out.push(row);
  });
  if (!out.length) return { ok: false, error: 'No student names found.' };
  if (out.length > max) return { ok: false, error: `Too many students at once (limit ${max}). Split the list.` };
  return { ok: true, rows: out, warnings };
}

/** Minimal CSV reader: quotes, escaped quotes, commas or tabs/semicolons, CRLF. */
export function parseListCsv(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = [',', '\t', ';'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (q) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i += 1; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
