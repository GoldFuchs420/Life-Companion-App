/**
 * NaehrwertDetail (FA-325, Issue #75): Detailansicht pro Rezept/Zutat -
 * alle VERFUEGBAREN Naehrwerte, gruppiert nach Naehrwertkategorien
 * (basis/vitamin/mineral/spurenelement/lipid/aminosaeure/alkohol/sonstiges).
 *
 * Grundsaetze:
 * - Zutat: Werte pro 100 g/ml in der Anzeigeeinheit des Katalogs
 *   (intern ug-normiert: anzeige = wert / normfaktor_nach_ug).
 * - Rezept: Werte pro Portion (Rezept gilt fuer EINE Portion, FA-302) -
 *   Summe ueber alle Zeilen (ug-normiert skaliert mit Menge g/ml / 100).
 * - FA-341/FA-800: unresolvierte Rezept-Zeilen werden kenntlich gemeldet
 *   (unvollstaendig), nie still als 0 verrechnet; unbekannte IDs -> null.
 */
import type { DbDriver } from '../db/driver';
import { RecipeRepository } from '../repo/RecipeRepository';

export interface DetailZeile {
  name: string;
  /** Anzeigewert (Zutat: pro 100 g/ml, Rezept: pro Portion). */
  wert: number;
  einheit: string;
  stufe: 'pflicht' | 'empfohlen' | 'optional';
}

export interface DetailGruppe {
  kategorie: string;
  zeilen: DetailZeile[];
}

export interface ZutatDetail {
  art: 'zutat';
  id: string;
  name: string;
  basis_einheit: string;
  kcal_pro_100: number;
  gruppen: DetailGruppe[];
}

export interface RezeptDetail {
  art: 'rezept';
  id: string;
  titel: string;
  typ: string;
  kalorien_soll_pro_portion: number | null;
  /** FA-341/FA-800: Zutaten mit unresolvierter Menge - kenntlich, nicht still 0. */
  unvollstaendig: string[];
  gruppen: DetailGruppe[];
}

export type NaehrwertDetailErgebnis = ZutatDetail | RezeptDetail;

/** Anzeige-Reihenfolge und deutsche Labels der Naehrwertkategorien. */
export const KATEGORIE_LABEL: Record<string, string> = {
  basis: 'Basis',
  vitamin: 'Vitamine',
  mineral: 'Mineralien',
  spurenelement: 'Spurenelemente',
  lipid: 'Lipide',
  aminosaeure: 'Aminos\u00e4uren',
  alkohol: 'Alkohol',
  sonstiges: 'Sonstiges',
};

const KATEGORIE_ORDER = Object.keys(KATEGORIE_LABEL);

interface RohZeile {
  kategorie: string;
  name: string;
  einheit: string;
  stufe: 'pflicht' | 'empfohlen' | 'optional';
  /** ug-normierter Wert (Zutat: pro 100 g/ml). */
  wert_normiert: number;
  normfaktor: number;
}

function gruppiere(zeilen: RohZeile[]): DetailGruppe[] {
  const nachKategorie = new Map<string, RohZeile[]>();
  for (const z of zeilen) {
    const liste = nachKategorie.get(z.kategorie) ?? [];
    liste.push(z);
    nachKategorie.set(z.kategorie, liste);
  }
  return KATEGORIE_ORDER.filter((k) => nachKategorie.has(k)).map((kategorie) => ({
    kategorie,
    zeilen: (nachKategorie.get(kategorie) ?? [])
      .map((z) => ({
        name: z.name,
        wert: Math.round((z.wert_normiert / z.normfaktor) * 1000) / 1000,
        einheit: z.einheit,
        stufe: z.stufe,
      }))
      .sort((a, b) => b.wert - a.wert || a.name.localeCompare(b.name)),
  }));
}

export class NaehrwertDetail {
  private readonly rezepte: RecipeRepository;

  constructor(private readonly db: DbDriver) {
    this.rezepte = new RecipeRepository(db);
  }

  /** Zutaten-Auswahl fuer die Detailansicht (alphabetisch). */
  zutatListe(): Array<{ id: string; name: string }> {
    return this.db.all<{ id: string; name: string }>(
      'SELECT id, name FROM ingredient ORDER BY name',
    );
  }

  /** Rezept-Auswahl fuer die Detailansicht (alphabetisch). */
  rezeptListe(): Array<{ id: string; titel: string }> {
    return this.db.all<{ id: string; titel: string }>(
      'SELECT id, titel FROM recipe ORDER BY titel',
    );
  }

  /** Alle verfuegbaren Naehrwerte einer Zutat, pro 100 g/ml (null bei unbekannter ID). */
  zutat(id: string): ZutatDetail | null {
    const basis = this.db
      .all<{ name: string; basis_einheit: string }>(
        'SELECT name, basis_einheit FROM ingredient WHERE id = ?',
        [id],
      )
      .at(0);
    if (!basis) return null;

    const kcal = this.db
      .all<{ kcal_pro_100: number }>(
        'SELECT kcal_pro_100 FROM v_ingredient_kcal_100 WHERE ingredient_id = ?',
        [id],
      )
      .at(0)?.kcal_pro_100 ?? 0;

    const zeilen = this.db.all<RohZeile>(
      'SELECT n.kategorie, n.name, n.einheit, n.stufe, ' +
        'inr.wert_normiert_pro_100 AS wert_normiert, n.normfaktor_nach_\u00b5g AS normfaktor ' +
        'FROM ingredient_nutrient inr JOIN nutrient n ON n.id = inr.nutrient_id ' +
        'WHERE inr.ingredient_id = ?',
      [id],
    );

    return {
      art: 'zutat',
      id,
      name: basis.name,
      basis_einheit: basis.basis_einheit,
      kcal_pro_100: Math.round(kcal * 10) / 10,
      gruppen: gruppiere(zeilen),
    };
  }

  /** Naehrwerte eines Rezepts pro Portion (FA-302); null bei unbekannter ID. */
  rezept(id: string): RezeptDetail | null {
    const resolved = this.rezepte.resolveLines(id);
    if (!resolved) return null;

    const unvollstaendig: string[] = [];
    const summen = new Map<string, number>();
    for (const zeile of resolved.zeilen) {
      if (zeile.result.menge_basis == null) {
        unvollstaendig.push(`${zeile.name} (Zeile ${zeile.zeilen_nr}): ${zeile.result.hinweis ?? 'Menge nicht umrechenbar'}`);
        continue;
      }
      // ug-normierte Werte der Zutat, skaliert auf die Zeilenmenge (g/ml -> / 100)
      const roh = this.db.all<RohZeile>(
        'SELECT n.kategorie, n.name, n.einheit, n.stufe, ' +
          'inr.wert_normiert_pro_100 AS wert_normiert, n.normfaktor_nach_\u00b5g AS normfaktor ' +
          'FROM ingredient_nutrient inr JOIN nutrient n ON n.id = inr.nutrient_id ' +
          'WHERE inr.ingredient_id = ?',
        [zeile.ingredient_id],
      );
      for (const z of roh) {
        const anteil = (z.wert_normiert / 100) * zeile.result.menge_basis;
        summen.set(z.name, (summen.get(z.name) ?? 0) + anteil);
      }
    }

    // Nur im Katalog gefuehrte Werte mit Summe > 0 zeigen; Skalar-Infos je Name nachlesen
    const info = this.db.all<RohZeile>(
      'SELECT DISTINCT n.kategorie, n.name, n.einheit, n.stufe, 0 AS wert_normiert, ' +
        'n.normfaktor_nach_\u00b5g AS normfaktor FROM nutrient n',
    );
    const zeilen: RohZeile[] = [];
    for (const i of info) {
      const summe = summen.get(i.name);
      if (summe != null && summe > 0) {
        zeilen.push({ ...i, wert_normiert: summe });
      }
    }

    return {
      art: 'rezept',
      id,
      titel: resolved.titel,
      typ: resolved.typ,
      kalorien_soll_pro_portion: this.db
        .all<{ kalorien_soll_pro_portion: number | null }>(
          'SELECT kalorien_soll_pro_portion FROM recipe WHERE id = ?',
          [id],
        )
        .at(0)?.kalorien_soll_pro_portion ?? null,
      unvollstaendig,
      gruppen: gruppiere(zeilen),
    };
  }
}
