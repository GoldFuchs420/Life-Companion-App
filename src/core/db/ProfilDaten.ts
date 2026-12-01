/**
 * ProfilDaten (FA-101/FA-102, Issue #195): Anzeige- und Eingabe-Maske fuer
 * die Profildaten (Geburtsdatum, Gewicht, Groesse, Geschlecht,
 * Aktivitaetslevel) aus der Profil-DB. FA-800: alle Felder werden
 * strukturiert validiert (keine stillen Defaults); eine fehlende
 * profile-Zeile (neu angelegtes Profil) ist kenntlich (null) und wird beim
 * Speichern per UPSERT angelegt. Die Werte sind Basis der DGE-Referenz
 * (FA-601) und der Energiebilanz (FA-611).
 */
import type { DbDriver } from './driver';
import { PAL_FAKTOREN } from '../nutrition/EnergieBilanz';
import { STANDARD_WAEHRUNG } from '../i18n/I18n';

export interface ProfilDatenZeile {
  id: string;
  name: string;
  geburtsdatum: string;
  geschlecht: string;
  gewicht_kg: number;
  groesse_cm: number | null;
  aktivitaetslevel: string;
  waehrung: string;
}

/** Aenderbare Profildaten (Name faellt unter FA-100/Umbenennen, Wahrung FA-106). */
export interface ProfilAenderung {
  geburtsdatum: string;
  geschlecht: string;
  gewicht_kg: number;
  groesse_cm: number | null;
  aktivitaetslevel: string;
  /** Optional (FA-106): nur mitbringen, wenn die Waehrung mitgeaendert wird. */
  waehrung?: string;
}

export const GESCHLECHTER: readonly string[] = ['maennlich', 'weiblich', 'divers'];

export const GUELTIGE_LEVELS: readonly string[] = Object.keys(PAL_FAKTOREN).sort();

export class ProfilDatenFehler extends Error {
  constructor(
    readonly code:
      | 'GEBURTSDATUM_UNGUELTIG'
      | 'GEWICHT_UNGUELTIG'
      | 'GROESSE_UNGUELTIG'
      | 'GESCHLECHT_UNGUELTIG'
      | 'LEVEL_UNBEKANNT'
      | 'WAEHRUNG_UNGUELTIG',
    message: string,
  ) {
    super(message);
    this.name = 'ProfilDatenFehler';
  }
}

function gueltigesDatum(datum: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return false;
  const d = new Date(`${datum}T12:00:00`);
  if (Number.isNaN(d.getTime())) return false;
  // Kalender-Plausibilitaet: Rueckdatum muss dieselbe Tages-Angabe ergeben
  return d.toISOString().slice(0, 10) === datum;
}

export class ProfilDaten {
  constructor(
    private readonly db: DbDriver,
    private readonly profilId: string,
    private readonly profilName: string,
  ) {}

  /**
   * Profildaten des aktiven Profils; null, wenn noch keine profile-Zeile
   * existiert (neu angelegtes Profil) - FA-800 kenntlich, nicht still.
   */
  lade(): ProfilDatenZeile | null {
    return (
      this.db
        .all<ProfilDatenZeile>(
          'SELECT id, name, geburtsdatum, geschlecht, gewicht_kg, groesse_cm, aktivitaetslevel, waehrung ' +
            'FROM profile WHERE id = ? LIMIT 1',
          [this.profilId],
        )
        .at(0) ?? null
    );
  }

  /**
   * Profildaten speichern (UPSERT: neue Profile bekommen ihre Zeile beim
   * ersten Speichern). FA-800: strukturierte Validierungsfehler statt
   * stiller Defaults; der Name bleibt von FA-100 unberuehrt.
   */
  speichere(a: ProfilAenderung): void {
    if (!gueltigesDatum(a.geburtsdatum)) {
      throw new ProfilDatenFehler(
        'GEBURTSDATUM_UNGUELTIG',
        `Geburtsdatum muss JJJJ-MM-TT sein (FA-800): ${a.geburtsdatum}`,
      );
    }
    if (
      typeof a.gewicht_kg !== 'number' ||
      !Number.isFinite(a.gewicht_kg) ||
      a.gewicht_kg <= 0 ||
      a.gewicht_kg > 1000
    ) {
      throw new ProfilDatenFehler('GEWICHT_UNGUELTIG', `Gewicht muss > 0 kg sein (FA-800)`);
    }
    if (
      a.groesse_cm != null &&
      (typeof a.groesse_cm !== 'number' ||
        !Number.isFinite(a.groesse_cm) ||
        a.groesse_cm <= 0 ||
        a.groesse_cm > 300)
    ) {
      throw new ProfilDatenFehler('GROESSE_UNGUELTIG', `Groesse muss > 0 cm sein (FA-800)`);
    }
    if (!GESCHLECHTER.includes(a.geschlecht)) {
      throw new ProfilDatenFehler(
        'GESCHLECHT_UNGUELTIG',
        `Geschlecht muss maennlich/weiblich/divers sein (FA-800): ${a.geschlecht}`,
      );
    }
    if (!GUELTIGE_LEVELS.includes(a.aktivitaetslevel)) {
      throw new ProfilDatenFehler(
        'LEVEL_UNBEKANNT',
        `Unbekanntes Aktivitaetslevel (FA-800): ${a.aktivitaetslevel}`,
      );
    }
    // FA-106: Waehrung nur pruefen, wenn sie mitgeaendert wird (ISO-4217-Code).
    if (a.waehrung !== undefined && !/^[A-Z]{3}$/.test(a.waehrung)) {
      throw new ProfilDatenFehler(
        'WAEHRUNG_UNGUELTIG',
        `Waehrung muss ein 3-buchstabiger ISO-Code sein (FA-800): ${a.waehrung}`,
      );
    }

    const vorhanden = this.db
      .all<{ id: string }>('SELECT id FROM profile WHERE id = ?', [this.profilId])
      .at(0);
    if (vorhanden) {
      this.db.run(
        'UPDATE profile SET geburtsdatum = ?, geschlecht = ?, gewicht_kg = ?, groesse_cm = ?, aktivitaetslevel = ?, '
          + 'waehrung = COALESCE(?, waehrung) WHERE id = ?',
        [
          a.geburtsdatum,
          a.geschlecht,
          a.gewicht_kg,
          a.groesse_cm,
          a.aktivitaetslevel,
          a.waehrung ?? null,
          this.profilId,
        ],
      );
    } else {
      this.db.run(
        'INSERT INTO profile (id, name, geburtsdatum, geschlecht, gewicht_kg, groesse_cm, aktivitaetslevel, waehrung) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          this.profilId,
          this.profilName,
          a.geburtsdatum,
          a.geschlecht,
          a.gewicht_kg,
          a.groesse_cm,
          a.aktivitaetslevel,
          a.waehrung ?? STANDARD_WAEHRUNG,
        ],
      );
    }
  }

  /**
   * FA-106: Nur die Waehrung des Profils aendern (TC-I18N-03). Ohne
   * profile-Zeile -> false (kenntlich, FA-800: erst Profildaten erfassen).
   */
  setzeWaehrung(waehrung: string): boolean {
    if (!/^[A-Z]{3}$/.test(waehrung)) {
      throw new ProfilDatenFehler(
        'WAEHRUNG_UNGUELTIG',
        `Waehrung muss ein 3-buchstabiger ISO-Code sein (FA-800): ${waehrung}`,
      );
    }
    const vorhanden = this.db
      .all<{ id: string }>('SELECT id FROM profile WHERE id = ?', [this.profilId])
      .at(0);
    if (!vorhanden) return false;
    this.db.run('UPDATE profile SET waehrung = ? WHERE id = ?', [waehrung, this.profilId]);
    return true;
  }
}
