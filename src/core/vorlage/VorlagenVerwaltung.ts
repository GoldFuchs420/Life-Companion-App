/**
 * VorlagenVerwaltung (FA-208/FA-209, Issue #194): CRUD fuer die
 * activity_template-Tabelle (Titel, Beschreibung, Kategorie, Dauer,
 * kcal/h fuer den orientierenden Verbrauch FA-603).
 *
 * FA-800: strukturierte Validierungsfehler statt stiller Defaults. Eine
 * in Aktivitaeten referenzierte Vorlage wird nicht still geloescht
 * (kenntlicher Fehler VORLAGE_IN_BENUTZUNG); FA-209 instanziiert ueber
 * ActivityDao.createAusVorlage mit anpassbarem Zeitraum.
 */
import type { DbDriver } from '../db/driver';

export interface VorlageZeile {
  id: number;
  titel: string;
  beschreibung: string | null;
  kategorie_id: number;
  dauer_min: number;
  kcal_pro_stunde: number | null;
}

export interface VorlageEntwurf {
  titel: string;
  beschreibung?: string | null;
  kategorie_id: number;
  dauer_min: number;
  kcal_pro_stunde: number | null;
}

export class VorlagenFehler extends Error {
  constructor(
    readonly code:
      | 'TITEL_FEHLT'
      | 'DAUER_UNGUELTIG'
      | 'KATEGORIE_FEHLT'
      | 'KCAL_UNGUELTIG'
      | 'VORLAGE_IN_BENUTZUNG'
      | 'VORLAGE_UNBEKANNT',
    message: string,
  ) {
    super(message);
    this.name = 'VorlagenFehler';
  }
}

const SPALTEN =
  'id, titel, beschreibung, kategorie_id, dauer_min, kcal_pro_stunde';

export class VorlagenVerwaltung {
  constructor(private readonly db: DbDriver) {}

  liste(): VorlageZeile[] {
    return this.db.all<VorlageZeile>(
      `SELECT ${SPALTEN} FROM activity_template ORDER BY titel, id`,
    );
  }

  vorlage(id: number): VorlageZeile | null {
    return (
      this.db
        .all<VorlageZeile>(
          `SELECT ${SPALTEN} FROM activity_template WHERE id = ?`,
          [id],
        )
        .at(0) ?? null
    );
  }

  private validiere(v: VorlageEntwurf): void {
    if (!v.titel || v.titel.trim().length === 0) {
      throw new VorlagenFehler('TITEL_FEHLT', 'Titel fehlt (FA-800)');
    }
    if (!Number.isInteger(v.dauer_min) || v.dauer_min <= 0) {
      throw new VorlagenFehler(
        'DAUER_UNGUELTIG',
        `Dauer muss eine positive Minutenzahl sein (FA-800): ${v.dauer_min}`,
      );
    }
    const kategorie = this.db
      .all<{ id: number }>('SELECT id FROM category WHERE id = ?', [v.kategorie_id])
      .at(0);
    if (!kategorie) {
      throw new VorlagenFehler(
        'KATEGORIE_FEHLT',
        `Unbekannte Kategorie (FA-800): ${v.kategorie_id}`,
      );
    }
    if (
      v.kcal_pro_stunde != null &&
      (!Number.isFinite(v.kcal_pro_stunde) || v.kcal_pro_stunde < 0)
    ) {
      throw new VorlagenFehler(
        'KCAL_UNGUELTIG',
        `kcal/h muss eine nicht-negative Zahl sein (FA-800): ${v.kcal_pro_stunde}`,
      );
    }
  }

  /** FA-208: neue Vorlage anlegen; liefert die neue ID. */
  anlegen(v: VorlageEntwurf): number {
    this.validiere(v);
    const neu =
      this.db.all<{ neu: number }>(
        'SELECT COALESCE(MAX(id), 0) + 1 AS neu FROM activity_template',
      ).at(0)?.neu ?? 1;
    this.db.run(
      'INSERT INTO activity_template (id, titel, beschreibung, kategorie_id, dauer_min, kcal_pro_stunde) '
        + 'VALUES (?, ?, ?, ?, ?, ?)',
      [
        neu,
        v.titel.trim(),
        v.beschreibung ?? null,
        v.kategorie_id,
        v.dauer_min,
        v.kcal_pro_stunde,
      ],
    );
    return neu;
  }

  /** FA-208/FA-801: bestehende Vorlage aendern. */
  aendern(id: number, v: VorlageEntwurf): void {
    const vorhanden = this.vorlage(id);
    if (!vorhanden) {
      throw new VorlagenFehler('VORLAGE_UNBEKANNT', `Unbekannte Vorlage (FA-800): ${id}`);
    }
    this.validiere(v);
    this.db.run(
      'UPDATE activity_template SET titel = ?, beschreibung = ?, kategorie_id = ?, dauer_min = ?, kcal_pro_stunde = ? '
        + 'WHERE id = ?',
      [
        v.titel.trim(),
        v.beschreibung ?? null,
        v.kategorie_id,
        v.dauer_min,
        v.kcal_pro_stunde,
        id,
      ],
    );
  }

  /**
   * FA-208/FA-801: Vorlage loeschen. Referenzieren Aktivitaeten die
   * Vorlage noch, wirft das kenntlich (FA-800) statt stiller Aufloesung
   * der Verknuepfung (und damit des FA-603-kcal-Bezugs).
   */
  loeschen(id: number): void {
    if (!this.vorlage(id)) {
      throw new VorlagenFehler('VORLAGE_UNBEKANNT', `Unbekannte Vorlage (FA-800): ${id}`);
    }
    const nutzung = this.db
      .all<{ n: number }>('SELECT COUNT(*) AS n FROM activity WHERE vorlage_id = ?', [id])
      .at(0)?.n ?? 0;
    if (nutzung > 0) {
      throw new VorlagenFehler(
        'VORLAGE_IN_BENUTZUNG',
        `Vorlage wird von ${nutzung} Aktivitaeten verwendet (FA-800)`,
      );
    }
    this.db.run('DELETE FROM activity_template WHERE id = ?', [id]);
  }

  /** Anzahl der Aktivitaeten, die die Vorlage referenzieren (Anzeige im UI). */
  nutzung(id: number): number {
    return (
      this.db
        .all<{ n: number }>('SELECT COUNT(*) AS n FROM activity WHERE vorlage_id = ?', [id])
        .at(0)?.n ?? 0
    );
  }
}
