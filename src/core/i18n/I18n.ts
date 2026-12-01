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
    kochen: 'Kochen',
    kochen_vorschlaege: 'Rezepte',
    kochen_keine_rezepte: 'Noch keine Rezepte gespeichert.',
    kochen_portionen: 'Portionen',
    kochen_start: 'Start (JJJJ-MM-TTTHH:MM)',
    kochen_kcal: 'kcal je Portion / gesamt',
    kochen_uebernehmen: '\u00dcbernehmen',
    kochen_uebernommen: 'Kochen-Eintrag im Kalender angelegt.',
    fehler_kochen_portionen: 'Portionsanzahl muss gr\u00f6\u00dfer 0 sein \u2013 bitte korrigieren (FA-800).',
    fehler_kochen_rezept: 'Rezept nicht gefunden \u2013 bitte neu w\u00e4hlen (FA-800).',
    fehler_kochen_allgemein: 'Kochen-Planung fehlgeschlagen \u2013 bitte Eingaben pr\u00fcfen (FA-800).',
    mangel: 'Mangel-Prognose',
    mangel_von: 'Von (JJJJ-MM-TT)',
    mangel_tage: 'Tage (1-365)',
    mangel_laden: 'Berechnen',
    mangel_zeilen: 'N\u00e4hrstoffe im Fenster',
    mangel_mangel: 'Mangel',
    mangel_luecken: 'Tage ohne Essen-Eintrag (keine 0, FA-341)',
    mangel_unvollstaendig: 'Unvollst\u00e4ndig erfasste Tage',
    mangel_vorschlaege: 'Schlie\u00dfungs-Vorschl\u00e4ge',
    mangel_menge: 'Menge (g/ml)',
    mangel_keine_vorschlaege: 'Kein offener Mangel \u2013 keine Vorschl\u00e4ge n\u00f6tig.',
    mangel_uebernehmen: '\u00dcbernehmen',
    mangel_uebernommen: 'Essen-Eintrag am gew\u00e4hlten Tag angelegt (FA-362).',
    mangel_noch_nicht_geladen: 'Bitte Zeitraum w\u00e4hlen und berechnen.',
    mangel_status_unterhalb: 'unterhalb',
    mangel_status_innerhalb: 'innerhalb',
    mangel_status_oberhalb: '\u00fcberhalb',
    mangel_herkunft_vorraetig: 'vorr\u00e4tig',
    mangel_herkunft_lokal: 'lokal',
    mangel_herkunft_extern: 'extern',
    fehler_mangel_fenster: 'Prognose-Fenster muss zwischen 1 und 365 Tagen liegen \u2013 bitte korrigieren (FA-800).',
    fehler_mangel_extern: 'Externer Vorschlag kann nicht direkt \u00fcbernommen werden \u2013 bitte erst \u00fcber die Suche speichern (FA-507/FA-800).',
    fehler_mangel_zutat: 'Zutat nicht gefunden \u2013 bitte Vorschlag neu laden (FA-800).',
    fehler_mangel_menge: 'Menge muss eine Zahl gr\u00f6\u00dfer 0 sein \u2013 bitte korrigieren (FA-800).',
    fehler_mangel_allgemein: 'Mangel-Prognose fehlgeschlagen \u2013 bitte Eingaben pr\u00fcfen (FA-800).',
    rezeptbuch: 'Rezeptbuch',
    rezeptbuch_von: 'Von (JJJJ-MM-TT)',
    rezeptbuch_range_wochen: 'Woche(n)',
    rezeptbuch_range_jahr: '1 Jahr',
    rezeptbuch_laden: 'Laden',
    rezeptbuch_portionen: 'Portionen',
    rezeptbuch_luecke: 'Kein Essen-Eintrag an diesem Tag (FA-341).',
    rezeptbuch_summe: 'Tages-Summe',
    rezeptbuch_noch_nicht_geladen: 'Bitte Zeitraum w\u00e4hlen und laden.',
    fehler_rezeptbuch_range: 'Zeitraum muss zwischen 1 und 365 Tagen liegen \u2013 bitte korrigieren (FA-800).',
    fehler_rezeptbuch_allgemein: 'Rezeptbuch konnte nicht geladen werden \u2013 bitte erneut versuchen (FA-800).',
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
    kochen: 'Cooking',
    kochen_vorschlaege: 'Recipes',
    kochen_keine_rezepte: 'No recipes saved yet.',
    kochen_portionen: 'Servings',
    kochen_start: 'Start (YYYY-MM-DDTHH:MM)',
    kochen_kcal: 'kcal per serving / total',
    kochen_uebernehmen: 'Take over',
    kochen_uebernommen: 'Cooking entry added to the calendar.',
    fehler_kochen_portionen: 'Servings must be greater than 0 \u2013 please correct (FA-800).',
    fehler_kochen_rezept: 'Recipe not found \u2013 please choose again (FA-800).',
    fehler_kochen_allgemein: 'Meal planning failed \u2013 please check your inputs (FA-800).',
    mangel: 'Deficit forecast',
    mangel_von: 'From (YYYY-MM-DD)',
    mangel_tage: 'Days (1-365)',
    mangel_laden: 'Calculate',
    mangel_zeilen: 'Nutrients in the window',
    mangel_mangel: 'Deficit',
    mangel_luecken: 'Days without a meal entry (not zero, FA-341)',
    mangel_unvollstaendig: 'Days recorded incompletely',
    mangel_vorschlaege: 'Closing suggestions',
    mangel_menge: 'Amount (g/ml)',
    mangel_keine_vorschlaege: 'No open deficit \u2013 no suggestions needed.',
    mangel_uebernehmen: 'Take over',
    mangel_uebernommen: 'Meal entry created on the chosen day (FA-362).',
    mangel_noch_nicht_geladen: 'Please choose a period and calculate.',
    mangel_status_unterhalb: 'below',
    mangel_status_innerhalb: 'within',
    mangel_status_oberhalb: 'above',
    mangel_herkunft_vorraetig: 'in stock',
    mangel_herkunft_lokal: 'local',
    mangel_herkunft_extern: 'external',
    fehler_mangel_fenster: 'Forecast window must be between 1 and 365 days \u2013 please correct (FA-800).',
    fehler_mangel_extern: 'External suggestion cannot be taken over directly \u2013 please save it via search first (FA-507/FA-800).',
    fehler_mangel_zutat: 'Ingredient not found \u2013 please reload the suggestion (FA-800).',
    fehler_mangel_menge: 'Amount must be a number greater than 0 \u2013 please correct (FA-800).',
    fehler_mangel_allgemein: 'Deficit forecast failed \u2013 please check your input (FA-800).',
    rezeptbuch: 'Recipe book',
    rezeptbuch_von: 'From (YYYY-MM-DD)',
    rezeptbuch_range_wochen: 'week(s)',
    rezeptbuch_range_jahr: '1 year',
    rezeptbuch_laden: 'Load',
    rezeptbuch_portionen: 'servings',
    rezeptbuch_luecke: 'No meal entry on this day (FA-341).',
    rezeptbuch_summe: 'Day total',
    rezeptbuch_noch_nicht_geladen: 'Please choose a period and load.',
    fehler_rezeptbuch_range: 'Period must be between 1 and 365 days \u2013 please correct (FA-800).',
    fehler_rezeptbuch_allgemein: 'Recipe book could not be loaded \u2013 please try again (FA-800).',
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
    kochen: 'Cuisine',
    kochen_vorschlaege: 'Recettes',
    kochen_keine_rezepte: 'Aucune recette enregistr\u00e9e pour le moment.',
    kochen_portionen: 'Portions',
    kochen_start: 'D\u00e9but (AAAA-MM-JJTHH:MM)',
    kochen_kcal: 'kcal par portion / total',
    kochen_uebernehmen: 'Appliquer',
    kochen_uebernommen: 'Entr\u00e9e de cuisine ajout\u00e9e au calendrier.',
    fehler_kochen_portionen: 'Le nombre de portions doit \u00eatre sup\u00e9rieur \u00e0 0 \u2013 veuillez corriger (FA-800).',
    fehler_kochen_rezept: 'Recette introuvable \u2013 veuillez choisir \u00e0 nouveau (FA-800).',
    fehler_kochen_allgemein: '\u00c9chec de la planification du repas \u2013 veuillez v\u00e9rifier les saisies (FA-800).',
    mangel: 'Pr\u00e9vision des carences',
    mangel_von: 'Du (AAAA-MM-JJ)',
    mangel_tage: 'Jours (1-365)',
    mangel_laden: 'Calculer',
    mangel_zeilen: 'Nutriments de la p\u00e9riode',
    mangel_mangel: 'Carence',
    mangel_luecken: 'Jours sans repas saisi (pas z\u00e9ro, FA-341)',
    mangel_unvollstaendig: 'Jours saisis incompl\u00e8tement',
    mangel_vorschlaege: 'Suggestions de compensation',
    mangel_menge: 'Quantit\u00e9 (g/ml)',
    mangel_keine_vorschlaege: 'Aucune carence ouverte \u2013 aucune suggestion n\u00e9cessaire.',
    mangel_uebernehmen: 'Reprendre',
    mangel_uebernommen: 'Repas cr\u00e9\u00e9 au jour choisi (FA-362).',
    mangel_noch_nicht_geladen: 'Veuillez choisir une p\u00e9riode et calculer.',
    mangel_status_unterhalb: 'en dessous',
    mangel_status_innerhalb: 'dans la plage',
    mangel_status_oberhalb: 'au-dessus',
    mangel_herkunft_vorraetig: 'en stock',
    mangel_herkunft_lokal: 'local',
    mangel_herkunft_extern: 'externe',
    fehler_mangel_fenster: 'La p\u00e9riode doit compter entre 1 et 365 jours \u2013 veuillez corriger (FA-800).',
    fehler_mangel_extern: 'Une suggestion externe ne peut pas \u00eatre reprise directement \u2013 veuillez d\u2019abord l\u2019enregistrer via la recherche (FA-507/FA-800).',
    fehler_mangel_zutat: 'Ingr\u00e9dient introuvable \u2013 veuillez recharger la suggestion (FA-800).',
    fehler_mangel_menge: 'La quantit\u00e9 doit \u00eatre un nombre sup\u00e9rieur \u00e0 0 \u2013 veuillez corriger (FA-800).',
    fehler_mangel_allgemein: '\u00c9chec de la pr\u00e9vision \u2013 veuillez v\u00e9rifier votre saisie (FA-800).',
    rezeptbuch: 'Livre de recettes',
    rezeptbuch_von: 'Du (AAAA-MM-JJ)',
    rezeptbuch_range_wochen: 'semaine(s)',
    rezeptbuch_range_jahr: '1 an',
    rezeptbuch_laden: 'Charger',
    rezeptbuch_portionen: 'portions',
    rezeptbuch_luecke: 'Aucun repas saisi ce jour (FA-341).',
    rezeptbuch_summe: 'Total du jour',
    rezeptbuch_noch_nicht_geladen: 'Veuillez choisir une p\u00e9riode et charger.',
    fehler_rezeptbuch_range: 'La p\u00e9riode doit compter entre 1 et 365 jours \u2013 veuillez corriger (FA-800).',
    fehler_rezeptbuch_allgemein: 'Le livre de recettes n\u2019a pas pu \u00eatre charg\u00e9 \u2013 veuillez r\u00e9essayer (FA-800).',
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
    kochen: 'Cucina',
    kochen_vorschlaege: 'Ricette',
    kochen_keine_rezepte: 'Nessuna ricetta salvata finora.',
    kochen_portionen: 'Porzioni',
    kochen_start: 'Inizio (AAAA-MM-GGTHH:MM)',
    kochen_kcal: 'kcal per porzione / totale',
    kochen_uebernehmen: 'Applica',
    kochen_uebernommen: 'Voce cucina aggiunta al calendario.',
    fehler_kochen_portionen: 'Il numero di porzioni deve essere maggiore di 0 \u2013 correggere (FA-800).',
    fehler_kochen_rezept: 'Ricetta non trovata \u2013 scegliere di nuovo (FA-800).',
    fehler_kochen_allgemein: 'Pianificazione del pasto non riuscita \u2013 controllare i dati (FA-800).',
    mangel: 'Previsione carenze',
    mangel_von: 'Dal (AAAA-MM-GG)',
    mangel_tage: 'Giorni (1-365)',
    mangel_laden: 'Calcola',
    mangel_zeilen: 'Nutrienti nel periodo',
    mangel_mangel: 'Carenza',
    mangel_luecken: 'Giorni senza pasto registrato (non zero, FA-341)',
    mangel_unvollstaendig: 'Giorni registrati in modo incompleto',
    mangel_vorschlaege: 'Suggerimenti di integrazione',
    mangel_menge: 'Quantit\u00e0 (g/ml)',
    mangel_keine_vorschlaege: 'Nessuna carenza aperta \u2013 nessun suggerimento necessario.',
    mangel_uebernehmen: 'Adotta',
    mangel_uebernommen: 'Pasto creato nel giorno scelto (FA-362).',
    mangel_noch_nicht_geladen: 'Scegli un periodo e calcola.',
    mangel_status_unterhalb: 'al di sotto',
    mangel_status_innerhalb: 'nell\u2019intervallo',
    mangel_status_oberhalb: 'al di sopra',
    mangel_herkunft_vorraetig: 'in scorta',
    mangel_herkunft_lokal: 'locale',
    mangel_herkunft_extern: 'esterno',
    fehler_mangel_fenster: 'Il periodo deve essere compreso tra 1 e 365 giorni \u2013 correggi (FA-800).',
    fehler_mangel_extern: 'Il suggerimento esterno non pu\u00f2 essere adottato direttamente \u2013 salvalo prima tramite la ricerca (FA-507/FA-800).',
    fehler_mangel_zutat: 'Ingrediente non trovato \u2013 ricarica il suggerimento (FA-800).',
    fehler_mangel_menge: 'La quantit\u00e0 deve essere un numero maggiore di 0 \u2013 correggi (FA-800).',
    fehler_mangel_allgemein: 'Previsione non riuscita \u2013 controlla i dati inseriti (FA-800).',
    rezeptbuch: 'Ricettario',
    rezeptbuch_von: 'Dal (AAAA-MM-GG)',
    rezeptbuch_range_wochen: 'settimana/e',
    rezeptbuch_range_jahr: '1 anno',
    rezeptbuch_laden: 'Carica',
    rezeptbuch_portionen: 'porzioni',
    rezeptbuch_luecke: 'Nessun pasto registrato in questo giorno (FA-341).',
    rezeptbuch_summe: 'Totale del giorno',
    rezeptbuch_noch_nicht_geladen: 'Scegli un periodo e carica.',
    fehler_rezeptbuch_range: 'Il periodo deve essere compreso tra 1 e 365 giorni \u2013 correggi (FA-800).',
    fehler_rezeptbuch_allgemein: 'Il ricettario non \u00e8 stato caricato \u2013 riprova (FA-800).',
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
    kochen: 'Cocinar',
    kochen_vorschlaege: 'Recetas',
    kochen_keine_rezepte: 'Todav\u00eda no hay recetas guardadas.',
    kochen_portionen: 'Raciones',
    kochen_start: 'Inicio (AAAA-MM-DDTHH:MM)',
    kochen_kcal: 'kcal por raci\u00f3n / total',
    kochen_uebernehmen: 'Aplicar',
    kochen_uebernommen: 'Entrada de cocina a\u00f1adida al calendario.',
    fehler_kochen_portionen: 'El n\u00famero de raciones debe ser mayor que 0 \u2013 corr\u00edgelo (FA-800).',
    fehler_kochen_rezept: 'Receta no encontrada \u2013 elige de nuevo (FA-800).',
    fehler_kochen_allgemein: 'La planificaci\u00f3n de la comida fall\u00f3 \u2013 revisa los datos (FA-800).',
    mangel: 'Previsi\u00f3n de carencias',
    mangel_von: 'Desde (AAAA-MM-DD)',
    mangel_tage: 'D\u00edas (1-365)',
    mangel_laden: 'Calcular',
    mangel_zeilen: 'Nutrientes del periodo',
    mangel_mangel: 'Carencia',
    mangel_luecken: 'D\u00edas sin comida registrada (no cero, FA-341)',
    mangel_unvollstaendig: 'D\u00edas registrados de forma incompleta',
    mangel_vorschlaege: 'Sugerencias de compensaci\u00f3n',
    mangel_menge: 'Cantidad (g/ml)',
    mangel_keine_vorschlaege: 'Ninguna carencia abierta \u2013 no hacen falta sugerencias.',
    mangel_uebernehmen: 'Adoptar',
    mangel_uebernommen: 'Comida creada en el d\u00eda elegido (FA-362).',
    mangel_noch_nicht_geladen: 'Elige un periodo y calcula.',
    mangel_status_unterhalb: 'por debajo',
    mangel_status_innerhalb: 'dentro del rango',
    mangel_status_oberhalb: 'por encima',
    mangel_herkunft_vorraetig: 'en existencias',
    mangel_herkunft_lokal: 'local',
    mangel_herkunft_extern: 'externo',
    fehler_mangel_fenster: 'El periodo debe estar entre 1 y 365 d\u00edas \u2013 corr\u00edgelo (FA-800).',
    fehler_mangel_extern: 'La sugerencia externa no se puede adoptar directamente \u2013 gu\u00e1rdala primero mediante la b\u00fasqueda (FA-507/FA-800).',
    fehler_mangel_zutat: 'Ingrediente no encontrado \u2013 vuelve a cargar la sugerencia (FA-800).',
    fehler_mangel_menge: 'La cantidad debe ser un n\u00famero mayor que 0 \u2013 corr\u00edgelo (FA-800).',
    fehler_mangel_allgemein: 'La previsi\u00f3n fall\u00f3 \u2013 comprueba los datos (FA-800).',
    rezeptbuch: 'Recetario',
    rezeptbuch_von: 'Desde (AAAA-MM-DD)',
    rezeptbuch_range_wochen: 'semana(s)',
    rezeptbuch_range_jahr: '1 a\u00f1o',
    rezeptbuch_laden: 'Cargar',
    rezeptbuch_portionen: 'raciones',
    rezeptbuch_luecke: 'Ninguna comida registrada este d\u00eda (FA-341).',
    rezeptbuch_summe: 'Total del d\u00eda',
    rezeptbuch_noch_nicht_geladen: 'Elige un periodo y carga.',
    fehler_rezeptbuch_range: 'El periodo debe estar entre 1 y 365 d\u00edas \u2013 corr\u00edgelo (FA-800).',
    fehler_rezeptbuch_allgemein: 'El recetario no se pudo cargar \u2013 int\u00e9ntalo de nuevo (FA-800).',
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
