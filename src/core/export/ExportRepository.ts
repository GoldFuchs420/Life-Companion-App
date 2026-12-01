/**
 * Export/Import eines Profil-Bundles als JSON (FA-104, TC-EXP).
 *
 * Das Bundle enthaelt alle Tabellen der Profil-DB bis auf db_meta (die
 * schema_version wird als Bundle-Header mitgefuehrt) und Views. Der Import
 * prueft alles VOR der Aufnahme (FA-800: kein Halbaufnahme-Zustand, keine
 * Abstuerze) und schreibt in einer Transaktion.
 */
import type { DbDriver } from '../db/driver';

export const BUNDLE_FORMAT = 'lifecompanion-profil';
export const BUNDLE_FORMAT_VERSION = 1;

export type BundleTabellen = Record<string, Record<string, unknown>[]>;

export interface Bundle {
  format: string;
  formatVersion: number;
  erstelltAm: string;
  schemaVersion: string;
  tabellen: BundleTabellen;
}

export interface ImportErgebnis {
  tabellen: { name: string; zeilen: number }[];
}

export class ExportFehler extends Error {
  readonly code: 'BUNDLE_UNGUELTIG' | 'BUNDLE_VERSION';

  constructor(code: 'BUNDLE_UNGUELTIG' | 'BUNDLE_VERSION', message: string) {
    super(message);
    this.name = 'ExportFehler';
    this.code = code;
  }
}

function ident(name: string): string {
  // Bezeichner werden immer in doppelte Anfuehrungszeichen eingeschlossen;
  // daher reicht die Abweisung von Leerstrings und eingebetteten Quotes
  // (Unicode-Spaltennamen wie normfaktor_nach_µg sind so erlaubt).
  if (name.length === 0 || /["\u0000]/.test(name)) {
    throw new ExportFehler('BUNDLE_UNGUELTIG', `Ungueltiger Bezeichner: ${name} (FA-800)`);
  }
  return `"${name}"`;
}

/** Alle Nutz-Tabellen der DB (ohne db_meta und sqlite-Interna). */
function alleTabellen(db: DbDriver): string[] {
  return db
    .all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' " +
      "AND name NOT LIKE 'sqlite_%' AND name != 'db_meta' ORDER BY name",
    )
    .map((r) => r.name);
}

function tabellenspalten(db: DbDriver, tabelle: string): string[] {
  return db.all<{ name: string }>(`PRAGMA table_info(${ident(tabelle)})`).map((r) => r.name);
}

function fremdschluesselZiele(db: DbDriver, tabelle: string): string[] {
  return db
    .all<{ table: string | null }>(`PRAGMA foreign_key_list(${ident(tabelle)})`)
    .map((r) => r.table)
    .filter((t): t is string => t !== null);
}

function metaWert(db: DbDriver, schluessel: string): string | null {
  const zeile = db.all<{ wert: string }>('SELECT wert FROM db_meta WHERE schluessel = ?', [schluessel])[0];
  return zeile ? zeile.wert : null;
}

/**
 * Einfuege-Reihenfolge parents-first: Kahn-Topo-Sortierung ueber die
 * FK-Kanten (PRAGMA foreign_key_list), deterministisch per Namens-Tiebreak.
 * FK-lose, nicht referenzierte Tabellen (z. B. calendar_sync) laufen bewusst
 * am Ende; sie haengen an keiner Kante.
 */
export function einfuegeReihenfolge(db: DbDriver, tabellen: string[]): string[] {
  const menge = new Set(tabellen);
  const abhaengig = new Map<string, string[]>();
  for (const t of tabellen) {
    abhaengig.set(
      t,
      fremdschluesselZiele(db, t).filter((z) => menge.has(z) && z !== t),
    );
  }
  const referenziert = new Set<string>();
  for (const ziele of abhaengig.values()) {
    for (const z of ziele) referenziert.add(z);
  }
  const aktiv = tabellen.filter((t) => abhaengig.get(t)!.length > 0 || referenziert.has(t));
  const passiv = tabellen.filter((t) => !aktiv.includes(t)).sort();

  const fertig = new Set<string>();
  const rest = new Set(aktiv);
  const reihenfolge: string[] = [];
  while (rest.size > 0) {
    const bereit = [...rest]
      .filter((t) => abhaengig.get(t)!.every((z) => fertig.has(z)))
      .sort();
    if (bereit.length === 0) break;
    for (const t of bereit) {
      reihenfolge.push(t);
      fertig.add(t);
      rest.delete(t);
    }
  }
  for (const t of [...rest].sort()) reihenfolge.push(t);
  return [...reihenfolge, ...passiv];
}

/** Exportiert alle Profil-Tabellen als JSON-Bundle (Zeilen je ORDER BY rowid). */
export function exportiereProfil(db: DbDriver, jetzt: Date = new Date()): Bundle {
  const tabellen: BundleTabellen = {};
  for (const name of alleTabellen(db)) {
    const spalten = tabellenspalten(db, name).map(ident).join(', ');
    tabellen[name] = db.all<Record<string, unknown>>(
      `SELECT ${spalten} FROM ${ident(name)} ORDER BY rowid`,
    );
  }
  return {
    format: BUNDLE_FORMAT,
    formatVersion: BUNDLE_FORMAT_VERSION,
    erstelltAm: jetzt.toISOString(),
    schemaVersion: metaWert(db, 'schema_version') ?? '',
    tabellen,
  };
}

/** Validiert den Bundle-Text vollstaendig, BEVOR irgendetwas aufgenommen wird. */
function leseBundle(db: DbDriver, bundleText: string): Bundle {
  let roh: unknown;
  try {
    roh = JSON.parse(bundleText);
  } catch {
    throw new ExportFehler('BUNDLE_UNGUELTIG', 'Datei ist kein gueltiges JSON (FA-800: Hinweis statt Absturz)');
  }
  if (typeof roh !== 'object' || roh === null || Array.isArray(roh)) {
    throw new ExportFehler('BUNDLE_UNGUELTIG', 'Datei ist kein Bundle-Objekt (FA-800: Hinweis statt Absturz)');
  }
  const obj = roh as Record<string, unknown>;
  if (obj.format !== BUNDLE_FORMAT) {
    throw new ExportFehler('BUNDLE_UNGUELTIG', `Unbekanntes Bundle-Format (FA-800: Hinweis statt Absturz)`);
  }
  if (obj.formatVersion !== BUNDLE_FORMAT_VERSION) {
    throw new ExportFehler(
      'BUNDLE_VERSION',
      `Bundle-Format-Version ${String(obj.formatVersion)} wird nicht unterstuetzt (erwartet: ${BUNDLE_FORMAT_VERSION}); bitte App aktualisieren (FA-800)`,
    );
  }
  const tabellen = obj.tabellen;
  if (typeof tabellen !== 'object' || tabellen === null || Array.isArray(tabellen)) {
    throw new ExportFehler('BUNDLE_UNGUELTIG', 'Bundle ohne Tabellen-Abschnitt (FA-800: Hinweis statt Absturz)');
  }
  const schemaVersion = metaWert(db, 'schema_version');
  if (obj.schemaVersion !== schemaVersion) {
    throw new ExportFehler(
      'BUNDLE_VERSION',
      `Bundle stammt aus anderem Schema (Bundle: ${String(obj.schemaVersion)}, Installation: ${String(schemaVersion)}); kein Misch-Import moeglich (FA-800)`,
    );
  }
  return {
    format: BUNDLE_FORMAT,
    formatVersion: BUNDLE_FORMAT_VERSION,
    erstelltAm: typeof obj.erstelltAm === 'string' ? obj.erstelltAm : '',
    schemaVersion: String(obj.schemaVersion),
    tabellen: tabellen as BundleTabellen,
  };
}

/**
 * Importiert ein Bundle in die Profil-DB. Alle Pruefungen laufen vor der
 * Transaktion; die Aufnahme selbst ist atomar (BEGIN/COMMIT/ROLLBACK ueber
 * db.run, da der DbDriver-Port keine Transaktions-API hat).
 */
export function importiereProfil(db: DbDriver, bundleText: string): ImportErgebnis {
  const bundle = leseBundle(db, bundleText);
  const zielTabellen = new Set(alleTabellen(db));
  const namen = Object.keys(bundle.tabellen);
  const unbekannt = namen.filter((n) => !zielTabellen.has(n));
  if (unbekannt.length > 0) {
    throw new ExportFehler(
      'BUNDLE_UNGUELTIG',
      `Bundle enthaelt unbekannte Tabellen: ${unbekannt.join(', ')} (FA-800: Hinweis statt Absturz)`,
    );
  }

  const reihenfolge = einfuegeReihenfolge(db, namen);
  db.run('BEGIN');
  try {
    // Erst leeren: children-first (umgekehrte Einfuege-Reihenfolge), damit
    // FK-Restriktionen beim DELETE nicht anschlagen.
    for (const name of [...reihenfolge].reverse()) {
      db.run(`DELETE FROM ${ident(name)}`);
    }
    const ergebnis: ImportErgebnis = { tabellen: [] };
    for (const name of reihenfolge) {
      const zeilen = bundle.tabellen[name] ?? [];
      const zielSpalten = new Set(tabellenspalten(db, name));
      for (const zeile of zeilen) {
        const spalten = Object.keys(zeile).filter((s) => zielSpalten.has(s));
        if (spalten.length === 0) continue;
        const platzhalter = spalten.map(() => '?').join(', ');
        const werte = spalten.map((s) => zeile[s]);
        db.run(
          `INSERT INTO ${ident(name)} (${spalten.map(ident).join(', ')}) VALUES (${platzhalter})`,
          werte,
        );
      }
      ergebnis.tabellen.push({ name, zeilen: zeilen.length });
    }
    db.run('COMMIT');
    return ergebnis;
  } catch (e) {
    db.run('ROLLBACK');
    throw e;
  }
}
