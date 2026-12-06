import { describe, expect, it } from 'vitest';
import { inspectLogo, placementFromParam, LOGO_MAX_BYTES } from './logo.js';

const png = (w, h, interlace = 0) => {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = 6; b[28] = interlace;
  return b;
};
const jpeg = (w, h, comps = 3) => {
  const b = Buffer.alloc(30);
  b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xe0; b.writeUInt16BE(4, 4); // APP0, 2 payload bytes
  b[8] = 0xff; b[9] = 0xc0; b.writeUInt16BE(17, 10); b[12] = 8; b.writeUInt16BE(h, 13); b.writeUInt16BE(w, 15); b[17] = comps;
  return b;
};

describe('inspectLogo', () => {
  it('reads PNG and JPEG sizes from the bytes', () => {
    expect(inspectLogo(png(200, 120))).toEqual({ ok: true, contentType: 'image/png', width: 200, height: 120 });
    expect(inspectLogo(jpeg(300, 150))).toEqual({ ok: true, contentType: 'image/jpeg', width: 300, height: 150 });
  });
  it('refuses other formats, even if named like an image', () => {
    expect(inspectLogo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toMatchObject({ ok: false });
    expect(inspectLogo(Buffer.from('GIF89a......'))).toMatchObject({ ok: false });
    expect(inspectLogo(Buffer.alloc(0))).toMatchObject({ ok: false });
  });
  it('refuses interlaced PNG, CMYK JPEG, odd sizes and big files', () => {
    expect(inspectLogo(png(200, 200, 1))).toMatchObject({ ok: false, error: expect.stringContaining('Interlaced') });
    expect(inspectLogo(jpeg(200, 200, 4))).toMatchObject({ ok: false, error: expect.stringContaining('CMYK') });
    expect(inspectLogo(png(20, 200))).toMatchObject({ ok: false });
    expect(inspectLogo(png(3000, 200))).toMatchObject({ ok: false });
    expect(inspectLogo(Buffer.concat([png(200, 200), Buffer.alloc(LOGO_MAX_BYTES)]))).toMatchObject({ ok: false });
  });
  it('does not run off the end of a truncated JPEG', () => {
    expect(inspectLogo(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))).toMatchObject({ ok: false });
  });
});

describe('placementFromParam', () => {
  it('accepts known placements in any case, otherwise undefined', () => {
    expect(placementFromParam('top')).toBe('TOP');
    expect(placementFromParam('Both')).toBe('BOTH');
    expect(placementFromParam('none')).toBe('NONE');
    expect(placementFromParam('nope')).toBeUndefined();
    expect(placementFromParam(null)).toBeUndefined();
  });
});
