/**
 * RegelPruefung – gemeinsame FA-800-Validierung von Wiederholungs-Regeln
 * (FA-207a–d): AktivitaetAnlegen (Neu-Maske, FA-207-UI) und
 * AktivitaetBearbeiten (Ganz-Serien-Editing, FA-212) validieren
 * RecurrenceInput identisch – hier als reine Funktion ohne RN-Import.
 * Liefert die Fehlermeldung (FA-800) oder null, wenn die Regel gueltig ist.
 */
import type { RecurrenceInput } from '../dao/ActivityDao';

export const DATUM_MUSTER = /^\d{4}-\d{2}-\d{2}$/;
export const JAHRSTAG_MUSTER = /^\d{2}-\d{2}$/;
export const WOCHENTAGE_ERLAUBT = new Set(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
export const EINHEITEN_ERLAUBT = new Set(['stunden', 'tage', 'wochen', 'monate', 'jahre']);

export function regelFehler(regel: RecurrenceInput): string | null {
  if (!DATUM_MUSTER.test(regel.startdatum)) {
    return "startdatum muss 'YYYY-MM-DD' sein (FA-800)";
  }
  if (regel.enddatum != null) {
    if (!DATUM_MUSTER.test(regel.enddatum) || regel.enddatum < regel.startdatum) {
      return 'enddatum muss ein Datum >= startdatum sein (FA-800)';
    }
  }
  switch (regel.typ) {
    case 'intervall':
      if (!Number.isInteger(regel.intervall) || (regel.intervall ?? 0) < 1) {
        return 'Intervall muss eine ganze Zahl >= 1 sein (FA-800)';
      }
      if (!regel.einheit || !EINHEITEN_ERLAUBT.has(regel.einheit)) {
        return 'einheit muss stunden/tage/wochen/monate/jahre sein (FA-800)';
      }
      break;
    case 'wochentage': {
      const teile = (regel.wochentage ?? '').split(',').filter((t) => t.length > 0);
      if (teile.length === 0 || teile.some((t) => !WOCHENTAGE_ERLAUBT.has(t))) {
        return 'wochentage muss eine kommagetrennte Liste Mo,Di,Mi,Do,Fr,Sa,So sein (FA-800)';
      }
      break;
    }
    case 'monatstag':
      if (!Number.isInteger(regel.tag_im_monat) || (regel.tag_im_monat ?? 0) < 1 || (regel.tag_im_monat ?? 0) > 31) {
        return 'tag_im_monat muss 1..31 sein (FA-800)';
      }
      break;
    case 'jahrstag': {
      if (!JAHRSTAG_MUSTER.test(regel.tag_im_jahr ?? '')) {
        return "tag_im_jahr muss 'MM-DD' sein (FA-800)";
      }
      const monat = Number((regel.tag_im_jahr ?? '').slice(0, 2));
      const tag = Number((regel.tag_im_jahr ?? '').slice(3, 5));
      const probe = new Date(Date.UTC(2000, monat - 1, tag));
      if (
        !Number.isInteger(monat) || !Number.isInteger(tag) ||
        probe.getUTCMonth() !== monat - 1 || probe.getUTCDate() !== tag
      ) {
        return 'tag_im_jahr ist kein reales Datum (FA-800)';
      }
      break;
    }
    default:
      return 'Unbekannter Regel-Typ (FA-800)';
  }
  return null;
}
