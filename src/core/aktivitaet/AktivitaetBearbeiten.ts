/**
 * AktivitaetBearbeiten (FA-212 V1): bearbeitet eine Serie NUR als Ganzes -
 * die komplette Wiederholungs-Regelmenge wird ersetzt (kein "nur diesen
 * Termin / ab hier", keine Ausnahmen-Liste; das bleibt Ausbaustufe V2).
 * Enthaelt auch das Ganz-Serien-Loeschen inkl. Aufraeumen der weichen
 * calendar_sync-Referenz (kein FK, deshalb manuell).
 *
 * Grundsaetze:
 * - FA-800: fehlende/unmögliche Grundlagen sind strukturierte Fehler
 *   (unbekannte ID, leerer Titel, Ende vor Start, fehlende Kategorie,
 *   ungueltige Regel), niemals ein Absturz.
 * - Transaktionell: entweder die komplette Aenderung oder keine
 *   (keine halb editierte Serie).
 * - MVVM-Kern ohne RN-Import, pruefbar mit Vitest.
 */
import type { DbDriver } from '../db/driver';
import { ActivityDao, type RecurrenceInput } from '../dao/ActivityDao';

export class AktivitaetBearbeitenFehler extends Error {
  constructor(
    readonly code:
      | 'AKTIVITAET_UNBEKANNT'
      | 'TITEL_FEHLT'
      | 'ZEITRAUM_UNGUELTIG'
      | 'KATEGORIE_FEHLT'
      | 'REGEL_UNGUELTIG',
    message: string,
  ) {
    super(message);
    this.name = 'AktivitaetBearbeitenFehler';
  }
}

export interface AktivitaetAenderung {
  titel: string;
  /** Wanduhr 'YYYY-MM-DDTHH:MM' (FA-213, TC-REC-09). */
  start: string;
  ende: string;
  kategorie_id: number;
  prioritaet?: 'beschaeftigt' | 'abwesend' | 'verfuegbar';
  beschreibung?: string | null;
  /** FA-212 V1: komplette Regelmenge (leer = Einzel-Aktivitaet ohne Serie). */
  wiederholungen: RecurrenceInput[];
}

const WANDUHR_MUSTER = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATUM_MUSTER = /^\d{4}-\d{2}-\d{2}$/;
const JAHRSTAG_MUSTER = /^\d{2}-\d{2}$/;
const WOCHENTAGE_ERLAUBT = new Set(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
const EINHEITEN_ERLAUBT = new Set(['stunden', 'tage', 'wochen', 'monate', 'jahre']);

export interface AktivitaetDetails {
  titel: string;
  prioritaet: 'beschaeftigt' | 'abwesend' | 'verfuegbar';
  beschreibung: string | null;
  start: string;
  ende: string;
  kategorie_id: number;
  /** FA-212 V1: komplette Regelmenge fuer die Vorbefuellung des Dialogs. */
  wiederholungen: RecurrenceInput[];
}

export class AktivitaetBearbeiten {
  constructor(private readonly db: DbDriver) {}

  /** Liest die Serie als Ganzes fuer den Bearbeiten-Dialog (null = unbekannt). */
  details(id: string): AktivitaetDetails | null {
    const dao = new ActivityDao(this.db);
    const zeile = dao.get(id);
    if (!zeile) return null;
    return {
      titel: zeile.titel,
      prioritaet: zeile.prioritaet,
      beschreibung: zeile.beschreibung,
      start: zeile.start,
      ende: zeile.ende,
      kategorie_id: zeile.kategorie_id,
      wiederholungen: dao.recurrencesOf(id),
    };
  }

  /**
   * Bearbeitet die Serie als Ganzes: Basisfelder + komplette Regelmenge
   * werden ersetzt. FA-800: Validierung VOR dem Schreiben; danach
   * transaktionell (BEGIN/COMMIT, ROLLBACK bei Fehler).
   */
  bearbeiten(id: string, aenderung: AktivitaetAenderung): void {
    const dao = new ActivityDao(this.db);
    if (!dao.get(id)) {
      throw new AktivitaetBearbeitenFehler('AKTIVITAET_UNBEKANNT', `Aktivitaet ${id} existiert nicht (FA-800)`);
    }
    const titel = aenderung.titel.trim();
    if (titel.length === 0) {
      throw new AktivitaetBearbeitenFehler('TITEL_FEHLT', 'Der Titel darf nicht leer sein (FA-800)');
    }
    if (!WANDUHR_MUSTER.test(aenderung.start) || !WANDUHR_MUSTER.test(aenderung.ende)) {
      throw new AktivitaetBearbeitenFehler(
        'ZEITRAUM_UNGUELTIG',
        "Start/Ende muessen im Format 'YYYY-MM-DDTHH:MM' liegen (FA-800)",
      );
    }
    if (aenderung.ende <= aenderung.start) {
      throw new AktivitaetBearbeitenFehler('ZEITRAUM_UNGUELTIG', 'Ende muss nach dem Start liegen (FA-800)');
    }
    if (!Number.isInteger(aenderung.kategorie_id) || aenderung.kategorie_id <= 0) {
      throw new AktivitaetBearbeitenFehler('KATEGORIE_FEHLT', 'Bitte eine Kategorie waehlen (FA-800)');
    }
    for (const regel of aenderung.wiederholungen) this.pruefeRegel(regel);

    this.db.run('BEGIN');
    try {
      this.db.run(
        'UPDATE activity SET titel = ?, beschreibung = ?, kategorie_id = ?, prioritaet = ?, start = ?, ende = ? ' +
        'WHERE id = ?',
        [
          titel,
          aenderung.beschreibung ?? null,
          aenderung.kategorie_id,
          aenderung.prioritaet ?? 'verfuegbar',
          aenderung.start,
          aenderung.ende,
          id,
        ],
      );
      this.db.run('DELETE FROM recurrence WHERE aktivitaet_id = ?', [id]);
      for (const regel of aenderung.wiederholungen) dao.addRecurrence(id, regel);
      this.db.run('COMMIT');
    } catch (e) {
      try {
        this.db.run('ROLLBACK');
      } catch {
        // FA-800: Rollback-Fehler verdeckt den eigentlichen Fehler nicht.
      }
      throw e;
    }
  }

  /**
   * FA-212: Serie als Ganzes loeschen. recurrence läuft per FK-Cascade mit;
   * calendar_sync hat bewusst KEINEN FK - die Mapping-Zeilen werden hier
   * explizit entfernt (veraltete Geraete-Events raeumt der Sync-Lauf ab).
   */
  loeschen(id: string): void {
    if (!new ActivityDao(this.db).get(id)) {
      throw new AktivitaetBearbeitenFehler('AKTIVITAET_UNBEKANNT', `Aktivitaet ${id} existiert nicht (FA-800)`);
    }
    this.db.run('BEGIN');
    try {
      this.db.run('DELETE FROM calendar_sync WHERE aktivitaet_id = ?', [id]);
      this.db.run('DELETE FROM activity WHERE id = ?', [id]);
      this.db.run('COMMIT');
    } catch (e) {
      try {
        this.db.run('ROLLBACK');
      } catch {
        // FA-800: Rollback-Fehler verdeckt den eigentlichen Fehler nicht.
      }
      throw e;
    }
  }

  /** FA-800: ungueltige Regeln sind ein strukturierter Fehler (VOR dem Schreiben). */
  private pruefeRegel(regel: RecurrenceInput): void {
    if (!DATUM_MUSTER.test(regel.startdatum)) {
      throw new AktivitaetBearbeitenFehler('REGEL_UNGUELTIG', "startdatum muss 'YYYY-MM-DD' sein (FA-800)");
    }
    if (regel.enddatum != null) {
      if (!DATUM_MUSTER.test(regel.enddatum) || regel.enddatum < regel.startdatum) {
        throw new AktivitaetBearbeitenFehler(
          'REGEL_UNGUELTIG',
          'enddatum muss ein Datum >= startdatum sein (FA-800)',
        );
      }
    }
    switch (regel.typ) {
      case 'intervall':
        if (!Number.isInteger(regel.intervall) || (regel.intervall ?? 0) < 1) {
          throw new AktivitaetBearbeitenFehler('REGEL_UNGUELTIG', 'Intervall muss eine ganze Zahl >= 1 sein (FA-800)');
        }
        if (!regel.einheit || !EINHEITEN_ERLAUBT.has(regel.einheit)) {
          throw new AktivitaetBearbeitenFehler(
            'REGEL_UNGUELTIG',
            'einheit muss stunden/tage/wochen/monate/jahre sein (FA-800)',
          );
        }
        break;
      case 'wochentage': {
        const teile = (regel.wochentage ?? '').split(',').filter((t) => t.length > 0);
        if (teile.length === 0 || teile.some((t) => !WOCHENTAGE_ERLAUBT.has(t))) {
          throw new AktivitaetBearbeitenFehler(
            'REGEL_UNGUELTIG',
            'wochentage muss eine kommagetrennte Liste Mo,Di,Mi,Do,Fr,Sa,So sein (FA-800)',
          );
        }
        break;
      }
      case 'monatstag':
        if (!Number.isInteger(regel.tag_im_monat) || (regel.tag_im_monat ?? 0) < 1 || (regel.tag_im_monat ?? 0) > 31) {
          throw new AktivitaetBearbeitenFehler('REGEL_UNGUELTIG', 'tag_im_monat muss 1..31 sein (FA-800)');
        }
        break;
      case 'jahrstag': {
        if (!JAHRSTAG_MUSTER.test(regel.tag_im_jahr ?? '')) {
          throw new AktivitaetBearbeitenFehler('REGEL_UNGUELTIG', "tag_im_jahr muss 'MM-DD' sein (FA-800)");
        }
        const monat = Number((regel.tag_im_jahr ?? '').slice(0, 2));
        const tag = Number((regel.tag_im_jahr ?? '').slice(3, 5));
        const probe = new Date(Date.UTC(2000, monat - 1, tag));
        if (
          !Number.isInteger(monat) || !Number.isInteger(tag) ||
          probe.getUTCMonth() !== monat - 1 || probe.getUTCDate() !== tag
        ) {
          throw new AktivitaetBearbeitenFehler('REGEL_UNGUELTIG', 'tag_im_jahr ist kein reales Datum (FA-800)');
        }
        break;
      }
      default:
        throw new AktivitaetBearbeitenFehler('REGEL_UNGUELTIG', 'Unbekannter Regel-Typ (FA-800)');
    }
  }
}
