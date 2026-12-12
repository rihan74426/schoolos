import { describe, expect, it } from 'vitest';
import { tourStops } from './tour.js';

describe('tourStops', () => {
  it('owner sees all seven stops in order', () => {
    const all = ['home', 'people', 'academic', 'finance', 'communication', 'institution'];
    expect(tourStops('OWNER', all).map((s) => s.id)).toEqual(['home', 'people', 'academic', 'finance', 'communication', 'institution', 'help']);
  });
  it('never includes an area the role cannot open, but always keeps home and help', () => {
    const ids = tourStops('TEACHER', ['home', 'academic']).map((s) => s.id);
    expect(ids).toEqual(['home', 'academic', 'help']);
  });
  it('adds a role note only where it applies', () => {
    expect(tourStops('TEACHER', ['academic']).find((s) => s.id === 'academic')?.body).toMatch(/assigned/);
    expect(tourStops('OWNER', ['academic']).find((s) => s.id === 'academic')?.body).not.toMatch(/assigned/);
  });
  it('uses no personal data in any text', () => {
    for (const s of tourStops('OWNER', ['people', 'academic', 'finance', 'communication', 'institution'])) expect(`${s.title} ${s.body}`).not.toMatch(/\d{4,}|@|\+880/);
  });
});
