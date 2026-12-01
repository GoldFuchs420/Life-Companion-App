/**
 * Design-Tokens + Design-Grundlage (FA-900/901/903-Basis, FA-002, Issues
 * #132/#133/#35): die zentralen Tokens (dunkle Grundflaeche #121212,
 * kraeftige Kategorie-Palette, 48-dp-Touch-Ziele) und ein statischer Scan
 * ueber App.tsx + WochenansichtScreen - Icon + beschriftete Flaeche je
 * Menueeintrag (FA-002), accessibilityRole "tab" (FA-903) und Kategorie-
 * Farbe als sichtbarer Punkt an jeder Kalender-Instanz (FA-901).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ABSTAND,
  FARBEN,
  KATEGORIE_PALETTE,
  TOUCH_TARGET_MIN,
  kategorieFarbe,
} from '../../src/view/design/Tokens';

const APP_TSX = readFileSync(path.join(process.cwd(), 'App.tsx'), 'utf8');
const WOCHE_TSX = readFileSync(
  path.join(process.cwd(), 'src/view/wochenansicht/WochenansichtScreen.tsx'),
  'utf8',
);

describe('Design-Tokens (FA-900)', () => {
  it('dunkle Grundflaeche #121212, klare Flaechen und Textfarben', () => {
    expect(FARBEN.hintergrund).toBe('#121212');
    expect(FARBEN.flaeche).toBe('#1E1E1E');
    expect(FARBEN.text).toBe('#FFFFFF');
    expect(FARBEN.textSekundaer).toBe('#BDBDBD');
  });

  it('Abstands-Raster und 48-dp-Touch-Ziel (FA-903-Grundlage)', () => {
    expect(ABSTAND).toEqual({ xs: 4, s: 8, m: 12, l: 16, xl: 24 });
    expect(TOUCH_TARGET_MIN).toBe(48);
  });
});

describe('Kategorie-Farb-Sprache (FA-901)', () => {
  it('kraeftige Palette mit mindestens 8 unterscheidbaren Farben', () => {
    expect(KATEGORIE_PALETTE.length).toBeGreaterThanOrEqual(8);
    expect(new Set(KATEGORIE_PALETTE).size).toBe(KATEGORIE_PALETTE.length);
    for (const f of KATEGORIE_PALETTE) expect(f).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it('gueltige Seed-Farbe durchgereicht; ungueltig/leer -> deterministischer Palette-Fallback', () => {
    expect(kategorieFarbe('#F57C00')).toBe('#F57C00');
    expect(kategorieFarbe('  #00897B  ')).toBe('#00897B');
    expect(kategorieFarbe(null, 3)).toBe(KATEGORIE_PALETTE[3]);
    expect(kategorieFarbe('rot', 3)).toBe(KATEGORIE_PALETTE[3]);
    // Determinismus: gleicher Index -> gleiche Farbe (konsistent ueberall)
    expect(kategorieFarbe(undefined, 9)).toBe(kategorieFarbe(undefined, 1));
  });

  it('FA-901 im Kalender sichtbar: Instanz rendert Kategorie-Farbe als Punkt', () => {
    expect(WOCHE_TSX).toContain('kategorieFarbe(');
    expect(WOCHE_TSX).toContain('instanz-farbe-');
    expect(WOCHE_TSX).toContain('backgroundColor: farbe');
  });
});

describe('Menueeintraege mit Icon + beschrifteter Flaeche (FA-002)', () => {
  it('App.tsx: Tab-Leiste nutzt TabIcon + Text-Label je Bereich', () => {
    expect(APP_TSX).toContain('TabIcon');
    expect(APP_TSX).toContain("import { TabIcon");
    for (const bereich of [
      'woche',
      'kochen',
      'mangel',
      'rezeptbuch',
      'rezepte',
      'suche',
      'statistik',
      'einkauf',
      'details',
      'bestand',
      'einstellungen',
      'verwaltung',
    ]) {
      expect(APP_TSX).toContain(`'${bereich}'`);
    }
    // Icon reagiert auf den aktiven Zustand
    expect(APP_TSX).toContain('aktiv={screen === b}');
  });

  it('TabIcon deckt alle zwoelf Bereiche mit je einer SVG-Form ab', () => {
    const icon = readFileSync(
      path.join(process.cwd(), 'src/view/design/TabIcon.tsx'),
      'utf8',
    );
    for (const bereich of [
      'woche',
      'kochen',
      'mangel',
      'rezeptbuch',
      'rezepte',
      'suche',
      'statistik',
      'einkauf',
      'details',
      'bestand',
      'einstellungen',
      'verwaltung',
    ]) {
      expect(icon).toContain(`case '${bereich}'`);
    }
    expect(icon).toContain("viewBox=\"0 0 24 24\"");
  });
});

describe('Barrierefreiheit-Grundlage (FA-903, Teilumsetzung)', () => {
  it('Tabs: accessibilityRole "tab" + State + 48-dp-minHeight ueber Token', () => {
    expect(APP_TSX).toContain('accessibilityRole="tab"');
    expect(APP_TSX).toContain('accessibilityState={{ selected: screen === b }}');
    expect(APP_TSX).toContain('minHeight: TOUCH_TARGET_MIN');
    expect(APP_TSX).toContain('TOUCH_TARGET_MIN');
  });

  it('Icon ist dekorativ (TalkBack liest nur das beschriftete Tab)', () => {
    const icon = readFileSync(
      path.join(process.cwd(), 'src/view/design/TabIcon.tsx'),
      'utf8',
    );
    expect(icon).toContain('accessibilityElementsHidden');
  });
});
