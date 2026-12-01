/**
 * RezeptAnlegenViewModel (FA-301/302/305, FA-800): duenne ViewModel-Schicht
 * ueber dem RezeptAnlegen-Kern. Reines TypeScript (mit Vitest pruefbar, MVVM):
 * - Entwurf (Zwischenstand) halten: Titel, Typ, Schritte, Zutatenzeilen,
 * - FA-305-Loop: Zeile fuer Zeile pruefen; Pausieren/Abbrechen behaelt den
 *   Entwurf, Speichern bleibt jederzeit moeglich (FA-340),
 * - FA-800-Mapping: RezeptAnlegenFehler-Codes -> I18n-Hinweistexte.
 */
import { I18n } from '../../core/i18n/I18n';
import {
  pruefeZeilen,
  speichern,
  RezeptAnlegenFehler,
  type PruefErgebnis,
  type RezeptSpeichernInput,
  type ZeilenEingabe,
  type ZeilenPruefung,
} from '../../core/rezept/RezeptAnlegen';
import type { RecipeTyp } from '../../core/dao/RecipeDao';
import type { DbDriver } from '../../core/db/driver';

export interface RezeptSpeichernErgebnis {
  rezept_id: string | null;
  /** FA-305: Luecken beim Speichern kenntlich machen (FA-341), nicht still. */
  luecken: ZeilenPruefung[];
  hinweis: string | null;
}

export class RezeptAnlegenViewModel {
  constructor(
    private readonly db: DbDriver,
    private readonly i18n: I18n = new I18n(),
  ) {}

  /** FA-305: Loop-Pruefung ueber alle Zeilen des Entwurfs. */
  pruefe(zeilen: ZeilenEingabe[]): { ergebnis: PruefErgebnis | null; hinweis: string | null } {
    try {
      return { ergebnis: pruefeZeilen(this.db, zeilen), hinweis: null };
    } catch (e) {
      return { ergebnis: null, hinweis: this.hinweisZuFehler(e) };
    }
  }

  /**
   * FA-301/302/305: Entwurf speichern - auch mit offenen Pflichtkern-Luecken
   * (FA-340); die Luecken werden kenntlich zurueckgegeben (FA-341).
   */
  speichern(input: RezeptSpeichernInput): RezeptSpeichernErgebnis {
    try {
      const res = speichern(this.db, input);
      return { rezept_id: res.rezept_id, luecken: res.pflichtkernLuecken, hinweis: null };
    } catch (e) {
      return { rezept_id: null, luecken: [], hinweis: this.hinweisZuFehler(e) };
    }
  }

  private hinweisZuFehler(e: unknown): string {
    if (e instanceof RezeptAnlegenFehler) {
      switch (e.code) {
        case 'TITEL_LEER':
          return this.i18n.t('fehler_rezept_titel');
        case 'MENGE_UNGUELTIG':
          return this.i18n.t('fehler_rezept_menge');
        case 'ZUTAT_UNBEKANNT':
          return this.i18n.t('fehler_rezept_zutat');
        case 'SCHRITT_LEER':
          return this.i18n.t('fehler_rezept_schritt');
      }
    }
    return this.i18n.t('fehler_rezept_allgemein');
  }
}

/** Zuloesstige Rezept-Typen (FA-301) - fuer die Screen-Chips. */
export const REZEPT_TYPEN: RecipeTyp[] = ['hauptgericht', 'beilage', 'getraenk', 'snack', 'sonstiges'];
