/**
 * KategorieVerwaltung (FA-001-Rest, Issue #198): CRUD fuer die Kategorien
 * (Name, Farbe FA-901, Icon) - die Seed-Kategorien bleiben editierbar,
 * Loeschen nur wenn keine Aktivitaet die Kategorie referenziert.
 * FA-800: fehlende/unmoegliche Grundlagen sind strukturierte Fehler
 * (leerer Name, doppelter Name, ungueltige Farbe, unbekannte ID,
 * Kategorie in Benutzung), niemals ein Absturz. MVVM-Kern ohne RN-Import.
 */
import type { DbDriver } from '../db/driver';
import { KategorieDao } from '../dao/KategorieDao';

export class KategorieVerwaltungFehler extends Error {
  constructor(
    readonly code:
      | 'NAME_FEHLT'
      | 'NAME_DOPPELT'
      | 'FARBE_UNGUELTIG'
      | 'KATEGORIE_UNBEKANNT'
      | 'KATEGORIE_IN_BENUTZUNG',
    message: string,
  ) {
    super(message);
    this.name = 'KategorieVerwaltungFehler';
  }
}

const FARBE_MUSTER = /^#[0-9a-fA-F]{6}$/;

export interface KategorieEntwurf {
  name: string;
  /** Hex-Farbe #RRGGBB (FA-901-Kategorie-Palette). */
  farbe: string;
  /** Optionaler Icon-Schluessel (leer = kein Icon). */
  icon?: string | null;
}

export class KategorieVerwaltung {
  constructor(private readonly db: DbDriver) {}

  liste() {
    return new KategorieDao(this.db).liste();
  }

  /** FA-800: validiert Name/Farbe und legt die Kategorie mit naechster Sortierung an. */
  neu(entwurf: KategorieEntwurf): number {
    const name = this.pruefeName(entwurf.name);
    const farbe = this.pruefeFarbe(entwurf.farbe);
    const icon = entwurf.icon?.trim() ?? null;
    const naechste =
      this.db.all<{ neu: number }>('SELECT COALESCE(MAX(id), 0) + 1 AS neu FROM category')[0]!.neu;
    const sortierung =
      this.db.all<{ n: number }>('SELECT COALESCE(MAX(sortierung), 0) + 1 AS n FROM category')[0]!.n;
    this.db.run(
      'INSERT INTO category (id, name, farbe, icon, sortierung) VALUES (?, ?, ?, ?, ?)',
      [naechste, name, farbe, icon, sortierung],
    );
    return naechste;
  }

  /** FA-801: Aendern von Name/Farbe/Icon (die ID bleibt stabil). */
  aendern(id: number, entwurf: KategorieEntwurf): void {
    if (!this.existiert(id)) {
      throw new KategorieVerwaltungFehler('KATEGORIE_UNBEKANNT', `Kategorie ${id} existiert nicht (FA-800)`);
    }
    const name = this.pruefeName(entwurf.name, id);
    const farbe = this.pruefeFarbe(entwurf.farbe);
    const icon = entwurf.icon?.trim() ?? null;
    this.db.run('UPDATE category SET name = ?, farbe = ?, icon = ? WHERE id = ?', [
      name,
      farbe,
      icon,
      id,
    ]);
  }

  /** Loeschen nur, wenn keine Aktivitaet die Kategorie referenziert (FA-800-Schutz). */
  loeschen(id: number): void {
    if (!this.existiert(id)) {
      throw new KategorieVerwaltungFehler('KATEGORIE_UNBEKANNT', `Kategorie ${id} existiert nicht (FA-800)`);
    }
    const genutzt = this.db.all<{ n: number }>(
      'SELECT COUNT(*) AS n FROM activity WHERE kategorie_id = ?',
      [id],
    )[0]!.n;
    if (genutzt > 0) {
      throw new KategorieVerwaltungFehler(
        'KATEGORIE_IN_BENUTZUNG',
        'Die Kategorie wird von Aktivitaeten verwendet (FA-800)',
      );
    }
    this.db.run('DELETE FROM category WHERE id = ?', [id]);
  }

  /** FA-800: wie viele Aktivitaeten die Kategorie referenzieren (Anzeige im Dialog). */
  nutzung(id: number): number {
    return this.db.all<{ n: number }>(
      'SELECT COUNT(*) AS n FROM activity WHERE kategorie_id = ?',
      [id],
    )[0]!.n;
  }

  private existiert(id: number): boolean {
    return (
      this.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM category WHERE id = ?', [id])[0]!.n > 0
    );
  }

  private pruefeName(name: string, ohneId?: number): string {
    const getrimmt = name.trim();
    if (getrimmt.length === 0) {
      throw new KategorieVerwaltungFehler('NAME_FEHLT', 'Der Kategoriename darf nicht leer sein (FA-800)');
    }
    const doppelt = ohneId
      ? this.db.all<{ n: number }>(
          'SELECT COUNT(*) AS n FROM category WHERE name = ? COLLATE NOCASE AND id != ?',
          [getrimmt, ohneId],
        )[0]!.n
      : this.db.all<{ n: number }>(
          'SELECT COUNT(*) AS n FROM category WHERE name = ? COLLATE NOCASE',
          [getrimmt],
        )[0]!.n;
    if (doppelt > 0) {
      throw new KategorieVerwaltungFehler('NAME_DOPPELT', 'Diese Kategorie existiert bereits (FA-800)');
    }
    return getrimmt;
  }

  private pruefeFarbe(farbe: string): string {
    const getrimmt = farbe.trim();
    if (!FARBE_MUSTER.test(getrimmt)) {
      throw new KategorieVerwaltungFehler(
        'FARBE_UNGUELTIG',
        "Die Farbe muss als Hex-Wert '#RRGGBB' angegeben werden (FA-800)",
      );
    }
    return getrimmt;
  }
}
