/**
 * I18n-Grundlage (FA-106, TC-I18N): fuenf Sprachen (DE/EN/FR/IT/ES) mit
 * sichtbarem Deutsch-Fallback (TC-I18N-02 - keine rohen Keys fuer bekannte
 * Schluessel) und Waehrungsformatierung je Profil (TC-I18N-03, Standard EUR).
 *
 * Grundsaetze:
 * - Sprachwechsel zur Laufzeit ohne Datenverlust: die Sprache ist reiner
 *   Anzeige-Zustand der I18n-Instanz, nicht in den Fachdaten (FA-106).
 * - Fallback-Kette: gewaehlte Sprache -> Deutsch -> Schluessel selbst (nur
 *   bei wirklich unbekannten Schluesseln; FA-800: nie ein Absturz).
 * - Waehrung folgt der Profil-Einstellung (Spalte profile.waehrung, Standard
 *   EUR), nicht der Geraete-Sprache (TC-I18N-03).
 * - Intl-Zerstoerungssicher: schlaegt Intl fehl (Hermes ohne Intl), wird
 *   einfach formatiert - Hinweis statt Absturz (FA-800).
 */
import type { DbDriver } from '../db/driver';

export type Sprache = 'de' | 'en' | 'fr' | 'it' | 'es';

export const SPRACHEN: readonly Sprache[] = ['de', 'en', 'fr', 'it', 'es'] as const;
export const STANDARD_SPRACHE: Sprache = 'de';
export const STANDARD_WAEHRUNG = 'EUR';

/** Locale-Mapping fuer Intl (FA-106). */
export const LOCALE_VON: Record<Sprache, string> = {
  de: 'de-DE',
  en: 'en-GB',
  fr: 'fr-FR',
  it: 'it-IT',
  es: 'es-ES',
};

type Woerterbuch = Record<string, string>;

export const WOERTERBUECHER: Record<Sprache, Woerterbuch> = {
  de: {
    app_titel: 'LifeCompanion',
    profil: 'Profil',
    profil_wechseln: 'Profil wechseln',
    wochenansicht: 'Wochenansicht',
    kalenderwoche: 'Kalenderwoche',
    heute: 'Heute',
    speichern: 'Speichern',
    abbrechen: 'Abbrechen',
    loeschen: 'L\u00f6schen',
    rueckgaengig: 'R\u00fcckg\u00e4ngig',
    einstellung_sprache: 'Sprache',
    einstellung_waehrung: 'W\u00e4hrung',
    hinweis_backend_nicht_erreichbar:
      'Backend nicht erreichbar \u2013 die App l\u00e4uft ohne externe Suche weiter.',
    hinweis_unvollstaendig_erfasst: 'Tage mit unvollst\u00e4ndig erfassten Eintr\u00e4gen: {anzahl}',
    hinweis_einwilligung_noetig: 'F\u00fcr {provider} fehlt die Einwilligung.',
    suchen: 'Suchen',
    wo_mo: 'Mo', wo_di: 'Di', wo_mi: 'Mi', wo_do: 'Do', wo_fr: 'Fr', wo_sa: 'Sa', wo_so: 'So',
    hinweis_wochenansicht_laden: 'Wochenansicht konnte nicht geladen werden \u2013 bitte erneut versuchen (FA-800).',
    filter_alle: 'Alle',
  },
  en: {
    app_titel: 'LifeCompanion',
    profil: 'Profile',
    profil_wechseln: 'Switch profile',
    wochenansicht: 'Week view',
    kalenderwoche: 'Calendar week',
    heute: 'Today',
    speichern: 'Save',
    abbrechen: 'Cancel',
    loeschen: 'Delete',
    rueckgaengig: 'Undo',
    einstellung_sprache: 'Language',
    einstellung_waehrung: 'Currency',
    hinweis_backend_nicht_erreichbar:
      'Backend unreachable \u2013 the app continues without external search.',
    hinweis_unvollstaendig_erfasst: 'Days with incompletely recorded entries: {anzahl}',
    hinweis_einwilligung_noetig: 'Consent missing for {provider}.',
    suchen: 'Search',
    wo_mo: 'Mon', wo_di: 'Tue', wo_mi: 'Wed', wo_do: 'Thu', wo_fr: 'Fri', wo_sa: 'Sat', wo_so: 'Sun',
    hinweis_wochenansicht_laden: 'Week view could not be loaded \u2013 please try again (FA-800).',
    filter_alle: 'All',
  },
  fr: {
    app_titel: 'LifeCompanion',
    profil: 'Profil',
    profil_wechseln: 'Changer de profil',
    wochenansicht: 'Vue hebdomadaire',
    kalenderwoche: 'Semaine calendaire',
    heute: 'Aujourd\u2019hui',
    speichern: 'Enregistrer',
    abbrechen: 'Annuler',
    loeschen: 'Supprimer',
    rueckgaengig: 'Annuler la derni\u00e8re action',
    einstellung_sprache: 'Langue',
    einstellung_waehrung: 'Devise',
    hinweis_backend_nicht_erreichbar:
      'Backend inaccessible \u2013 l\u2019application continue sans recherche externe.',
    hinweis_unvollstaendig_erfasst: 'Jours avec saisies incompl\u00e8tes : {anzahl}',
    hinweis_einwilligung_noetig: 'Il manque le consentement pour {provider}.',
    suchen: 'Rechercher',
    wo_mo: 'Lun', wo_di: 'Mar', wo_mi: 'Mer', wo_do: 'Jeu', wo_fr: 'Ven', wo_sa: 'Sam', wo_so: 'Dim',
    hinweis_wochenansicht_laden: 'La vue hebdomadaire n\u2019a pas pu \u00eatre charg\u00e9e \u2013 veuillez r\u00e9essayer (FA-800).',
    filter_alle: 'Tout',
  },
  it: {
    app_titel: 'LifeCompanion',
    profil: 'Profilo',
    profil_wechseln: 'Cambia profilo',
    wochenansicht: 'Vista settimanale',
    kalenderwoche: 'Settimana calendariale',
    heute: 'Oggi',
    speichern: 'Salva',
    abbrechen: 'Annulla',
    loeschen: 'Elimina',
    rueckgaengig: 'Annulla ultima azione',
    einstellung_sprache: 'Lingua',
    einstellung_waehrung: 'Valuta',
    hinweis_backend_nicht_erreichbar:
      'Backend non raggiungibile \u2013 l\u2019app continua senza ricerca esterna.',
    hinweis_unvollstaendig_erfasst: 'Giorni con registrazioni incomplete: {anzahl}',
    hinweis_einwilligung_noetig: 'Manca il consenso per {provider}.',
    suchen: 'Cerca',
    wo_mo: 'Lun', wo_di: 'Mar', wo_mi: 'Mer', wo_do: 'Gio', wo_fr: 'Ven', wo_sa: 'Sab', wo_so: 'Dom',
    hinweis_wochenansicht_laden: 'Vista settimanale non caricata \u2013 riprovare (FA-800).',
    filter_alle: 'Tutto',
  },
  es: {
    app_titel: 'LifeCompanion',
    profil: 'Perfil',
    profil_wechseln: 'Cambiar de perfil',
    wochenansicht: 'Vista semanal',
    kalenderwoche: 'Semana del calendario',
    heute: 'Hoy',
    speichern: 'Guardar',
    abbrechen: 'Cancelar',
    loeschen: 'Eliminar',
    rueckgaengig: 'Deshacer',
    einstellung_sprache: 'Idioma',
    einstellung_waehrung: 'Moneda',
    hinweis_backend_nicht_erreichbar:
      'Backend no disponible \u2013 la app contin\u00faa sin b\u00fasqueda externa.',
    hinweis_unvollstaendig_erfasst: 'D\u00edas con registros incompletos: {anzahl}',
    hinweis_einwilligung_noetig: 'Falta el consentimiento para {provider}.',
    suchen: 'Buscar',
    wo_mo: 'Lun', wo_di: 'Mar', wo_mi: 'Mi\u00e9', wo_do: 'Jue', wo_fr: 'Vie', wo_sa: 'S\u00e1b', wo_so: 'Dom',
    hinweis_wochenansicht_laden: 'No se pudo cargar la vista semanal \u2013 int\u00e9ntalo de nuevo (FA-800).',
    filter_alle: 'Todo',
  },
};

export class I18n {
  private spracheWert: Sprache;

  constructor(sprache: Sprache = STANDARD_SPRACHE) {
    this.spracheWert = sprache;
  }

  get sprache(): Sprache {
    return this.spracheWert;
  }

  /** Sprachwechsel zur Laufzeit, ohne Datenverlust (FA-106). */
  setSprache(sprache: Sprache): void {
    this.spracheWert = sprache;
  }

  /**
   * Uebersetzt einen Schluessel; Fallback-Kette gewaehlte Sprache -> Deutsch ->
   * Schluessel selbst (TC-I18N-02, FA-800: nie ein Absturz).
   */
  t(schluessel: string, parameter: Record<string, string | number> = {}): string {
    const text =
      WOERTERBUECHER[this.spracheWert]?.[schluessel] ??
      WOERTERBUECHER[STANDARD_SPRACHE][schluessel] ??
      schluessel;
    return text.replace(/\{(\w+)\}/g, (_ganz, name: string) =>
      parameter[name] !== undefined ? String(parameter[name]) : `{${name}}`,
    );
  }
}

/** Waehrung aus der Profil-Einstellung (TC-I18N-03); Standard EUR (FA-800-sicher). */
export function waehrungVonProfil(db: DbDriver): string {
  const zeile = db.all<{ waehrung: string }>('SELECT waehrung FROM profile LIMIT 1')[0];
  return zeile?.waehrung ?? STANDARD_WAEHRUNG;
}

/**
 * Waehrungsformatierung je Profil-Sprache. Profil-Einstellung hat Vorrang vor
 * der Geraete-Waehrung; ohne Intl (Hermes-Variante) einfache Formatierung.
 */
export function formatiereWaehrung(
  betrag: number,
  waehrung: string = STANDARD_WAEHRUNG,
  sprache: Sprache = STANDARD_SPRACHE,
): string {
  try {
    return new Intl.NumberFormat(LOCALE_VON[sprache], {
      style: 'currency',
      currency: waehrung,
    }).format(betrag);
  } catch {
    // FA-800: Intl nicht verfuegbar -> lesbar formatieren statt Absturz.
    return `${betrag.toFixed(2)} ${waehrung}`;
  }
}
