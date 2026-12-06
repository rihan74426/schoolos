// Institution logo checks, done on the raw bytes (no image library). pdfkit can embed PNG and JPEG only,
// so those are the only formats accepted. Anything else is refused with a plain message.
export const LOGO_MAX_BYTES = 400 * 1024;
export const LOGO_MIN_PX = 48;
export const LOGO_MAX_PX = 2000;
export const LOGO_PLACEMENTS = ['NONE', 'TOP', 'WATERMARK', 'BOTH'];

const fail = (error) => ({ ok: false, error });

function readPng(b) {
  if (b.length < 33 || b.toString('latin1', 12, 16) !== 'IHDR') return fail('This PNG file is damaged');
  if (b[28] !== 0) return fail('Interlaced PNG is not supported. Save it again without interlacing.');
  return { ok: true, contentType: 'image/png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function readJpeg(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const marker = b[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
    const len = b.readUInt16BE(i + 2);
    // Start-of-frame markers carry the size (0xC4, 0xC8 and 0xCC are not frames).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (b[i + 9] === 4) return fail('CMYK JPEG is not supported. Export it as RGB.');
      return { ok: true, contentType: 'image/jpeg', height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    if (len < 2) break;
    i += 2 + len;
  }
  return fail('This JPEG file is damaged');
}

/** Returns { ok:true, contentType, width, height } or { ok:false, error }. Never trusts a client-declared type. */
export function inspectLogo(bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes ?? []);
  if (b.length === 0) return fail('Choose an image file');
  if (b.length > LOGO_MAX_BYTES) return fail(`Logo is too large (limit ${LOGO_MAX_BYTES / 1024} KB)`);
  let r;
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) r = readPng(b);
  else if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) r = readJpeg(b);
  else return fail('Use a PNG or JPEG image');
  if (!r.ok) return r;
  if (r.width < LOGO_MIN_PX || r.height < LOGO_MIN_PX) return fail(`Logo is too small (at least ${LOGO_MIN_PX}px each way)`);
  if (r.width > LOGO_MAX_PX || r.height > LOGO_MAX_PX) return fail(`Logo is too large (at most ${LOGO_MAX_PX}px each way)`);
  return r;
}

/** Maps a ?logo= override to a placement; anything unknown means "use the school's default". */
export function placementFromParam(value) {
  const v = String(value ?? '').toUpperCase();
  return LOGO_PLACEMENTS.includes(v) ? v : undefined;
}
