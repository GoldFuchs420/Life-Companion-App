/**
 * ZutatenVerwaltung (FA-001-Rest, Issue #198): Liste mit Suche + direkte
 * Pflege der Zutaten (Name, Basis-Einheit, Barcode FA-410, Stueckgewicht,
 * Dichte) sowie Naehrwert-Zeilen (FA-327/Stufenmodell) - Zutaten entstehen
 * bisher nur ueber Suche-Commit/Rezept-Anlegen, hier ist die manuelle
 * Verwaltung. Duplikat-Schutz: gleicher Name (case-insensitive) oder
 * bereits vorhandener Barcode sind strukturierte FA-800-Fehler.
 * Loeschen ist bewusst NICHT Teil dieser Verwaltung: recipe_ingredient
 * referenziert Zutaten ohne Cascade (FK-Schutz), das Auskoppeln bleibt
 * eine eigene spaetere Entscheidung. MVVM-Kern ohne RN-Import.
 */
import type { DbDriver } from '../db/driver';
import { IngredientDao } from '../dao/IngredientDao';

export class ZutatenVerwaltungFehler extends Error {
  constructor(
    readonly code:
      | 'NAME_FEHLT'
      | 'NAME_DOPPELT'
      | 'BARCODE_DOPPELT'
      | 'BASIS_EINHEIT_UNGUELTIG'
      | 'ZUTAT_UNBEKANNT'
      | 'NAEHRWERT_UNBEKANNT'
      | 'WERT_UNGUELTIG',
    message: string,
  ) {
    super(message);
    this.name = 'ZutatenVerwaltungFehler';
  }
}

export interface ZutatEntwurf {
  name: string;
  basis_einheit: 'g' | 'ml';
  barcode?: string | null;
  stueckgewicht_g?: number | null;
  dichte_g_pro_ml?: number | null;
}

export interface ZutatZeile {
  id: string;
  name: string;
  basis_einheit: 'g' | 'ml';
  barcode: string | null;
  stueckgewicht_g: number | null;
  dichte_g_pro_ml: number | null;
}

export class ZutatenVerwaltung {
  constructor(private readonly db: DbDriver) {}

  /** Liste mit optionaler Namens-Suche (LIKE, case-insensitive). */
  liste(suchtext = ''): ZutatZeile[] {
    const muster = `%${suchtext.trim()}%`;
    return this.db.all<ZutatZeile>(
      'SELECT id, name, basis_einheit, barcode, stueckgewicht_g, dichte_g_pro_ml FROM ingredient ' +
      'WHERE name LIKE ? COLLATE NOCASE ORDER BY name',
      [muster],
    );
  }

  zutat(id: string): ZutatZeile | null {
    return (
      this.db
        .all<ZutatZeile>(
          'SELECT id, name, basis_einheit, barcode, stueckgewicht_g, dichte_g_pro_ml FROM ingredient WHERE id = ?',
          [id],
        )
        .at(0) ?? null
    );
  }

  /** Legt die Zutat an (Duplikat-Schutz gegen Suche-Commits, FA-800). */
  neu(entwurf: ZutatEntwurf): string {
    const name = this.pruefeName(entwurf.name);
    this.pruefeBasisEinheit(entwurf.basis_einheit);
    this.pruefeBarcode(entwurf.barcode);
    return new IngredientDao(this.db).create({
      name,
      basis_einheit: entwurf.basis_einheit,
      barcode: entwurf.barcode?.trim() || null,
      stueckgewicht_g: entwurf.stueckgewicht_g ?? null,
      dichte_g_pro_ml: entwurf.dichte_g_pro_ml ?? null,
    });
  }

  /** FA-801: Pflege der Basisfelder (die ID bleibt stabil). */
  aendern(id: string, entwurf: ZutatEntwurf): void {
    if (!this.zutat(id)) {
      throw new ZutatenVerwaltungFehler('ZUTAT_UNBEKANNT', `Zutat ${id} existiert nicht (FA-800)`);
    }
    const name = this.pruefeName(entwurf.name, id);
    this.pruefeBasisEinheit(entwurf.basis_einheit);
    this.pruefeBarcode(entwurf.barcode, id);
    this.db.run(
      'UPDATE ingredient SET name = ?, basis_einheit = ?, barcode = ?, stueckgewicht_g = ?, dichte_g_pro_ml = ? WHERE id = ?',
      [
        name,
        entwurf.basis_einheit,
        entwurf.barcode?.trim() || null,
        entwurf.stueckgewicht_g ?? null,
        entwurf.dichte_g_pro_ml ?? null,
        id,
      ],
    );
  }

  /**
   * FA-327: Naehrwert-Zeile setzen - der Wert wird in der ANZEIGE-Einheit des
   * Naehrstoffs uebergeben und intern ug-normiert gespeichert
   * (Wert x normfaktor_nach_ug). Quelle 'manuell' (Suche-Commits verwenden
   * die providerId, FA-503 bleibt unberuehrt).
   */
  naehrwertSetzen(id: string, nutrientName: string, anzeigeWert: number): void {
    if (!this.zutat(id)) {
      throw new ZutatenVerwaltungFehler('ZUTAT_UNBEKANNT', `Zutat ${id} existiert nicht (FA-800)`);
    }
    const nutrient = this.db
      .all<{ id: number; normfaktor: number }>(
        'SELECT id, normfaktor_nach_\u00b5g AS normfaktor FROM nutrient WHERE name = ?',
        [nutrientName.trim()],
      )
      .at(0);
    if (!nutrient) {
      throw new ZutatenVerwaltungFehler(
        'NAEHRWERT_UNBEKANNT',
        `Unbekannter Naehrwert '${nutrientName.trim()}' (FA-800)`,
      );
    }
    if (!Number.isFinite(anzeigeWert) || anzeigeWert < 0) {
      throw new ZutatenVerwaltungFehler('WERT_UNGUELTIG', 'Der Naehrwert muss eine Zahl >= 0 sein (FA-800)');
    }
    const wertNormiert = anzeigeWert * nutrient.normfaktor;
    this.db.run(
      'INSERT INTO ingredient_nutrient (ingredient_id, nutrient_id, wert_normiert_pro_100, quelle) ' +
      'VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(ingredient_id, nutrient_id) DO UPDATE SET ' +
      'wert_normiert_pro_100 = excluded.wert_normiert_pro_100, quelle = excluded.quelle',
      [id, nutrient.id, wertNormiert, 'manuell'],
    );
  }

  /** Entfernt die Naehrwert-Zeile (fehlt wieder = FA-341 'fehlt', keine bewusste 0). */
  naehrwertEntfernen(id: string, nutrientName: string): void {
    if (!this.zutat(id)) {
      throw new ZutatenVerwaltungFehler('ZUTAT_UNBEKANNT', `Zutat ${id} existiert nicht (FA-800)`);
    }
    this.db.run(
      'DELETE FROM ingredient_nutrient WHERE ingredient_id = ? AND nutrient_id = (SELECT id FROM nutrient WHERE name = ?)',
      [id, nutrientName.trim()],
    );
  }

  /** FA-327: erfasste Naehrwerte als Anzeige-Zeilen (Wert / normfaktor, FA-322). */
  naehrwerte(id: string) {
    return new IngredientDao(this.db).nutrientsOf(id);
  }

  private existiertName(name: string, ohneId?: string): boolean {
    const zeilen = this.db.all<{ id: string }>(
      'SELECT id FROM ingredient WHERE name = ? COLLATE NOCASE',
      [name],
    );
    return zeilen.some((z) => z.id !== ohneId);
  }

  private pruefeName(name: string, ohneId?: string): string {
    const getrimmt = name.trim();
    if (getrimmt.length === 0) {
      throw new ZutatenVerwaltungFehler('NAME_FEHLT', 'Der Zutatenname darf nicht leer sein (FA-800)');
    }
    if (this.existiertName(getrimmt, ohneId)) {
      throw new ZutatenVerwaltungFehler(
        'NAME_DOPPELT',
        'Eine Zutat mit diesem Namen existiert bereits (Duplikat-Schutz, FA-800)',
      );
    }
    return getrimmt;
  }

  private pruefeBasisEinheit(einheit: 'g' | 'ml'): void {
    if (einheit !== 'g' && einheit !== 'ml') {
      throw new ZutatenVerwaltungFehler(
        'BASIS_EINHEIT_UNGUELTIG',
        "Die Basis-Einheit muss 'g' oder 'ml' sein (FA-800)",
      );
    }
  }

  private pruefeBarcode(barcode: string | null | undefined, ohneId?: string): void {
    const getrimmt = barcode?.trim() ?? '';
    if (getrimmt.length === 0) return;
    const zeilen = this.db.all<{ id: string }>('SELECT id FROM ingredient WHERE barcode = ?', [getrimmt]);
    if (zeilen.some((z) => z.id !== ohneId)) {
      throw new ZutatenVerwaltungFehler(
        'BARCODE_DOPPELT',
        'Dieser Barcode ist bereits einer anderen Zutat zugeordnet (FA-410, FA-800)',
      );
    }
  }
}
