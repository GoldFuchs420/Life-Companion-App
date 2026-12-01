/**
 * LifeCompanion - App-Einstieg (Expo/React Native, MVVM): live verdrahtete
 * Wochenansicht (FA-202/204). Die Datenquelle (src/app/Datenquelle) oeffnet
 * app.db mit dem Migrations-/Seed-Bundle (ohne node:fs), bereitet das aktive
 * Profil vor und liefert Wochenansicht-/Kategorie-Lader. Der Profil-Wechsel
 * (FA-852) laeuft ueber die Datenquelle; danach werden die Lader neu erzeugt
 * (neue Identitaet -> ViewModel/Modell werden frisch berechnet). FA-800: bis
 * zur fertigen Initialisierung (oder bei Fehler) liefert der Lader einen
 * strukturierten Fehler - der Screen zeigt dann einen Hinweis statt
 * abzuestuerzen.
 */
import { useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { openDatabaseAsync, openDatabaseSync } from 'expo-sqlite';
import * as FileSystem from 'expo-file-system';
import { ExpoDriver } from './src/core/db/expoDriver';
import { Datenquelle } from './src/app/Datenquelle';
import type { ProfilEintrag } from './src/core/db/ProfilVerwaltung';
import type {
  ProfilAenderung,
  ProfilDatenZeile,
} from './src/core/db/ProfilDaten';
import WochenansichtScreen from './src/view/wochenansicht/WochenansichtScreen';
import KochenScreen from './src/view/kochen/KochenScreen';
import MangelScreen from './src/view/mangel/MangelScreen';
import RezeptbuchScreen from './src/view/rezeptbuch/RezeptbuchScreen';
import StatistikScreen from './src/view/statistik/StatistikScreen';
import NaehrwertDetailScreen from './src/view/details/NaehrwertDetailScreen';
import BestandScreen from './src/view/bestand/BestandScreen';
import EinkaufsplanungScreen from './src/view/einkauf/EinkaufsplanungScreen';
import RezeptAnlegenScreen from './src/view/rezept/RezeptAnlegenScreen';
import SucheScreen from './src/view/suche/SucheScreen';
import { TabIcon, type TabBereich } from './src/view/design/TabIcon';
import { FARBEN, TOUCH_TARGET_MIN } from './src/view/design/Tokens';
import type { BackendClient } from './src/backend/client/BackendClient';
import { verbindeBackend } from './src/app/BackendVerdrahtung';
import type { SucheViewModel } from './src/view/suche/SucheViewModel';
import type { RezeptEntwurfAusDraft } from './src/core/suche/RezeptSuche';
import { I18n, type Sprache } from './src/core/i18n/I18n';
import type { VorlageEntwurf, VorlageZeile } from './src/core/vorlage/VorlagenVerwaltung';
import EinstellungenScreen from './src/view/einstellungen/EinstellungenScreen';
import VerwaltungScreen from './src/view/verwaltung/VerwaltungScreen';
import type { KochenPlanung } from './src/core/kochen/KochenPlanung';
import type { MangelPrognose } from './src/core/nutrition/MangelPrognose';
import type { Rezeptbuch } from './src/core/rezeptbuch/Rezeptbuch';
import type { Statistik } from './src/core/statistik/Statistik';
import type { NaehrwertDetail } from './src/core/nutrition/NaehrwertDetail';
import type { BestandPostenDetail } from './src/core/stock/BestandNaehrwerte';
import type { VerbrauchsVorschlag } from './src/core/stock/VerbrauchsVorschlaege';
import type { Einkaufsplanung } from './src/core/einkauf/Einkaufsplanung';
import type { DbDriver } from './src/core/db/driver';
import type { DgeReferenz } from './src/core/nutrition/DgeComparator';
import type { WochenansichtLader } from './src/view/wochenansicht/WochenansichtViewModel';
import type { KategorieZeile } from './src/core/dao/KategorieDao';
import type { RecurrenceInput } from './src/core/dao/ActivityDao';
import { AktivitaetAnlegen } from './src/core/aktivitaet/AktivitaetAnlegen';
import { AktivitaetBearbeiten, type AktivitaetDetails } from './src/core/aktivitaet/AktivitaetBearbeiten';

// Bis die Datenquelle bereit ist: strukturierter Fehler -> FA-800-Hinweis im Screen.
function nochNichtBereit(): WochenansichtLader {
  return () => {
    throw new Error('Datenquelle wird initialisiert ...');
  };
}

export default function App() {
  // null = Initialisierung laeuft; der Screen bekommt dann einen FA-800-Hinweis-Lader.
  const [lader, setLader] = useState<WochenansichtLader | null>(null);
  const [kategorieLader, setKategorieLader] = useState<(() => KategorieZeile[]) | null>(null);
  const [profilListe, setProfilListe] = useState<ProfilEintrag[]>([]);
  const [screen, setScreen] = useState<
    | 'woche'
    | 'kochen'
    | 'mangel'
    | 'rezeptbuch'
    | 'rezepte'
    | 'suche'
    | 'statistik'
    | 'einkauf'
    | 'details'
    | 'bestand'
    | 'einstellungen'
    | 'verwaltung'
  >('woche');
  // FA-106: Sprachwechsel zur Laufzeit -> Re-Render der beschrifteten Screens.
  const [, setSpracheTick] = useState(0);
  const [kochenPlanung, setKochenPlanung] = useState<KochenPlanung | null>(null);
  const [kochenKategorie, setKochenKategorie] = useState<number | null>(null);
  const [mangelPrognose, setMangelPrognose] = useState<MangelPrognose | null>(null);
  const [dgeReferenz, setDgeReferenz] = useState<DgeReferenz | null>(null);
  const [rezeptbuch, setRezeptbuch] = useState<Rezeptbuch | null>(null);
  const [statistik, setStatistik] = useState<Statistik | null>(null);
  const [naehrwertDetail, setNaehrwertDetail] = useState<NaehrwertDetail | null>(null);
  const [bestandLader, setBestandLader] = useState<(() => BestandPostenDetail[]) | null>(null);
  const [verwendeLader, setVerwendeLader] = useState<(() => VerbrauchsVorschlag[]) | null>(null);
  const [einkaufsplanung, setEinkaufsplanung] = useState<Einkaufsplanung | null>(null);
  const [profilTreiber, setProfilTreiber] = useState<DbDriver | null>(null);
  const [sucheViewModel, setSucheViewModel] = useState<SucheViewModel | null>(null);
  const [appTreiber, setAppTreiber] = useState<DbDriver | null>(null);
  // E7/FA-503: Rezept-Entwurf aus der Suche -> Vorbelegung der Rezept-Maske.
  const [rezeptVorbelegung, setRezeptVorbelegung] = useState<RezeptEntwurfAusDraft | null>(null);
  // Ein Versuch je Suchklick (FA-506-Retry macht der Nutzer durch erneutes Suchen).
  // nodejs-mobile (FA-500/505/506): der Client entsteht erst aus dem Start-Signal
  // des Embedded-Node; null = App laeuft ohne externe Suche weiter (FA-800).
  const [backendClient, setBackendClient] = useState<BackendClient | null>(null);
  const i18n = useMemo(() => new I18n(), []);
  const [aktivesProfil, setAktivesProfil] = useState<ProfilEintrag | null>(null);
  const [quelle, setQuelle] = useState<Datenquelle | null>(null);

  useEffect(() => {
    let abgebrochen = false;
    (async () => {
      try {
        const appSqlite = await openDatabaseAsync('app.db');
        const basis = FileSystem.documentDirectory ?? '';
        const neueQuelle = new Datenquelle(ExpoDriver.from(appSqlite), {
          oeffneProfilDb: (pfad) => ExpoDriver.from(openDatabaseSync(basis + pfad)),
          profilDatei: (id) => `profil-${id}.db`,
        });
        const ergebnis = neueQuelle.initialisieren();
        if (ergebnis.seedHinweis) {
          console.warn(ergebnis.seedHinweis); // FA-800: Hinweis, kein Absturz
        }
        if (!abgebrochen) {
          setQuelle(neueQuelle);
          setLader(() => neueQuelle.wochenansichtLader());
          setKategorieLader(() => neueQuelle.kategorieLader());
          setProfilListe(neueQuelle.profilListe());
          setAktivesProfil(ergebnis.aktivesProfil);
          setKochenPlanung(neueQuelle.kochenPlanung());
          setKochenKategorie(neueQuelle.kochenKategorieId());
          setMangelPrognose(neueQuelle.mangelPrognose());
          setDgeReferenz(neueQuelle.dgeReferenz());
          setRezeptbuch(neueQuelle.rezeptbuch());
          setStatistik(neueQuelle.statistik());
          setNaehrwertDetail(neueQuelle.naehrwertDetail());
          setBestandLader(() => neueQuelle.bestandLader());
          setVerwendeLader(() => neueQuelle.verbrauchsLader());
          setEinkaufsplanung(neueQuelle.einkaufsplanung());
          setProfilTreiber(neueQuelle.profilTreiber());
          // nodejs-mobile-Verdrahtung (FA-500/505/506, P1): Start-Signal des
          // Embedded-Node holen, FA-506-Handshake fahren; jeder Fehler ist
          // kenntlich - die Suche zeigt ihren FA-800-Hinweis (app_ohne_backend).
          const verdrahtung = await verbindeBackend();
          if (verdrahtung.hinweis) {
            console.warn('Backend nicht verbunden:', verdrahtung.hinweis); // FA-800
          }
          if (!abgebrochen) {
            setBackendClient(verdrahtung.client);
          }
          setSucheViewModel(neueQuelle.suche(verdrahtung.client));
          setAppTreiber(neueQuelle.appTreiber());
        }
      } catch (e) {
        // FA-800: App bleibt im Hinweis-Betrieb (Wochenansicht zeigt den Text).
        console.warn('Datenquelle nicht bereit:', e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      abgebrochen = true;
    };
  }, []);

  // FA-852/FA-800: Profilwechsel ueber die Datenquelle; Lader neu erzeugen
  // (neue Identitaet), damit ViewModel/Hook die neue Profil-DB lesen.
  function profilWechseln(id: string): void {
    if (!quelle) return;
    try {
      const ziel = quelle.wechseln(id);
      setAktivesProfil(ziel);
      setLader(() => quelle.wochenansichtLader());
      setKategorieLader(() => quelle.kategorieLader());
      setProfilListe(quelle.profilListe());
      // FA-601/FA-852: die DGE-Referenz ist profilbezogen (Altersgruppe aus
      // dem Geburtsdatum) und muss beim Wechsel mitziehen.
      setDgeReferenz(quelle.dgeReferenz());
      // FA-851/TC-DBC-10: der alte Profil-Treiber wird beim Wechsel
      // geschlossen - der Rezept-Anlegen-Screen braucht die NEUE Verbindung.
      setProfilTreiber(quelle.profilTreiber());
      setNaehrwertDetail(quelle.naehrwertDetail());
      setBestandLader(() => quelle.bestandLader());
      setVerwendeLader(() => quelle.verbrauchsLader());
    } catch (e) {
      // FA-800: Unbekannte Profil-ID -> Hinweis statt Absturz (Chip bleibt aktiv).
      console.warn('Profilwechsel nicht moeglich:', e instanceof Error ? e.message : String(e));
    }
  }

  // FA-100: Umbenennen aendert NUR den Namen in der Registry (ID/DB-Datei/
  // Daten bleiben unberuehrt); bei Umbenennen des aktiven Profils zieht
  // der Chip-Text mit. Fehler-Text -> Dialog im Screen bleibt offen (FA-800).
  function profilUmbenennen(id: string, neuerName: string): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      const aktualisiert = quelle.benenneProfilUm(id, neuerName);
      setProfilListe(quelle.profilListe());
      if (aktualisiert.id === aktivesProfil?.id) {
        setAktivesProfil(aktualisiert);
      }
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  // FA-101/102: Profildaten des aktiven Profils laden (FA-800: null bei
  // fehlender Zeile); nach dem Speichern zieht die DGE-Referenz sofort nach.
  function profilDatenLader(): ProfilDatenZeile | null {
    if (!quelle) return null;
    try {
      return quelle.profilDaten().lade();
    } catch {
      return null;
    }
  }

  // FA-106: Sprache wechseln (I18n-Instanz + Persistenz in app_settings).
  function spracheWechseln(s: Sprache): void {
    i18n.setSprache(s);
    try {
      quelle?.spracheSetzen(s);
    } catch {
      // FA-800: Laufzeit-Wechsel wirkt trotzdem, Persistenz folgt spaeter.
    }
    setSpracheTick((t) => t + 1);
  }

  function waehrungLaden(): string | null {
    if (!quelle) return null;
    try {
      return quelle.profilDaten().lade()?.waehrung ?? null;
    } catch {
      return null;
    }
  }

  // FA-106: Waehrung nur aendern, wenn das Profil bereits Daten hat (FA-800).
  function waehrungSpeichern(w: string): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      const ok = quelle.profilDaten().setzeWaehrung(w);
      return ok ? null : i18n.t('einstellung_profil_erst');
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  // FA-208: Vorlagen-Liste fuer Verwaltung + "Aus Vorlage"-Chips (frisch je Aufruf, FA-852).
  function vorlagenLader(): VorlageZeile[] {
    if (!quelle) return [];
    try {
      return quelle.vorlagen().liste();
    } catch {
      return []; // FA-800: leere Liste statt Absturz
    }
  }

  // FA-208: speichert eine Vorlage (anlegen oder aendern); FA-800-Hinweis oder null.
  function vorlageSpeichern(id: number | null, entwurf: VorlageEntwurf): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      if (id == null) quelle.vorlagen().anlegen(entwurf);
      else quelle.vorlagen().aendern(id, entwurf);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  // FA-208/801: loescht eine Vorlage; in Benutzung -> kenntlicher FA-800-Hinweis.
  function vorlageLoeschen(id: number): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      quelle.vorlagen().loeschen(id);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  function profilSpeichern(a: ProfilAenderung): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      quelle.profilDaten().speichere(a);
      // FA-601/FA-611: Altersgruppe/Energiebilanz folgen den Profildaten.
      setDgeReferenz(quelle.dgeReferenz());
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  // FA-105: Loeschen passiert erst NACH Bestaetigungsdialog im Screen.
  // Loescht die Datei, faengt das aktive Loch mit dem ersten Rest-Profil
  // auf und erzeugt alle Lader neu (wie profilWechseln).
  function profilLoeschen(id: string): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      const basis = FileSystem.documentDirectory ?? '';
      quelle.loeschen(id, (pfad) => {
        FileSystem.deleteAsync(basis + pfad, { idempotent: true }).catch(() => undefined);
      });
      setProfilListe(quelle.profilListe());
      setAktivesProfil(quelle.aktivesProfil);
      setLader(() => quelle.wochenansichtLader());
      setKategorieLader(() => quelle.kategorieLader());
      setDgeReferenz(quelle.dgeReferenz());
      setProfilTreiber(quelle.profilTreiber());
      setNaehrwertDetail(quelle.naehrwertDetail());
      setBestandLader(() => quelle.bestandLader());
      setVerwendeLader(() => quelle.verbrauchsLader());
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  // FA-205: einfache Einzel-Aktivitaet aus der angetippten Tageszelle.
  // Validierung im Kern (AktivitaetAnlegen); nach Erfolg frisch nachladen.
  function aktivitaetErstellen(entwurf: {
    titel: string;
    start: string;
    ende: string;
    kategorie_id: number;
    /** FA-207-UI: optionale Regeln (FA-207a-d, kombinierbar). */
    wiederholungen?: RecurrenceInput[];
  }): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      new AktivitaetAnlegen(quelle.profilTreiber()).anlegen(entwurf);
      setLader(() => quelle.wochenansichtLader());
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  // FA-212: Serie NUR als Ganzes bearbeiten (Basisfelder + komplette
  // Regelmenge ersetzt, transaktionell); nach Erfolg frisch nachladen.
  function aktivitaetBearbeiten(
    id: string,
    aenderung: {
      titel: string;
      start: string;
      ende: string;
      kategorie_id: number;
      prioritaet?: 'beschaeftigt' | 'abwesend' | 'verfuegbar';
      beschreibung?: string | null;
      wiederholungen: Parameters<AktivitaetBearbeiten['bearbeiten']>[1]['wiederholungen'];
    },
  ): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      new AktivitaetBearbeiten(quelle.profilTreiber()).bearbeiten(id, aenderung);
      setLader(() => quelle.wochenansichtLader());
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  // FA-212: Serie als Ganzes loeschen (inkl. Regeln + calendar_sync-Mapping).
  function aktivitaetLoeschen(id: string): string | null {
    if (!quelle) return 'Datenquelle nicht bereit (FA-800)';
    try {
      new AktivitaetBearbeiten(quelle.profilTreiber()).loeschen(id);
      setLader(() => quelle.wochenansichtLader());
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  // FA-212: Vorbefuellung des Bearbeiten-Dialogs (Serie als Ganzes).
  function aktivitaetDetails(id: string): AktivitaetDetails | null {
    if (!quelle) return null;
    try {
      return new AktivitaetBearbeiten(quelle.profilTreiber()).details(id);
    } catch {
      return null; // FA-800: leerer Dialog statt Absturz
    }
  }

  return (
    <>
      <View style={styles.kopf}>
        {(['woche', 'kochen', 'mangel', 'rezeptbuch', 'rezepte', 'suche', 'statistik', 'einkauf', 'details', 'bestand', 'einstellungen', 'verwaltung'] as const).map((b) => (
          <TouchableOpacity
            key={b}
            testID={`tab-${b}`}
            style={[styles.tab, screen === b && styles.tabAktiv]}
            onPress={() => setScreen(b)}
            accessibilityRole="tab"
            accessibilityState={{ selected: screen === b }}
            accessibilityLabel={i18n.t(b)}
          >
            <TabIcon bereich={b as TabBereich} aktiv={screen === b} />
            <Text style={[styles.tabText, screen === b && styles.tabTextAktiv]}>{i18n.t(b)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {screen === 'woche' ? (
        <WochenansichtScreen
          lader={lader ?? nochNichtBereit()}
          kategorieLader={kategorieLader ?? undefined}
          profilListe={profilListe.length > 0 ? profilListe : undefined}
          aktivesProfil={aktivesProfil ?? undefined}
          profilWechseln={quelle ? profilWechseln : undefined}
          profilUmbenennen={quelle ? profilUmbenennen : undefined}
          profilLoeschen={quelle ? profilLoeschen : undefined}
          profilDatenLader={quelle ? profilDatenLader : undefined}
          profilSpeichern={quelle ? profilSpeichern : undefined}
          vorlagenLader={quelle ? vorlagenLader : undefined}
          vorlageSpeichern={quelle ? vorlageSpeichern : undefined}
          vorlageLoeschen={quelle ? vorlageLoeschen : undefined}
          aktivitaetErstellen={quelle ? aktivitaetErstellen : undefined}
          aktivitaetBearbeiten={quelle ? aktivitaetBearbeiten : undefined}
          aktivitaetLoeschen={quelle ? aktivitaetLoeschen : undefined}
          aktivitaetDetails={quelle ? aktivitaetDetails : undefined}
        />
      ) : screen === 'kochen' ? (
        kochenPlanung ? (
          <KochenScreen
            planung={kochenPlanung}
            kategorieId={kochenKategorie}
            onFertig={() => setScreen('woche')}
            i18n={i18n}
          />
        ) : (
          <KochenHinweis />
        )
      ) : screen === 'mangel' ? (
        mangelPrognose && dgeReferenz ? (
          <MangelScreen
            prognose={mangelPrognose}
            referenz={dgeReferenz}
            kategorieId={kochenKategorie}
            i18n={i18n}
          />
        ) : (
          <MangelHinweis />
        )
      ) : screen === 'rezeptbuch' ? (
        rezeptbuch ? (
          <RezeptbuchScreen
            rezeptbuch={rezeptbuch}
            referenz={dgeReferenz}
            mangelPrognose={mangelPrognose}
            kategorieId={kochenKategorie}
            i18n={i18n}
          />
        ) : (
          <RezeptbuchHinweis />
        )
      ) : screen === 'rezepte' ? (
        profilTreiber ? (
          <RezeptAnlegenScreen db={profilTreiber} vorbelegung={rezeptVorbelegung} i18n={i18n} />
        ) : (
          <RezeptbuchHinweis />
        )
      ) : screen === 'statistik' ? (
        statistik && dgeReferenz ? (
          <StatistikScreen
            statistik={statistik}
            referenz={dgeReferenz}
            i18n={i18n}
            kategorieLader={kategorieLader ?? undefined}
          />
        ) : (
          <RezeptbuchHinweis />
        )
      ) : screen === 'details' ? (
        naehrwertDetail ? (
          <NaehrwertDetailScreen detail={naehrwertDetail} i18n={i18n} />
        ) : (
          <RezeptbuchHinweis />
        )
      ) : screen === 'bestand' ? (
        <BestandScreen lader={bestandLader ?? undefined} verwendeLader={verwendeLader ?? undefined} i18n={i18n} />
      ) : screen === 'einstellungen' ? (
        <EinstellungenScreen
          i18n={i18n}
          aktiveSprache={i18n.sprache}
          onSprache={spracheWechseln}
          waehrungLader={waehrungLaden}
          waehrungSpeichern={waehrungSpeichern}
        />
      ) : screen === 'einkauf' ? (
        einkaufsplanung ? (
          <EinkaufsplanungScreen planung={einkaufsplanung} i18n={i18n} />
        ) : (
          <RezeptbuchHinweis />
        )
      ) : screen === 'suche' ? (
        sucheViewModel && appTreiber ? (
          <SucheScreen
            client={backendClient}
            appDb={appTreiber}
            profilDb={() => quelle!.profilTreiber()}
            onRezeptEntwurf={(entwurf) => {
              setRezeptVorbelegung(entwurf);
              setScreen('rezepte');
            }}
            i18n={i18n}
          />
        ) : (
          <RezeptbuchHinweis />
        )
      ) : screen === 'verwaltung' ? (
        <VerwaltungScreen
          kategorienLader={quelle ? () => quelle.kategorienVerwaltung() : undefined}
          zutatenLader={quelle ? () => quelle.zutatenVerwaltung() : undefined}
          i18n={i18n}
        />
      ) : (
        <RezeptbuchHinweis />
      )}
      <StatusBar style="auto" />
    </>
  );
}

// FA-800: Rezeptbuch-Screen erst nutzbar, wenn die Datenquelle bereit ist.
function RezeptbuchHinweis() {
  return (
    <View style={styles.hinweisBlock}>
      <Text style={styles.hinweisText}>
        Rezeptbuch wird initialisiert (FA-800) - bitte kurz warten.
      </Text>
    </View>
  );
}

// FA-800: Mangel-Screen erst nutzbar, wenn die Datenquelle bereit ist.
function MangelHinweis() {
  return (
    <View style={styles.hinweisBlock}>
      <Text style={styles.hinweisText}>
        Mangel-Prognose wird initialisiert (FA-800) - bitte kurz warten.
      </Text>
    </View>
  );
}

// FA-800: Kochen-Screen erst nutzbar, wenn die Datenquelle bereit ist.
function KochenHinweis() {
  return (
    <View style={styles.hinweisBlock}>
      <Text style={styles.hinweisText}>
        Kochen-Planung wird initialisiert (FA-800) - bitte kurz warten.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  kopf: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: FARBEN.hintergrund,
    paddingHorizontal: 12,
    paddingTop: 40,
    gap: 8,
  },
  // FA-903-Grundlage: Touch-Ziele mindestens 48 dp
  tab: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: FARBEN.rahmen,
    paddingVertical: 6,
    paddingHorizontal: 12,
    minHeight: TOUCH_TARGET_MIN,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabAktiv: { borderColor: FARBEN.akzent, backgroundColor: '#1B2E1B' },
  tabText: { color: FARBEN.textSekundaer, fontSize: 13 },
  tabTextAktiv: { color: FARBEN.text, fontWeight: '700' },
  hinweisBlock: { flex: 1, backgroundColor: FARBEN.hintergrund, padding: 24 },
  hinweisText: { color: FARBEN.warnung },
});
