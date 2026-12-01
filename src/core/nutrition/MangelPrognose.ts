/**
 * MangelPrognose (FA-613/FA-614, TC-FEH): "Bedarf - geplante Zufuhr" je
 * Naehrstoff ueber ein einstellbares Prognose-Fenster (Standard 14 Tage,
 * zulässig 1-365). Grundsaetze:
 * - Basis ist der NutritionAggregator (Serien-Instanzen kaufen mit, FA-213) und
 *   reference_dge (nicht hart kodiert); intern µg, Anzeige in der
 *   Reiheneinheit (mg/µg/ml) via normfaktor_nach_µg.
 * - Fenster außerhalb 1-365 → FensterFehler mit Hinweis (FA-800, TC-FEH-02),
 *   nie stiller Fallback.
 * - Tage ohne Essen-Eintrag werden als Luecken-Tage kenntlich gemacht und
 *   nicht als 0 gezählt (FA-341, TC-FEH-06); unvollständig erfasste Tage
 *   werden separat gemeldet.
 * - Schließungs-Vorschläge (FA-614, TC-FEH-04) in fester Reihenfolge:
 *   1. vorrätig (Bestand) → 2. lokal gespeicherte Zutat → 3. externe Suche
 *   (Einwilligung wird bei der Suche abgefragt, FA-507). Rein informativ –
 *   das Übernehmen bleibt eine Nutzeraktion (FA-362, TC-FEH-05, UI-Schicht).
 */
import type { DbDriver } from '../db/driver';
import { ampelStatus, type AmpelStatus, type DgeReferenz } from './DgeComparator';
import { NutritionAggregator, type FehlenderWert } from './NutritionAggregator';
import { StockRepository } from '../stock/StockRepository';
import { ActivityDao } from '../dao/ActivityDao';
import { plusMinuten } from '../kochen/KochenPlanung';

/**
 * TC-FEH-05 (FA-614/FA-362): Fehler bei der Vorschlags-Uebernahme werden mit
 * Code geworfen - die ViewModel-Schicht uebersetzt sie in FA-800-Hinweise,
 * statt die App abstuerzen zu lassen.
 */
export class UebernahmeFehler extends Error {
  constructor(
    readonly code: 'EXTERN_KEINE_DIREKTE_UEBERNAHME' | 'ZUTAT_UNBEKANNT' | 'MENGE_UNGUELTIG',
    message: string,
  ) {
    super(message);
  }
}

/** Standard-Portion fuer einen Tap (g/ml); bewusst knapp, nie still skaliert. */
export const TAP_STANDARD_MENGE = 100;

export const FENSTER_MIN = 1;
export const FENSTER_MAX = 365;
export const FENSTER_STANDARD = 14;

export class FensterFehler extends Error {
  constructor(
    readonly tage: number,
    readonly hinweis: string,
  ) {
    super(`Prognose-Fenster ist ${tage} - ${hinweis}`);
  }
}

/** TC-FEH-02: erlaubt sind 1-365 Fenster-Tage (Standard 14); sonst Hinweis (FA-800). */
export function pruefeFenster(tage: number): number {
  if (tage == null || !Number.isFinite(tage)) {
    throw new FensterFehler(tage, `bitte eine Tageszahl zwischen ${FENSTER_MIN} und ${FENSTER_MAX} angeben`);
  }
  const n = Math.trunc(tage);
  if (n < FENSTER_MIN || n > FENSTER_MAX) {
    throw new FensterFehler(n, `bitte eine Tageszahl zwischen ${FENSTER_MIN} und ${FENSTER_MAX} angeben (Standard ${FENSTER_STANDARD})`);
  }
  return n;
}

export interface PrognoseZeile {
  nutrient_name: string;
  stufe: string;
  einheit: 'mg' | '\u00b5g' | 'ml';
  /** DGE-Empfehlung \u00d7 Fenster-Tage (Anzeigeeinheit). */
  bedarf_fenster: number;
  /** Geplante Zufuhr der Essen-Eintraege im Fenster (Anzeigeeinheit). */
  zufuhr_geplant: number;
  /** max(0, bedarf - zufuhr); Deckung über 100 % ergibt 0. */
  mangel: number;
  /** zufuhr_geplant / bedarf_fenster. */
  deckung: number;
  status: AmpelStatus;
}

export interface PrognoseErgebnis {
  von: string;
  bis: string;
  tage: number;
  zeilen: PrognoseZeile[];
  /** TC-FEH-06: Tage im Fenster ohne keinen Essen-Eintrag (gekennzeichnet, nicht als 0 gezählt). */
  lueckenTage: string[];
  /** FA-341: unvollständig erfasste Tage. */
  unvollstaendigeTage: string[];
  fehlendeNutrientwerte: FehlenderWert[];
}

export type VorschlagsHerkunft = 'vorraetig' | 'lokal' | 'extern';

export interface VorschagsKandidat {
  origin: VorschlagsHerkunft;
  ingredient_id: string | null;
  name: string;
  /** Nur bei 'vorraetig': offener Bestand in g/ml. */
  menge_basis: number | null;
  hinweis: string | null;
}

export interface SchliessungsVorschlag {
  nutrient_name: string;
  mangel: number;
  einheit: 'mg' | '\u00b5g' | 'ml';
  kandidaten: VorschagsKandidat[];
}

function datumPlusTagen(iso: string, tage: number): string {
  const d = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + tage));
  return d.toISOString().slice(0, 10);
}

function alleTage(von: string, bis: string): string[] {
  const tage: string[] = [];
  const n = Math.round((Date.UTC(Number(bis.slice(0, 4)), Number(bis.slice(5, 7)) - 1, Number(bis.slice(8, 10))) -
    Date.UTC(Number(von.slice(0, 4)), Number(von.slice(5, 7)) - 1, Number(von.slice(8, 10)))) / 86400000);
  for (let i = 0; i <= n; i++) tage.push(datumPlusTagen(von, i));
  return tage;
}

function r3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

export class MangelPrognose {
  private readonly db: DbDriver;
  private readonly aggregator: NutritionAggregator;

  constructor(db: DbDriver) {
    this.db = db;
    this.aggregator = new NutritionAggregator(db);
  }

  /** FA-613: Bedarf \u00d7 Fenster - geplante Zufuhr, Serien-Instanzen kaufen mit (FA-213). */
  prognose(von: string, referenz: DgeReferenz, tage: number = FENSTER_STANDARD): PrognoseErgebnis {
    const fenster = pruefeFenster(tage);
    const toleranz = referenz.toleranz ?? 0.1;
    const bis = datumPlusTagen(von, fenster - 1);

    const aggregat = this.aggregator.aggregate(von, bis);
    const zufuhr = new Map(aggregat.proNutrient.map((p) => [p.name, p.wert_total_ug]));

    const rows = this.db.all<{
      name: string;
      stufe: string;
      einheit: 'mg' | '\u00b5g' | 'ml';
      normfaktor: number;
      empfohlen: number;
    }>(
      'SELECT n.name, n.stufe, n.einheit, n.normfaktor_nach_\u00b5g AS normfaktor, dge.empfohlen_tag AS empfohlen ' +
      'FROM nutrient n JOIN reference_dge dge ' +
      '  ON dge.nutrient_id = n.id AND dge.altersgruppe = ? AND dge.geschlecht = ? ' +
      'ORDER BY n.name',
      [referenz.altersgruppe, referenz.geschlecht],
    );

    const zeilen = rows.map((r) => {
      const zufuhr_anzeige = (zufuhr.get(r.name) ?? 0) / r.normfaktor;
      const bedarf_fenster = r.empfohlen * fenster;
      const deckung = bedarf_fenster > 0 ? zufuhr_anzeige / bedarf_fenster : 0;
      return {
        nutrient_name: r.name,
        stufe: r.stufe,
        einheit: r.einheit,
        bedarf_fenster: r3(bedarf_fenster),
        zufuhr_geplant: r3(zufuhr_anzeige),
        mangel: r3(Math.max(0, bedarf_fenster - zufuhr_anzeige)),
        deckung: r3(deckung),
        status: ampelStatus(deckung, toleranz),
      };
    });

    const essenTage = new Set(aggregat.instanzen.map((i) => i.start.slice(0, 10)));
    return {
      von,
      bis,
      tage: fenster,
      zeilen,
      lueckenTage: alleTage(von, bis).filter((t) => !essenTage.has(t)),
      unvollstaendigeTage: aggregat.unvollstaendigeTage,
      fehlendeNutrientwerte: aggregat.fehlendeNutrientwerte,
    };
  }

  /**
   * FA-614/TC-FEH-04: Schließungs-Vorschläge in fester Reihenfolge
   * vorrätig → lokal → extern; nur für Nährstoffe mit offenem Mangel.
   */
  schliessungsVorschlaege(ergebnis: PrognoseErgebnis, grenzeJeHerkunft = 3): SchliessungsVorschlag[] {
    const offene = ergebnis.zeilen.filter((z) => z.mangel > 0);
    if (offene.length === 0) return [];

    const bestandIds = new Set(
      new StockRepository(this.db)
        .bestand()
        .filter((p) => p.rest > 0)
        .map((p) => p.ingredient_id),
    );

    return offene.map((zeile) => {
      const mitWert = this.db.all<{ id: string; name: string }>(
        'SELECT i.id, i.name FROM ingredient i ' +
        'JOIN ingredient_nutrient inr ON inr.ingredient_id = i.id ' +
        'JOIN nutrient n ON n.id = inr.nutrient_id ' +
        'WHERE n.name = ? AND inr.wert_normiert_pro_100 > 0 ORDER BY i.name',
        [zeile.nutrient_name],
      );
      const vorraetig = mitWert.filter((r) => bestandIds.has(r.id));
      const lokal = mitWert.filter((r) => !bestandIds.has(r.id));
      const zuKandidat = (herkunft: VorschlagsHerkunft, r: { id: string; name: string }): VorschagsKandidat => ({
        origin: herkunft,
        ingredient_id: r.id,
        name: r.name,
        menge_basis: herkunft === 'vorraetig' ? this.bestandRest(r.id) : null,
        hinweis: null,
      });
      const kandidaten: VorschagsKandidat[] = [
        ...vorraetig.slice(0, grenzeJeHerkunft).map((r) => zuKandidat('vorraetig', r)),
        ...lokal.slice(0, grenzeJeHerkunft).map((r) => zuKandidat('lokal', r)),
        {
          origin: 'extern',
          ingredient_id: null,
          name: zeile.nutrient_name,
          menge_basis: null,
          hinweis: 'Suche ueber Suchprovider – Einwilligung wird beim Suchen abgefragt (FA-507)',
        },
      ];
      return {
        nutrient_name: zeile.nutrient_name,
        mangel: zeile.mangel,
        einheit: zeile.einheit,
        kandidaten,
      };
    });
  }

  private bestandRest(ingredient_id: string): number {
    const posten = new StockRepository(this.db).bestand(ingredient_id).filter((p) => p.rest > 0);
    return r3(posten.reduce((summe, p) => summe + p.rest, 0));
  }

  /**
   * TC-FEH-05 (FA-362): Tap auf einen Schliessungs-Vorschlag legt einen
   * Essen-Eintrag (typ 'essen_zutat') am gewaehlten Tag an - 30-Minuten-Fenster
   * ab der gewaehlten Startzeit. Der Eintrag erscheint dadurch sofort in der
   * Prognose/Aggregation (NutritionAggregator liest essen_zutat). Rein
   * informativ bleibt der Vorschlag trotzdem: der Tap ist eine Nutzeraktion.
   * - origin 'extern' (keine ingredient_id) kann NICHT direkt uebernommen
   *   werden - erst ueber die Suchprovider-Suche speichern (FA-507/FA-800).
   * - mengeBasis in g/ml (Default 100); muss endlich und > 0 sein.
   * FA-800: Fehler als UebernahmeFehler mit Code, nie stiller Fallback.
   */
  uebernahmeZutat(kandidat: VorschagsKandidat, kategorieId: number, start: string, mengeBasis: number = TAP_STANDARD_MENGE): string {
    if (kandidat.origin === 'extern' || !kandidat.ingredient_id) {
      throw new UebernahmeFehler(
        'EXTERN_KEINE_DIREKTE_UEBERNAHME',
        'Externer Vorschlag kann nicht direkt uebernommen werden - bitte erst ueber die Suche speichern',
      );
    }
    if (!Number.isFinite(mengeBasis) || mengeBasis <= 0) {
      throw new UebernahmeFehler('MENGE_UNGUELTIG', 'Menge muss eine Zahl groesser 0 sein');
    }
    const zutat = this.db
      .all<{ id: string; name: string; basis_einheit: string }>(
        'SELECT id, name, basis_einheit FROM ingredient WHERE id = ?',
        [kandidat.ingredient_id],
      )[0];
    if (!zutat) {
      throw new UebernahmeFehler('ZUTAT_UNBEKANNT', 'Zutat nicht gefunden - bitte Vorschlag neu laden');
    }
    const einheit = zutat.basis_einheit === 'ml' ? 'ml' : 'g';
    return new ActivityDao(this.db).create({
      titel: zutat.name,
      typ: 'essen_zutat',
      kategorie_id: kategorieId,
      start,
      ende: plusMinuten(start, 30),
      ingredient_id: zutat.id,
      zutat_menge: mengeBasis,
      zutat_einheit: einheit,
      beschreibung: 'Mangel-Prognose: uebernommener Vorschlag (' + kandidat.origin + ')',
    });
  }
}
