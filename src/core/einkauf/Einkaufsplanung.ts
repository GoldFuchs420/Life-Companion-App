/**
 * Einkaufsplanung aus Fehlbestaenden (FA-406, TC-FIF-05/06): der Bedarf der
 * geplanten Rezepte/Lebensmittel im Planungszeitraum (Zutatenmengen x
 * Portionen, inkl. Serien-Instanzen FA-213, umgerechnet auf Rohmengen g/ml
 * FA-333) wird gegen den Bestand (FIFO-Posten FA-401) gestellt; die
 * Fehlbestandsliste ist der Einkaufszettel und wird per Tap in einen Einkauf
 * uebernommen (FA-400/407).
 *
 * Grundsaetze:
 * - FA-334/FA-305: Rezeptzeilen, die nicht auf g/ml aufgeloest sind, werden
 *   kenntlich gemeldet (offeneZeilen) - nie still als 0 verrechnet.
 * - FA-341: Essen-Eintraege ohne Zutat/Menge erscheinen als unvollstaendig.
 * - FA-800: ungueltiger Zeitraum -> strukturierter Fehler statt Absturz;
 *   fehlende Einkauf-Details (Markt/Kategorie/Preis) blockieren nie.
 * - FA-214: alle Instanzen zaehlen vollstaendig (kein Kategorie-Filter hier).
 */
import type { DbDriver } from '../db/driver';
import { RecipeRepository } from '../repo/RecipeRepository';
import { StockRepository } from '../stock/StockRepository';
import {
  expandiereAlle,
  type AktivitaetZeitrahmen,
  type RecurrenceRule,
  type Wochentag,
} from '../recurrence/RecurrenceResolver';
import { anzahlTage } from '../nutrition/NutritionAggregator';

export class EinkaufsplanFehler extends Error {
  constructor(
    readonly code: 'RANGE_UNGUELTIG',
    message: string,
  ) {
    super(message);
    this.name = 'EinkaufsplanFehler';
  }
}

export interface FehlbestandsPosition {
  ingredient_id: string;
  name: string;
  /** Bedarf gesamt im Zeitraum (g/ml, FA-333). */
  bedarf_basis: number;
  bestand_basis: number;
  fehlt_basis: number;
  einheit: 'g' | 'ml';
}

/** FA-409: eine Zeile des Preis-/Mengenverlaufs einer Zutat (Menge in g/ml). */
export interface EinkaufVerlaufZeile {
  datum: string;
  menge: number;
  einheit: 'g' | 'ml';
  preis: number | null;
  markt: string | null;
}

export interface EinkaufsplanErgebnis {
  von: string;
  bis: string;
  /** Einkaufszettel: fehlt > 0, sortiert nach Zutatenname. */
  positionen: FehlbestandsPosition[];
  /** FA-334/FA-305: nicht aufloesbare Rezeptzeilen (kenntlich, FA-800). */
  offeneZeilen: Array<{ aktivitaet_id: string; titel: string; zeilen: number }>;
  /** FA-341: Essen-Eintraege ohne Zutat/Menge/Rezept. */
  unvollstaendig: Array<{ aktivitaet_id: string; titel: string }>;
}

interface AktivitaetEssen {
  id: string;
  titel: string;
  typ: 'essen_rezept' | 'essen_zutat';
  start: string;
  rezept_id: string | null;
  portionen: number;
  ingredient_id: string | null;
  zutat_menge: number | null;
}

export class Einkaufsplanung {
  private readonly stock: StockRepository;
  private readonly recipes: RecipeRepository;

  constructor(private readonly db: DbDriver) {
    this.stock = new StockRepository(db);
    this.recipes = new RecipeRepository(db);
  }

  /** FA-406: Fehlbestandsliste (Einkaufszettel) fuer den Planungszeitraum. */
  fehlbestand(von: string, bis: string): EinkaufsplanErgebnis {
    const tage = anzahlTage(von, bis);
    if (tage <= 0) {
      throw new EinkaufsplanFehler(
        'RANGE_UNGUELTIG',
        `Ungueltiger Zeitraum (FA-800): ${von} bis ${bis}`,
      );
    }

    const bedarf = new Map<string, { name: string; menge: number; einheit: 'g' | 'ml' }>();
    const offeneZeilen = new Map<string, { aktivitaet_id: string; titel: string; zeilen: number }>();
    const unvollstaendig = new Map<string, { aktivitaet_id: string; titel: string }>();

    for (const akt of this.aktivitaeten()) {
      for (const start of this.instanzStarts(akt, von, bis)) {
        void start;
        if (akt.typ === 'essen_zutat') {
          if (!akt.ingredient_id || !akt.zutat_menge || akt.zutat_menge <= 0) {
            unvollstaendig.set(akt.id, { aktivitaet_id: akt.id, titel: akt.titel });
            continue;
          }
          const einheit = this.basisEinheit(akt.ingredient_id);
          this.hinzubuchen(bedarf, akt.ingredient_id, akt.zutat_menge, einheit);
          continue;
        }
        // essen_rezept: FA-302 - Rezept gilt fuer EINE Portion, Skalierung ueber portionen.
        if (!akt.rezept_id) {
          unvollstaendig.set(akt.id, { aktivitaet_id: akt.id, titel: akt.titel });
          continue;
        }
        const resolved = this.recipes.resolveLines(akt.rezept_id);
        if (!resolved) {
          unvollstaendig.set(akt.id, { aktivitaet_id: akt.id, titel: akt.titel });
          continue;
        }
        const portionen = akt.portionen > 0 ? akt.portionen : 1;
        let offen = 0;
        for (const zeile of resolved.zeilen) {
          if (zeile.result.menge_basis == null) {
            offen += 1;
            continue;
          }
          const einheit: 'g' | 'ml' =
            zeile.result.einheit_basis === 'ml' ? 'ml' : 'g';
          this.hinzubuchen(bedarf, zeile.ingredient_id, zeile.result.menge_basis * portionen, einheit);
        }
        if (offen > 0) {
          const vorh = offeneZeilen.get(akt.id);
          offeneZeilen.set(akt.id, {
            aktivitaet_id: akt.id,
            titel: resolved.titel,
            zeilen: (vorh?.zeilen ?? 0) + offen,
          });
        }
      }
    }

    // Bestand (FIFO-Rest, FA-401) gegenstellen
    const bestand = new Map<string, { menge: number; einheit: 'g' | 'ml' }>();
    for (const posten of this.stock.bestand()) {
      const vorh = bestand.get(posten.ingredient_id) ?? { menge: 0, einheit: posten.einheit };
      vorh.menge += posten.rest;
      bestand.set(posten.ingredient_id, vorh);
    }

    const positionen: FehlbestandsPosition[] = [];
    for (const [ingredient_id, b] of bedarf) {
      const vorh = bestand.get(ingredient_id);
      const bestand_basis = vorh != null ? Math.max(0, vorh.menge) : 0;
      const fehlt = b.menge - bestand_basis;
      if (fehlt > 1e-9) {
        positionen.push({
          ingredient_id,
          name: b.name,
          bedarf_basis: Math.round(b.menge * 100) / 100,
          bestand_basis: Math.round(bestand_basis * 100) / 100,
          fehlt_basis: Math.round(fehlt * 100) / 100,
          einheit: b.einheit,
        });
      }
    }
    positionen.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    return {
      von,
      bis,
      positionen,
      offeneZeilen: [...offeneZeilen.values()].sort((a, b) => (a.titel < b.titel ? -1 : 1)),
      unvollstaendig: [...unvollstaendig.values()],
    };
  }

  /**
   * FA-400/407: Fehlbestands-Positionen als Einkauf uebernehmen. Markt ist
   * optional (freier Name, FA-800: fehlende Angaben blockieren nie) und wird
   * aus der Historie vorgeschlagen (FA-408, marktvorschlaege()).
   */
  uebernehmen(
    positionen: FehlbestandsPosition[],
    opts: { datum: string; marktName?: string | null; notiz?: string | null },
  ): string | null {
    if (positionen.length === 0) return null;
    const markt_id = opts.marktName ? this.storeId(opts.marktName) : null;
    const { purchase_id } = this.stock.createPurchase(
      { datum: opts.datum, markt_id, notiz: opts.notiz ?? null },
      positionen.map((p) => ({
        ingredient_id: p.ingredient_id,
        menge: p.fehlt_basis,
        einheit: p.einheit,
      })),
    );
    return purchase_id;
  }

  /**
   * FA-409: Preis-/Mengenverlauf je Zutat (aeltester Einkauf zuerst, FA-800-
   * sicher: ohne Historie eine leere Liste).
   */
  verlauf(ingredientId: string): EinkaufVerlaufZeile[] {
    return this.db
      .all<{
        datum: string;
        menge: number;
        einheit: string;
        preis: number | null;
        markt: string | null;
      }>(
        'SELECT p.datum, pi.menge, pi.einheit, pi.preis, s.name AS markt ' +
        'FROM purchase_item pi JOIN purchase p ON p.id = pi.purchase_id ' +
        'LEFT JOIN store s ON s.id = p.markt_id ' +
        'WHERE pi.ingredient_id = ? ORDER BY p.datum ASC, pi.id ASC',
        [ingredientId],
      )
      .map((r) => ({
        datum: r.datum,
        menge: r.menge,
        einheit: r.einheit === 'ml' ? 'ml' : 'g',
        preis: r.preis,
        markt: r.markt,
      }));
  }

  /**
   * FA-408: Markt des letzten Einkaufs DIESER Zutat (fuer die Vorbefuellung
   * beim Einkauf; null ohne Historie oder wenn ohne Markt gekauft wurde).
   */
  marktVorschlagFuer(ingredientId: string): string | null {
    return (
      this.db
        .all<{ markt: string | null }>(
          'SELECT s.name AS markt FROM purchase_item pi ' +
          'JOIN purchase p ON p.id = pi.purchase_id JOIN store s ON s.id = p.markt_id ' +
          'WHERE pi.ingredient_id = ? ORDER BY p.datum DESC, pi.id DESC LIMIT 1',
          [ingredientId],
        )
        .at(0)?.markt ?? null
    );
  }

  /** FA-408: Maerkte aus der Einkauf-Historie (haeufigster zuerst, leer = keine). */
  marktvorschlaege(): Array<{ id: number; name: string; anzahl: number }> {
    return this.db.all<{ id: number; name: string; anzahl: number }>(
      'SELECT s.id, s.name, COUNT(p.id) AS anzahl FROM store s ' +
      'JOIN purchase p ON p.markt_id = s.id ' +
      'GROUP BY s.id, s.name ORDER BY anzahl DESC, s.name',
    );
  }

  /** FA-407: Seed-Katalog der Produktkategorien. */
  shoppingKategorien(): Array<{ id: number; name: string }> {
    return this.db.all<{ id: number; name: string }>(
      'SELECT id, name FROM shopping_category ORDER BY id',
    );
  }

  private hinzubuchen(
    bedarf: Map<string, { name: string; menge: number; einheit: 'g' | 'ml' }>,
    ingredient_id: string,
    menge: number,
    einheit: 'g' | 'ml',
  ): void {
    const name =
      this.db
        .all<{ name: string }>('SELECT name FROM ingredient WHERE id = ?', [ingredient_id])
        .at(0)?.name ?? '(unbekannte Zutat)';
    const vorh = bedarf.get(ingredient_id) ?? { name, menge: 0, einheit };
    vorh.menge += menge;
    bedarf.set(ingredient_id, vorh);
  }

  private basisEinheit(ingredientId: string): 'g' | 'ml' {
    const basis =
      this.db
        .all<{ basis_einheit: string }>('SELECT basis_einheit FROM ingredient WHERE id = ?', [ingredientId])
        .at(0)?.basis_einheit ?? 'g';
    return basis === 'ml' ? 'ml' : 'g';
  }

  private storeId(name: string): number | null {
    const gefunden = this.db
      .all<{ id: number }>('SELECT id FROM store WHERE name = ?', [name])
      .at(0);
    if (gefunden) return gefunden.id;
    this.db.run('INSERT INTO store (name) VALUES (?)', [name]);
    return this.db.all<{ id: number }>('SELECT id FROM store WHERE name = ?', [name]).at(0)?.id ?? null;
  }

  private aktivitaeten(): AktivitaetEssen[] {
    return this.db.all<AktivitaetEssen>(
      "SELECT id, titel, typ, start, rezept_id, portionen, ingredient_id, zutat_menge " +
      "FROM activity WHERE typ IN ('essen_rezept','essen_zutat') ORDER BY start",
    );
  }

  /** FA-213/TC-AGG-02: Serieninstanzen im Zeitraum zaehlen, nicht die Serie. */
  private instanzStarts(akt: AktivitaetEssen, von: string, bis: string): string[] {
    const regeln = this.recurrencesOf(akt.id);
    if (regeln.length > 0) {
      const zeitrahmen: AktivitaetZeitrahmen = { start: akt.start, ende: akt.start };
      return expandiereAlle(regeln, zeitrahmen, von, bis).instanzen.map((i) => i.start);
    }
    const datum = akt.start.slice(0, 10);
    return datum >= von && datum <= bis ? [akt.start] : [];
  }

  private recurrencesOf(aktivitaetId: string): RecurrenceRule[] {
    return this.db
      .all<{
        typ: RecurrenceRule['typ'];
        intervall: number | null;
        einheit: RecurrenceRule['einheit'];
        wochentage: string | null;
        tag_im_monat: number | null;
        tag_im_jahr: string | null;
        startdatum: string;
        enddatum: string | null;
      }>(
        'SELECT typ, intervall, einheit, wochentage, tag_im_monat, tag_im_jahr, startdatum, enddatum ' +
        'FROM recurrence WHERE aktivitaet_id = ? ORDER BY id',
        [aktivitaetId],
      )
      .map((r) => ({
        typ: r.typ,
        intervall: r.intervall ?? 1,
        einheit: r.einheit ?? undefined,
        wochentage: r.wochentage ? (r.wochentage.split(',').map((w) => w.trim()) as Wochentag[]) : undefined,
        tag_im_monat: r.tag_im_monat ?? undefined,
        tag_im_jahr: r.tag_im_jahr ?? undefined,
        startdatum: r.startdatum,
        enddatum: r.enddatum,
      }));
  }
}
