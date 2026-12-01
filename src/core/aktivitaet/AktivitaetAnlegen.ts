/**
 * AktivitaetAnlegen (FA-205): legt eine einzelne Aktivitaet aus der
 * Wochenansicht an - Tap auf eine Tageszelle oeffnet die Maske, das Datum
 * ist vorbelegt. MVVM-Kern ohne RN-Import, pruefbar mit Vitest.
 *
 * Grundsaetze:
 * - FA-800: fehlende Grundlagen sind strukturierte Fehler (leerer Titel,
 *   Ende vor Start, fehlende Kategorie), niemals ein Absturz.
 * - Eine einfache Aktivitaet (typ 'normal', prioritaet 'verfuegbar' als
 *   dokumentierter Default); FA-207-UI: optionale Wiederholungs-Regeln
 *   (FA-207a-d, kombinierbar) werden mit angelegt und FA-800-identisch
 *   ueber die gemeinsame RegelPruefung validiert.
 * - Speicherung ueber den bestehenden ActivityDao (keine zweite Schreiblogik).
 */
import type { DbDriver } from '../db/driver';
import { ActivityDao, type AktivitaetInput, type RecurrenceInput } from '../dao/ActivityDao';
import { regelFehler } from './RegelPruefung';

export class AktivitaetAnlegenFehler extends Error {
  constructor(
    readonly code: 'TITEL_FEHLT' | 'ZEITRAUM_UNGUELTIG' | 'KATEGORIE_FEHLT' | 'REGEL_UNGUELTIG',
    message: string,
  ) {
    super(message);
    this.name = 'AktivitaetAnlegenFehler';
  }
}

export interface AktivitaetEntwurf {
  titel: string;
  /** Wanduhr 'YYYY-MM-DDTHH:MM' (Tageszelle liefert das Datum). */
  start: string;
  ende: string;
  kategorie_id: number;
  prioritaet?: 'beschaeftigt' | 'abwesend' | 'verfuegbar';
  beschreibung?: string | null;
  /** FA-207-UI: optionale Regeln (FA-207a-d, kombinierbar); startdatum = Aktivitaets-Start-Tag. */
  wiederholungen?: RecurrenceInput[];
}

const WANDUHR_MUSTER = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export class AktivitaetAnlegen {
  constructor(private readonly db: DbDriver) {}

  /**
   * Prueft den Entwurf und legt die Aktivitaet an; liefert die neue ID.
   * FA-800: Titel leer / Ende <= Start / Kategorie fehlt -> strukturierter
   * Fehler, die Maske (Entwurf) bleibt beim Aufrufer erhalten.
   */
  anlegen(entwurf: AktivitaetEntwurf): string {
    const titel = entwurf.titel.trim();
    if (titel.length === 0) {
      throw new AktivitaetAnlegenFehler('TITEL_FEHLT', 'Der Titel darf nicht leer sein (FA-800)');
    }
    if (!WANDUHR_MUSTER.test(entwurf.start) || !WANDUHR_MUSTER.test(entwurf.ende)) {
      throw new AktivitaetAnlegenFehler(
        'ZEITRAUM_UNGUELTIG',
        "Start/Ende muessen im Format 'YYYY-MM-DDTHH:MM' liegen (FA-800)",
      );
    }
    if (entwurf.ende <= entwurf.start) {
      throw new AktivitaetAnlegenFehler('ZEITRAUM_UNGUELTIG', 'Ende muss nach dem Start liegen (FA-800)');
    }
    if (!Number.isInteger(entwurf.kategorie_id) || entwurf.kategorie_id <= 0) {
      throw new AktivitaetAnlegenFehler('KATEGORIE_FEHLT', 'Bitte eine Kategorie waehlen (FA-800)');
    }
    // FA-207-UI: Regeln VOR dem Schreiben pruefen (FA-800, Dialog bleibt offen).
    for (const regel of entwurf.wiederholungen ?? []) {
      const f = regelFehler(regel);
      if (f) throw new AktivitaetAnlegenFehler('REGEL_UNGUELTIG', f);
    }
    const input: AktivitaetInput = {
      titel,
      typ: 'normal',
      kategorie_id: entwurf.kategorie_id,
      prioritaet: entwurf.prioritaet ?? 'verfuegbar',
      beschreibung: entwurf.beschreibung ?? null,
      start: entwurf.start,
      ende: entwurf.ende,
    };
    return new ActivityDao(this.db).create(input, entwurf.wiederholungen ?? []);
  }
}
