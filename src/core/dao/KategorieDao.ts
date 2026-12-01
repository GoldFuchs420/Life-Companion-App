/**
 * KategorieDao - Lesezugriff auf die Kategorien-Tabelle (FA-207/214):
 * die Kategorie-Liste speist die Filter-Chips der Wochenansicht; Ausgrauen
 * statt Entfernen passiert im ActivityRepository (FA-214), hier nur sortiertes
 * Lesen. Reine Anzeige-Logik: Kategorien sind Fachdaten, keine Einstellung.
 */
import type { DbDriver } from '../db/driver';

export interface KategorieZeile {
  id: number;
  name: string;
  /** Hex-Farbe fuer die Chip-Dot-Anzeige (seed: 001_categories.sql). */
  farbe: string;
  /** Optionaler Icon-Schluessel (FA-901, Verwaltung FA-001-Rest). */
  icon: string | null;
  sortierung: number;
}

export class KategorieDao {
  constructor(private readonly db: DbDriver) {}

  /** Alle Kategorien in Anzeige-Reihenfolge (sortierung, dann ID als Tiebreaker). */
  liste(): KategorieZeile[] {
    return this.db.all<KategorieZeile>(
      'SELECT id, name, farbe, icon, sortierung FROM category ORDER BY sortierung, id',
    );
  }
}
