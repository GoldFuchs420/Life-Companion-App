/**
 * BestandNaehrwerte (FA-402, Issue #94): pro Bestandsposten (FIFO-Posten,
 * FA-401) die Naehrwerte anzeigen - Pflichtkern auf die Restmenge skaliert
 * (intern ug-normiert: anzeige = wert / normfaktor). Fehlt das Naehrwert-
 * profil der Zutat (Pflichtkern-Luecken), wird der Posten kenntlich
 * markiert (profilVollstaendig = false + fehlende Namen) - FA-800: Hinweis
 * auf lokale Suche, Suchprovider oder manuelle Anlage, nie still leere Werte.
 * MHD-Status je Posten folgt FA-404 (ohne MHD keine Warnung).
 */
import type { DbDriver } from '../db/driver';
import { StockRepository } from './StockRepository';

export interface PostenNaehrwert {
  name: string;
  /** Anzeigewert auf die RESTMENGE des Postens skaliert (intern / normfaktor). */
  wert: number;
  einheit: string;
}

export interface BestandPostenDetail {
  purchase_item_id: string;
  ingredient_id: string;
  name: string;
  /** Restmenge in der Basiseinheit (g/ml, FIFO FA-401). */
  rest: number;
  einheit: 'g' | 'ml';
  mhd: string | null;
  /** FA-404: abgelaufen / laeuft_bald_ab / ok; null = kein MHD -> keine Warnung. */
  mhd_art: 'abgelaufen' | 'laeuft_bald_ab' | 'ok' | null;
  /** FA-402: false = Naehrwertprofil hat Pflichtkern-Luecken -> FA-800-Hinweis. */
  profilVollstaendig: boolean;
  /** Fehlende Pflichtkern-Namen (leer, wenn vollstaendig). */
  fehlendePflichtkern: string[];
  /** Vorhandene Pflichtkern-Werte auf die Restmenge skaliert. */
  naehrwerte: PostenNaehrwert[];
}

interface PflichtRoh {
  name: string;
  einheit: string;
  faktor: number;
  wert: number | null;
}

function addDays(isoDatum: string, tage: number): string {
  const d = new Date(`${isoDatum}T12:00:00`);
  d.setDate(d.getDate() + tage);
  return d.toISOString().slice(0, 10);
}

export class BestandNaehrwerte {
  private readonly stock: StockRepository;

  constructor(private readonly db: DbDriver) {
    this.stock = new StockRepository(db);
  }

  /**
   * Alle offenen Bestandsposten (rest > 0) mit Naehrwerten; sortiert wie der
   * Bestand (Name, Kaufdatum). heute + vorwarnung_tage steuern die FA-404-
   * MHD-Kennzeichnung (Identik zur MHD-Warnliste des StockRepository).
   */
  liste(heute: string, vorwarnung_tage = 3): BestandPostenDetail[] {
    const grenze = addDays(heute, vorwarnung_tage);
    return this.stock
      .bestand()
      .filter((p) => p.rest > 1e-9)
      .map((p) => {
        const roh = this.db.all<PflichtRoh>(
          'SELECT n.name, n.einheit, n.normfaktor_nach_\u00b5g AS faktor, ' +
            'inr.wert_normiert_pro_100 AS wert ' +
            'FROM nutrient n LEFT JOIN ingredient_nutrient inr ' +
            'ON inr.nutrient_id = n.id AND inr.ingredient_id = ? ' +
            'WHERE n.stufe = \'pflicht\' ORDER BY n.name',
          [p.ingredient_id],
        );

        const fehlendePflichtkern: string[] = [];
        const naehrwerte: PostenNaehrwert[] = [];
        for (const z of roh) {
          if (z.wert == null) {
            fehlendePflichtkern.push(z.name);
            continue;
          }
          const skaliert = (z.wert / 100) * p.rest;
          naehrwerte.push({
            name: z.name,
            wert: Math.round((skaliert / z.faktor) * 1000) / 1000,
            einheit: z.einheit,
          });
        }

        const mhd_art = p.mhd == null ? null : p.mhd < heute ? 'abgelaufen' : p.mhd <= grenze ? 'laeuft_bald_ab' : 'ok';

        return {
          purchase_item_id: p.purchase_item_id,
          ingredient_id: p.ingredient_id,
          name: p.name,
          rest: p.rest,
          einheit: p.einheit,
          mhd: p.mhd,
          mhd_art,
          profilVollstaendig: fehlendePflichtkern.length === 0,
          fehlendePflichtkern,
          naehrwerte,
        };
      });
  }
}
