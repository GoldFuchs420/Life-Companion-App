/**
 * Design-Tokens (FA-900, FA-901, Issue #132/#133): zentrale, verbindliche
 * Design-Konstanten nach der Orientierung an "Simple Time Tracker" (F-Droid)
 * - dunkle Grundflaeche, klare Flaechen, kraeftige Kategoriefarben, grosse
 * Touch-Targets. Alle Screens beziehen Flaechen-/Textfarben aus diesem Modul;
 * Kategorien behalten ihre Seed-Farbe, ohne Farbe greift die Palette (FA-901:
 * konsistente Farb-Sprache, im Kalender sichtbar). Touch-Ziele mindestens
 * 48 dp (FA-903-Grundlage).
 */

/** Dunkle Farb-Basis (FA-900): Hintergrund #121212, klare Flaechen. */
export const FARBEN = {
  hintergrund: '#121212',
  flaeche: '#1E1E1E',
  flaecheErhaben: '#2C2C2C',
  rahmen: '#424242',
  text: '#FFFFFF',
  textSekundaer: '#BDBDBD',
  textTertiaer: '#9E9E9E',
  akzent: '#4CAF50',
  ok: '#4CAF50',
  warnung: '#FFB74D',
  fehler: '#E57373',
  neutral: '#757575',
} as const;

/**
 * Kraeftige Palette (FA-901) fuer Kategorien ohne eigene Farbe - der
 * Fallback ist ueber den Index deterministisch, damit dieselbe Kategorie
 * ueberall dieselbe Farbe bekommt.
 */
export const KATEGORIE_PALETTE: readonly string[] = [
  '#7C4DFF', '#0288D1', '#00897B', '#F57C00',
  '#5D4037', '#455A64', '#C2185B', '#AFB42B',
];

/** Minimale Touch-Ziel-Groesse in dp (FA-903: min. 48 dp). */
export const TOUCH_TARGET_MIN = 48;

/** Abstands-Raster (FA-900: klare Flaechen, ruhiges Layout). */
export const ABSTAND = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;

/**
 * Kategorie-Farbe (FA-901): gueltige Hex-Farbe durchreichen, sonst
 * deterministischer Palette-Fallback (nie unlesbar/transparent).
 */
export function kategorieFarbe(farbe: string | null | undefined, index = 0): string {
  const sauber = farbe == null ? null : farbe.trim();
  if (sauber != null && /^#[0-9a-fA-F]{6}$/.test(sauber)) return sauber;
  return KATEGORIE_PALETTE[Math.abs(index) % KATEGORIE_PALETTE.length]!;
}
