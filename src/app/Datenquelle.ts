/**
 * Datenquelle - Live-Verdrahtung des ersten App-Screens (Bootstrap, FA-851..853):
 * app.db oeffnen/migrieren/seeden (BUNDLE, ohne node:fs), aktives Profil
 * verwalten, Profil-DB vorbereiten und den Wochenansicht-Lader bereitstellen.
 *
 * Grundsaetze:
 * - Reine Orchestrierung ueber den DbDriver-Port: im Test NodeDriver, in der
 *   Laufzeit ExpoDriver (injiziert via oeffneProfilDb) - kein RN-Import.
 * - Aktiv-Profil liegt in app_settings ('aktiv_profil'); Wechsel ohne
 *   Datenverlust (Profilwechsel = DB-Wechsel, TC-DBC-06).
 * - FA-800: Seed-Probleme werden als Hinweis gemeldet (Re-Import), nicht als
 *   Absturz; unbekanntes/letztes Profil via strukturiertem ProfilFehler.
 */
import type { DbDriver } from '../core/db/driver';
import {
  applyMigrations,
  applySeeds,
  schemaVersionOf,
  type MigrationStep,
} from '../core/db/migrate';
import {
  MIGRATIONEN_APP_BUNDLE,
  MIGRATIONEN_PROFILE_BUNDLE,
  SEED_APP_BUNDLE,
  SEED_PROFILE_BUNDLE,
} from '../core/db/bundle';
import { seedStand } from '../core/db/seedCheck';
import {
  ProfilFehler,
  ProfilVerwaltung,
  type ProfilEintrag,
} from '../core/db/ProfilVerwaltung';
import { ActivityRepository } from '../core/activity/ActivityRepository';
import { KategorieDao, type KategorieZeile } from '../core/dao/KategorieDao';
import { KochenPlanung } from '../core/kochen/KochenPlanung';
import { MangelPrognose } from '../core/nutrition/MangelPrognose';
import { NaehrwertDetail } from '../core/nutrition/NaehrwertDetail';
import { EnergieBilanz } from '../core/nutrition/EnergieBilanz';
import { ProfilDaten } from '../core/db/ProfilDaten';
import { STANDARD_SPRACHE, SPRACHEN, type Sprache } from '../core/i18n/I18n';
import { VorlagenVerwaltung } from '../core/vorlage/VorlagenVerwaltung';
import { KategorieVerwaltung } from '../core/verwaltung/KategorieVerwaltung';
import { ZutatenVerwaltung } from '../core/verwaltung/ZutatenVerwaltung';
import { BestandNaehrwerte, type BestandPostenDetail } from '../core/stock/BestandNaehrwerte';
import { VerbrauchsVorschlaege, type VerbrauchsVorschlag } from '../core/stock/VerbrauchsVorschlaege';
import { Rezeptbuch } from '../core/rezeptbuch/Rezeptbuch';
import { Statistik } from '../core/statistik/Statistik';
import { Einkaufsplanung } from '../core/einkauf/Einkaufsplanung';
import {
  alterVonGeburtsdatum,
  altersgruppeVonAlter,
  type DgeReferenz,
} from '../core/nutrition/DgeComparator';
import type { WochenansichtLader } from '../view/wochenansicht/WochenansichtViewModel';
import { SucheViewModel } from '../view/suche/SucheViewModel';
import type { BackendClient } from '../backend/client/BackendClient';
import { heuteIso } from '../view/wochenansicht/WochenansichtViewModel';

export const AKTIV_PROFIL_SCHLUESSEL = 'aktiv_profil';
/** FA-106: app_settings-Schluessel der App-Sprache (profilunabhaengig). */
const SPRACHE_SCHLUESSEL = 'sprache';
export const STANDARD_PROFIL_ID = 'p-1';
export const STANDARD_PROFIL_NAME = 'Standardprofil';
export const SEED_VERSION = '0001';

export interface DatenquelleOptionen {
  /** Oeffnet eine Profil-DB beim Pfad (Laufzeit: ExpoDriver/openDatabaseSync). */
  oeffneProfilDb: (pfad: string) => DbDriver;
  /** Pfad-Builder fuer neue Profil-Dateien; Default '<id>.db'. */
  profilDatei?: (id: string) => string;
  jetzt?: () => Date;
  /** Test-Regler: false simuliert beschaedigte/fehlernde Seeds (FA-853). */
  seeden?: boolean;
}

export interface InitialisierungsErgebnis {
  aktivesProfil: ProfilEintrag;
  anzahlProfile: number;
  /** FA-800-Hinweis (Re-Import) oder null, wenn die Kataloge vollstaendig sind. */
  seedHinweis: string | null;
}

export class Datenquelle {
  private readonly verwaltung: ProfilVerwaltung;
  private readonly treiber = new Map<string, DbDriver>();
  private aktivesProfilWert?: ProfilEintrag;

  constructor(
    private readonly app: DbDriver,
    private readonly optionen: DatenquelleOptionen,
  ) {
    this.verwaltung = new ProfilVerwaltung(app);
  }

  /** Erstinbetriebnahme/Wiederaufnahme: app.db vorbereiten, aktives Profil laden. */
  initialisieren(): InitialisierungsErgebnis {
    this.migriereTreiber(this.app, MIGRATIONEN_APP_BUNDLE);
    applySeeds(this.app, SEED_APP_BUNDLE, SEED_VERSION);

    let profile = this.verwaltung.profile();
    if (profile.length === 0) {
      const pfad = this.optionen.profilDatei?.(STANDARD_PROFIL_ID) ?? `${STANDARD_PROFIL_ID}.db`;
      this.verwaltung.anlegen(
        STANDARD_PROFIL_ID,
        STANDARD_PROFIL_NAME,
        pfad,
        (this.optionen.jetzt ?? (() => new Date()))(),
      );
      profile = this.verwaltung.profile();
    }

    const gespeichert = this.app
      .all<{ wert: string }>('SELECT wert FROM app_settings WHERE schluessel = ?', [
        AKTIV_PROFIL_SCHLUESSEL,
      ])[0]?.wert;
    const aktiv = profile.find((p) => p.id === gespeichert) ?? profile[0]!;

    this.setzeAktiv(aktiv);
    const seedHinweis = this.bereiteProfilDbVor(aktiv);
    this.schliesseInaktiveTreiber();
    return { aktivesProfil: aktiv, anzahlProfile: profile.length, seedHinweis };
  }

  get aktivesProfil(): ProfilEintrag {
    if (!this.aktivesProfilWert) {
      throw new ProfilFehler('PROFIL_UNBEKANNT', 'Datenquelle nicht initialisiert (FA-800)');
    }
    return this.aktivesProfilWert;
  }

  profilListe(): ProfilEintrag[] {
    return this.verwaltung.profile();
  }

  /**
   * FA-851/TC-DBC-10: Anzahl der offenen Profil-Verbindungen (Beobachter
   * fuer die Laufzeit-Regel 'max. 2 Verbindungen: app.db + aktives Profil').
   */
  offeneProfilVerbindungen(): number {
    return this.treiber.size;
  }

  /**
   * FA-851/TC-DBC-10: haelt die Verbindungsbegrenzung ein - nach jedem
   * Profilwechsel/Loeschen bleibt genau der Treiber des aktiven Profils
   * offen (plus app.db). Geschlossene Treiber werden aus dem Cache
   * entfernt; ein spaeterer Wechsel oeffnet die DB neu. FA-800-sicher:
   * Close-Fehler verwirfen den Treiber nur.
   */
  private schliesseInaktiveTreiber(): void {
    const aktiveDatei = this.aktivesProfilWert?.db_datei;
    for (const [datei, treiber] of [...this.treiber]) {
      if (datei === aktiveDatei) continue;
      try {
        treiber.close();
      } catch {
        // FA-800: Close-Fehler sind unkritisch, der Treiber wird verworfen.
      }
      this.treiber.delete(datei);
    }
  }

  /** Profilwechsel (TC-DBC-06): Ziel-DB vorbereiten, aktives Profil wechseln+speichern. */
  wechseln(id: string): ProfilEintrag {
    const ziel = this.verwaltung.profile().find((p) => p.id === id);
    if (!ziel) {
      throw new ProfilFehler('PROFIL_UNBEKANNT', `Profil ${id} ist nicht registriert (FA-800)`);
    }
    this.setzeAktiv(ziel);
    this.bereiteProfilDbVor(ziel);
    this.schliesseInaktiveTreiber();
    return ziel;
  }

  /** Neues Profil anlegen (Datei oeffnet der Treiber) und aktiv schalten. */
  anlegenProfil(name: string): ProfilEintrag {
    const vorhanden = new Set(this.verwaltung.profile().map((p) => p.id));
    let nummer = vorhanden.size + 1;
    while (vorhanden.has(`p-${nummer}`)) nummer++;
    const id = `p-${nummer}`;
    const pfad = this.optionen.profilDatei?.(id) ?? `${id}.db`;
    this.verwaltung.anlegen(id, name, pfad, (this.optionen.jetzt ?? (() => new Date()))());
    return this.wechseln(id);
  }

  /**
   * FA-100: Profil umbenennen (Daten bleiben unberuehrt, nur der
   * Anzeigename in der Registry). FA-800: leerer Name bzw. unbekannte
   * ID -> ProfilFehler; das aktive Profil aktualisiert sich sofort mit.
   */
  benenneProfilUm(id: string, neuerName: string): ProfilEintrag {
    const aktualisiert = this.verwaltung.benennenUm(id, neuerName);
    if (this.aktivesProfilWert?.id === id) {
      this.aktivesProfilWert = aktualisiert;
    }
    return aktualisiert;
  }

  /** Profil loeschen (ProfilVerwaltung-Regeln, FA-800); aktives Loch -> erstes Rest-Profil. */
  loeschen(id: string, loescheDatei: (pfad: string) => void): ProfilEintrag {
    const warAktiv = this.aktivesProfil?.id === id;
    const entfernt = this.verwaltung.loeschen(id, loescheDatei);
    const treiber = this.treiber.get(entfernt.db_datei);
    if (treiber) {
      treiber.close();
      this.treiber.delete(entfernt.db_datei);
    }
    if (warAktiv) {
      const rest = this.verwaltung.profile()[0]!;
      this.setzeAktiv(rest);
      this.bereiteProfilDbVor(rest);
    }
    this.schliesseInaktiveTreiber();
    return entfernt;
  }

  /**
   * Wochenansicht-Lader fuer das AKTIVE Profil (Screen-Hook speist ihn ein).
   * FA-852/FA-800: der Treiber wird bei JEDEM Aufruf frisch aufgeloest -
   * ein vor einem Profilwechsel erzeugter Lader folgt dem neuen aktiven
   * Profil statt still weiter die alte Profil-DB zu lesen.
   */
  wochenansichtLader(): WochenansichtLader {
    return (von, bis, filter) =>
      new ActivityRepository(this.treiberFuer(this.aktivesProfil)).wochenansicht(von, bis, filter);
  }

  /**
   * Kategorie-Lader fuer die Filter-Chips (FA-214): liest bei JEDEM Aufruf
   * frisch aus der DB des aktiven Profils (Profilwechsel sichtbar, keine
   * veraltete Kopie im Cache).
   */
  kategorieLader(): () => KategorieZeile[] {
    return () => new KategorieDao(this.treiberFuer(this.aktivesProfil)).liste();
  }

  /** Kochen-Planung (FA-300) auf der DB des aktiven Profils. */
  kochenPlanung(): KochenPlanung {
    return new KochenPlanung(this.treiberFuer(this.aktivesProfil));
  }

  /**
   * Mangel-Prognose (FA-613/614) auf der DB des aktiven Profils - neue
   * Instanz je Aufruf (frische Treiber-Aufloesung wie kochenPlanung).
   */
  mangelPrognose(): MangelPrognose {
    return new MangelPrognose(this.treiberFuer(this.aktivesProfil));
  }

  /**
   * Naehrwert-Detailansicht (FA-325) auf der DB des aktiven Profils - neue
   * Instanz je Aufruf (frische Treiber-Aufloesung wie kochenPlanung).
   */
  naehrwertDetail(): NaehrwertDetail {
    return new NaehrwertDetail(this.treiberFuer(this.aktivesProfil));
  }

  /**
   * Bestand mit Naehrwerten pro Posten (FA-402) auf der DB des aktiven
   * Profils - Lader-Fabrik wie kategorieLader (frisch je Aufruf, FA-852).
   */
  bestandLader(): () => BestandPostenDetail[] {
    const db = this.treiberFuer(this.aktivesProfil);
    return () => new BestandNaehrwerte(db).liste(heuteIso());
  }

  /**
   * "Verwende was da ist"-Vorschlaege (FA-405) auf der DB des aktiven
   * Profils - Lader-Fabrik wie bestandLader (frisch je Aufruf, FA-852).
   */
  verbrauchsLader(): () => VerbrauchsVorschlag[] {
    const db = this.treiberFuer(this.aktivesProfil);
    return () => new VerbrauchsVorschlaege(db).vorschlaege(heuteIso());
  }

  /**
   * Treiber der aktiven Profil-DB fuer Screens, die den DbDriver direkt
   * brauchen (z. B. Rezept-Anlegen FA-301). FA-800-sicher: je Aufruf frisch
   * aufgeloest (Profilwechsel folgt sofort).
   */
  profilTreiber(): DbDriver {
    return this.treiberFuer(this.aktivesProfil);
  }

  /** Treiber der app.db (Einwilligungen FA-507, Profil-Verwaltung). */
  appTreiber(): DbDriver {
    return this.app;
  }

  /** Rezeptbuch-Kern (FA-360..363) auf der DB des aktiven Profils. */
  rezeptbuch(): Rezeptbuch {
    return new Rezeptbuch(this.treiberFuer(this.aktivesProfil));
  }

  /**
   * Statistik-Kern (FA-600..603) auf der DB des aktiven Profils - neue
   * Instanz je Aufruf (frische Treiber-Aufloesung, FA-852/FA-800).
   */
  statistik(): Statistik {
    return new Statistik(this.treiberFuer(this.aktivesProfil));
  }

  /**
   * Energiebilanz (FA-611) auf der DB des aktiven Profils - neue Instanz je
   * Aufruf (frische Treiber-Aufloesung, FA-852/FA-800).
   */
  energiebilanz(): EnergieBilanz {
    return new EnergieBilanz(this.treiberFuer(this.aktivesProfil));
  }

  /**
   * Profildaten (FA-101/102) des aktiven Profils - neue Instanz je Aufruf
   * (frische Treiber-Aufloesung, FA-852/FA-800).
   */
  profilDaten(): ProfilDaten {
    const aktiv = this.aktivesProfil;
    return new ProfilDaten(this.treiberFuer(aktiv), aktiv.id, aktiv.name);
  }

  /** FA-208/209: Vorlagen-Verwaltung (CRUD) auf der DB des aktiven Profils. */
  vorlagen(): VorlagenVerwaltung {
    const aktiv = this.aktivesProfil;
    return new VorlagenVerwaltung(this.treiberFuer(aktiv));
  }

  /** FA-001-Rest: Kategorien-Verwaltung (CRUD) auf der DB des aktiven Profils. */
  kategorienVerwaltung(): KategorieVerwaltung {
    const aktiv = this.aktivesProfil;
    return new KategorieVerwaltung(this.treiberFuer(aktiv));
  }

  /** FA-001-Rest: Zutaten-Verwaltung (Liste + Pflege) auf der DB des aktiven Profils. */
  zutatenVerwaltung(): ZutatenVerwaltung {
    const aktiv = this.aktivesProfil;
    return new ZutatenVerwaltung(this.treiberFuer(aktiv));
  }

  /**
   * FA-106/TC-I18N: App-Sprache liegt profilunabhaengig in app_settings
   * ('sprache'); ohne Eintrag/unbekannter Wert -> dokumentierter Default de.
   */
  spracheLaden(): Sprache {
    const wert = this.app
      .all<{ wert: string }>('SELECT wert FROM app_settings WHERE schluessel = ?', [
        SPRACHE_SCHLUESSEL,
      ])
      .at(0)?.wert;
    return (SPRACHEN as readonly string[]).includes(wert ?? '')
      ? (wert as Sprache)
      : STANDARD_SPRACHE;
  }

  /** FA-106: Sprachwahl persistieren (Laufzeit-Wechsel macht die I18n-Instanz). */
  spracheSetzen(sprache: Sprache): void {
    this.app.run(
      'INSERT INTO app_settings (schluessel, wert) VALUES (?, ?) '
        + 'ON CONFLICT(schluessel) DO UPDATE SET wert = excluded.wert',
      [SPRACHE_SCHLUESSEL, sprache],
    );
  }

  /**
   * Einkaufsplanung (FA-406/407) auf der DB des aktiven Profils - neue
   * Instanz je Aufruf (frische Treiber-Aufloesung, FA-852/FA-800).
   */
  einkaufsplanung(): Einkaufsplanung {
    return new Einkaufsplanung(this.treiberFuer(this.aktivesProfil));
  }

  /**
   * Suche-ViewModel (FA-501..507): Einwilligungen (FA-507) liegen in app.db,
   * der Commit (FA-503) schreibt in die DB des AKTIVEN Profils - der Treiber
   * wird je Aufruf frisch aufgeloest (FA-852/FA-800). Der BackendClient kommt
   * vom App-Start; null = ohne Backend (FA-800-Hinweis im Suche-Screen).
   */
  suche(client: BackendClient | null): SucheViewModel {
    return new SucheViewModel(client, this.app, () => this.treiberFuer(this.aktivesProfil));
  }

  /**
   * DGE-Referenz des aktiven Profils (FA-601/FA-852): Geschlecht und
   * Geburtsdatum kommen aus der Profil-DB, die Altersgruppe wird daraus
   * abgeleitet (alterVonGeburtsdatum -> altersgruppeVonAlter). Ohne
   * Profil-Zeile bzw. mit unlesbarem Datum gilt weiter die Seed-Gruppe
   * '25-51' als dokumentierter Anzeige-Default (Profil-Settings mit
   * Geburtsdatum folgen; fehlende Referenzzeilen anderer Gruppen bleiben
   * kenntliche FA-800-Hinweise im Screen, TC-DGE-02 - kein stiller
   * Fallback innerhalb der Referenz-Ermittlung).
   */
  dgeReferenz(): DgeReferenz {
    const zeile = this.treiberFuer(this.aktivesProfil).all<{
      geburtsdatum: string;
      geschlecht: string;
    }>('SELECT geburtsdatum, geschlecht FROM profile LIMIT 1')[0];
    const geschlecht =
      zeile?.geschlecht === 'maennlich' || zeile?.geschlecht === 'weiblich' ? zeile.geschlecht : 'divers';
    const alter = zeile?.geburtsdatum ? alterVonGeburtsdatum(zeile.geburtsdatum) : -1;
    return { altersgruppe: alter >= 0 ? altersgruppeVonAlter(alter) : '25-51', geschlecht };
  }

  /** ID der Kochen/Rezepte-Kategorie (FA-210); null falls sie fehlt (FA-800-Hinweis im Screen). */
  kochenKategorieId(): number | null {
    return (
      this.treiberFuer(this.aktivesProfil)
        .all<{ id: number }>("SELECT id FROM category WHERE name = 'Kochen/Rezepte'")[0]?.id ?? null
    );
  }

  /** Alle Profil-Treiber schliessen (app.db bleibt offen). */
  schliessen(): void {
    for (const treiber of this.treiber.values()) treiber.close();
    this.treiber.clear();
  }

  /**
   * Versionsbewusst migrieren (FA-850, Lerning TC-DBC-02): nur Schritte NEUER
   * als die gespeicherte schema_version einspielen; ohne db_meta gilt die
   * Datei als frisch. Seeds sind separat idempotent (INSERT OR IGNORE).
   */
  private migriereTreiber(treiber: DbDriver, schritte: MigrationStep[]): void {
    let aktuelle: string | null = null;
    try {
      aktuelle =
        treiber.all<{ wert: string }>(
          "SELECT wert FROM db_meta WHERE schluessel = 'schema_version'",
        )[0]?.wert ?? null;
    } catch {
      aktuelle = null; // db_meta existiert noch nicht -> frische Datei
    }
    const stand = aktuelle; // const-Kopie: Narrowing gilt auch in der Callback-Closure
    if (stand === schemaVersionOf(schritte)) return;
    const abIndex = stand == null ? 0 : schritte.findIndex((s) => s.name.startsWith(stand)) + 1;
    applyMigrations(treiber, schritte.slice(abIndex));
  }

  private setzeAktiv(profil: ProfilEintrag): void {
    this.aktivesProfilWert = profil;
    this.app.run(
      'INSERT INTO app_settings (schluessel, wert) VALUES (?, ?) ' +
        'ON CONFLICT(schluessel) DO UPDATE SET wert = excluded.wert',
      [AKTIV_PROFIL_SCHLUESSEL, profil.id],
    );
  }

  private treiberFuer(profil: ProfilEintrag): DbDriver {
    let treiber = this.treiber.get(profil.db_datei);
    if (!treiber) {
      treiber = this.optionen.oeffneProfilDb(profil.db_datei);
      this.treiber.set(profil.db_datei, treiber);
    }
    return treiber;
  }

  /** Migrationen + Seeds je Profil-DB; liefert FA-800-Hinweis bei Seed-Luecken. */
  private bereiteProfilDbVor(profil: ProfilEintrag): string | null {
    const treiber = this.treiberFuer(profil);
    this.migriereTreiber(treiber, MIGRATIONEN_PROFILE_BUNDLE);
    if (this.optionen.seeden !== false) {
      applySeeds(treiber, SEED_PROFILE_BUNDLE, SEED_VERSION);
    }
    const stand = seedStand(treiber);
    return stand.vollstaendig ? null : stand.hinweis;
  }
}

