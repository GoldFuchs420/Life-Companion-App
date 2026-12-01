/**
 * WochenansichtScreen - erster echter App-Screen (FA-202/204/214,
 * TC-UI-09-Vorbereitung). Duenne View ueber useWochenansicht (MVVM):
 * KW-Ueberschrift mit Pfeil-Navigation, 7 Tage Mo-So, Instanzen mit
 * Uhrzeit/Titel; FA-214: Kategorie-Filter-Chips - gefilterte Instanzen
 * werden ausgegraut statt entfernt und zaehlen in den Summen weiter;
 * FA-211/TC-OVR-02: 'beschaeftigt'-Konflikte rot markiert; FA-800:
 * Lade-/Kategorie-Fehler als Hinweis bzw. leere Chip-Leiste statt Absturz.
 */
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { KalenderInstanz } from '../../core/activity/ActivityRepository';
import type { KategorieZeile } from '../../core/dao/KategorieDao';
import type { ProfilEintrag } from '../../core/db/ProfilVerwaltung';
import { I18n } from '../../core/i18n/I18n';
import { useWochenansicht } from './useWochenansicht';
import type { WochenansichtLader } from './WochenansichtViewModel';

function uhrzeit(iso: string): string {
  return iso.slice(11, 16);
}

function instanzZeile(inst: KalenderInstanz) {
  return (
    <View
      key={`${inst.aktivitaet_id}-${inst.start}`}
      style={[styles.instanz, inst.konflikt_beschaeftigt && styles.konflikt, inst.gefiltert && styles.gefiltert]}
    >
      <Text style={styles.instanzZeit}>
        {uhrzeit(inst.start)}{'\u2013'}{uhrzeit(inst.ende)}
      </Text>
      <Text style={styles.instanzTitel}>{inst.titel}</Text>
      {inst.gefiltert ? <Text style={styles.filterHinweis}>gefiltert</Text> : null}
    </View>
  );
}

export default function WochenansichtScreen({
  lader,
  startFokus,
  kategorieLader,
  profilListe,
  aktivesProfil,
  profilWechseln,
  profilUmbenennen,
  profilLoeschen,
  aktivitaetErstellen,
}: {
  lader: WochenansichtLader;
  startFokus?: string;
  /** FA-214: Kategorien fuer die Filter-Chips; ohne Lader bleibt die Leiste leer. */
  kategorieLader?: () => KategorieZeile[];
  /** FA-852: Profil-Wechsel-Chips; ohne Liste bleibt die Leiste leer. */
  profilListe?: ProfilEintrag[];
  aktivesProfil?: ProfilEintrag;
  profilWechseln?: (id: string) => void;
  /** FA-100: benennt ein Profil um; liefert FA-800-Hinweis oder null bei Erfolg. */
  profilUmbenennen?: (id: string, neuerName: string) => string | null;
  /** FA-105: loescht ein Profil NACH Bestaetigung; liefert FA-800-Hinweis oder null. */
  profilLoeschen?: (id: string) => string | null;
  /** FA-205: legt die Aktivitaet aus der Tageszelle an; liefert FA-800-Hinweis oder null. */
  aktivitaetErstellen?: (entwurf: { titel: string; start: string; ende: string; kategorie_id: number }) => string | null;
}) {
  const {
    modell,
    hinweis,
    vorherigeWoche,
    naechsteWoche,
    setzeKategorieFilter,
    aktiveKategorieId,
  } = useWochenansicht(lader, startFokus);
  const i18n = useMemo(() => new I18n(), []);

  // FA-800: Kategorie-Fehler (z. B. DB-Problem) -> leere Chip-Leiste statt Absturz.
  const [kategorien, setKategorien] = useState<KategorieZeile[] | null>(null);
  if (kategorien === null && kategorieLader) {
    try {
      setKategorien(kategorieLader());
    } catch {
      setKategorien([]);
    }
  }
  const liste = kategorien ?? [];

  // FA-100: Umbenennen-Dialog (nur aktives Profil, Daten bleiben unberuehrt).
  const [renameZiel, setRenameZiel] = useState<ProfilEintrag | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renameHinweis, setRenameHinweis] = useState<string | null>(null);
  // FA-105: Loesch-Bestaetigung statt direktem Loeschen.
  const [loeschZiel, setLoeschZiel] = useState<ProfilEintrag | null>(null);
  const [loeschHinweis, setLoeschHinweis] = useState<string | null>(null);
  // FA-205: Neue-Ereignis-Maske, Datum kommt aus der angetippten Tageszelle.
  const [neuTag, setNeuTag] = useState<string | null>(null);
  const [neuTitel, setNeuTitel] = useState('');
  const [neuStart, setNeuStart] = useState('08:00');
  const [neuDauer, setNeuDauer] = useState('60');
  const [neuKategorie, setNeuKategorie] = useState<number | null>(null);
  const [neuHinweis, setNeuHinweis] = useState<string | null>(null);

  function renameSpeichern(): void {
    if (!renameZiel) return;
    const fehler = profilUmbenennen?.(renameZiel.id, renameName);
    if (fehler) {
      setRenameHinweis(fehler); // FA-800: Dialog bleibt offen, Entwurf erhalten
      return;
    }
    setRenameZiel(null);
    setRenameHinweis(null);
  }

  function loeschBestaetigen(): void {
    if (!loeschZiel) return;
    const fehler = profilLoeschen?.(loeschZiel.id);
    if (fehler) {
      setLoeschHinweis(fehler); // FA-800 (z. B. letztes Profil)
      return;
    }
    setLoeschZiel(null);
    setLoeschHinweis(null);
  }

  function neuOeffnen(datum: string): void {
    setNeuTag(datum);
    setNeuTitel('');
    setNeuStart('08:00');
    setNeuDauer('60');
    setNeuKategorie(liste[0]?.id ?? null);
    setNeuHinweis(null);
  }

  function neuSpeichern(): void {
    if (!neuTag) return;
    const dauer = Number.parseInt(neuDauer, 10);
    if (!Number.isFinite(dauer) || dauer <= 0) {
      setNeuHinweis(i18n.t('neu_hinweis_zeit'));
      return;
    }
    const startMin = Number.parseInt(neuStart.slice(0, 2), 10) * 60 + Number.parseInt(neuStart.slice(3, 5), 10);
    const ende = new Date(`${neuTag}T00:00:00.000Z`);
    ende.setUTCMinutes(startMin + dauer);
    const start = `${neuTag}T${neuStart}`;
    const endeIso = ende.toISOString().slice(0, 16);
    if (endeIso <= start) {
      setNeuHinweis(i18n.t('neu_hinweis_zeit'));
      return;
    }
    const fehler = aktivitaetErstellen?.({
      titel: neuTitel,
      start,
      ende: endeIso,
      kategorie_id: neuKategorie ?? 0,
    });
    if (fehler) {
      setNeuHinweis(i18n.t('neu_hinweis_leer')); // FA-800: Details kommen aus dem strukturierten Fehler
      return;
    }
    setNeuTag(null);
  }

  if (hinweis || !modell) {
    return (
      <View style={styles.root}>
        <Text style={styles.titel}>LifeCompanion</Text>
        <Text style={styles.hinweis} testID="woche-hinweis">{hinweis ?? ''}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.kopf}>
        <TouchableOpacity testID="woche-zurueck" onPress={vorherigeWoche} accessibilityLabel="Vorherige Woche">
          <Text style={styles.pfeil}>{'\u2039'}</Text>
        </TouchableOpacity>
        <Text style={styles.titel}>{modell.ueberschrift}</Text>
        <TouchableOpacity testID="woche-vor" onPress={naechsteWoche} accessibilityLabel="Naechste Woche">
          <Text style={styles.pfeil}>{'\u203a'}</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.bereich}>
        {modell.von} bis {modell.bis}
        {modell.konfliktAnzahl > 0 ? `  \u00b7  ${modell.konfliktAnzahl} Konflikt(e)` : ''}
      </Text>
      {profilListe && profilListe.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsLeiste}>
          {profilListe.map((p) => {
            const aktiv = aktivesProfil?.id === p.id;
            return (
              <TouchableOpacity
                key={p.id}
                testID={`profil-chip-${p.id}`}
                style={[styles.chip, aktiv && styles.chipAktiv]}
                onPress={() => profilWechseln?.(p.id)}
                accessibilityLabel={i18n.t('profil_wechseln')}
              >
                <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{p.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}
      {profilListe && profilListe.length > 0 && aktivesProfil ? (
        <View style={styles.verwaltung}>
          <TouchableOpacity
            testID="profil-umbenennen"
            style={styles.verwaltungsButton}
            onPress={() => {
              setRenameHinweis(null);
              setRenameName(aktivesProfil.name);
              setRenameZiel(aktivesProfil);
            }}
            accessibilityLabel={i18n.t('profil_umbenennen')}
          >
            <Text style={styles.verwaltungsText}>{i18n.t('profil_umbenennen')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="profil-loeschen"
            style={styles.verwaltungsButton}
            onPress={() => {
              setLoeschHinweis(null);
              setLoeschZiel(aktivesProfil);
            }}
            accessibilityLabel={i18n.t('profil_loeschen')}
          >
            <Text style={styles.verwaltungsText}>{i18n.t('profil_loeschen')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {liste.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsLeiste}>
          <TouchableOpacity
            testID="filter-chip-alle"
            style={[styles.chip, aktiveKategorieId == null && styles.chipAktiv]}
            onPress={() => setzeKategorieFilter(undefined)}
            accessibilityLabel={i18n.t('filter_alle')}
          >
            <Text style={[styles.chipText, aktiveKategorieId == null && styles.chipTextAktiv]}>
              {i18n.t('filter_alle')}
            </Text>
          </TouchableOpacity>
          {liste.map((k) => {
            const aktiv = aktiveKategorieId === k.id;
            return (
              <TouchableOpacity
                key={k.id}
                testID={`filter-chip-${k.id}`}
                style={[styles.chip, aktiv && styles.chipAktiv]}
                onPress={() => setzeKategorieFilter(aktiv ? undefined : k.id)}
                accessibilityLabel={`${i18n.t('filter_alle')}: ${k.name}`}
              >
                <View style={[styles.chipDot, { backgroundColor: k.farbe }]} />
                <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{k.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}
      <ScrollView>
        {modell.tage.map((tag) => (
          <View key={tag.datum} style={styles.tag}>
            <TouchableOpacity
              testID={`tag-zelle-${tag.datum}`}
              onPress={() => neuOeffnen(tag.datum)}
              accessibilityLabel={`${i18n.t('neu_ereignis')}: ${tag.datum}`}
            >
              <Text style={styles.tagKopf}>
                {tag.wochentagLabel} {tag.datum}
                {tag.summeMin > 0 ? `  \u00b7  ${tag.summeMin} min` : ''}
              </Text>
            </TouchableOpacity>
            {tag.instanzen.length === 0 ? <Text style={styles.leer}>-</Text> : tag.instanzen.map(instanzZeile)}
          </View>
        ))}
      </ScrollView>
      <Text style={styles.summe}>Gesamt: {modell.gesamtMin} min</Text>
      {renameZiel ? (
        <View style={styles.overlay}>
          <View style={styles.dialog} testID="profil-rename-dialog">
            <Text style={styles.dialogTitel}>{i18n.t('profil_umbenennen')}</Text>
            <TextInput
              testID="profil-rename-eingabe"
              style={styles.eingabe}
              value={renameName}
              onChangeText={setRenameName}
              placeholder={renameZiel.name}
              placeholderTextColor="#616161"
            />
            {renameHinweis ? <Text style={styles.fehlerText} testID="profil-rename-hinweis">{renameHinweis}</Text> : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity testID="profil-rename-speichern" style={styles.dialogButton} onPress={renameSpeichern}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_speichern')}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="profil-rename-abbrechen" style={styles.dialogButton} onPress={() => setRenameZiel(null)}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_abbrechen')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
      {loeschZiel ? (
        <View style={styles.overlay} testID="profil-loesch-dialog">
          <View style={styles.dialog}>
            <Text style={styles.dialogTitel}>{i18n.t('profil_loeschen')}</Text>
            <Text style={styles.dialogText}>
              {loeschZiel.name} {i18n.t('profil_loesch_frage')}
            </Text>
            {loeschHinweis ? <Text style={styles.fehlerText} testID="profil-loesch-hinweis">{loeschHinweis}</Text> : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity testID="profil-loesch-ja" style={styles.dialogButton} onPress={loeschBestaetigen}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_ja')}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="profil-loesch-nein" style={styles.dialogButton} onPress={() => setLoeschZiel(null)}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_nein')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
      {neuTag != null ? (
        <View style={styles.overlay} testID="neu-ereignis-dialog">
          <View style={styles.dialog}>
            <Text style={styles.dialogTitel}>
              {i18n.t('neu_ereignis')} {neuTag}
            </Text>
            <TextInput
              testID="neu-titel"
              style={styles.eingabe}
              value={neuTitel}
              onChangeText={setNeuTitel}
              placeholder={i18n.t('neu_titel')}
              placeholderTextColor="#616161"
            />
            <View style={styles.zeile}>
              <TextInput
                testID="neu-start"
                style={[styles.eingabe, styles.eingabeHalb]}
                value={neuStart}
                onChangeText={setNeuStart}
                placeholder={i18n.t('neu_start')}
                placeholderTextColor="#616161"
              />
              <TextInput
                testID="neu-dauer"
                style={[styles.eingabe, styles.eingabeHalb]}
                value={neuDauer}
                onChangeText={setNeuDauer}
                keyboardType="numeric"
                placeholder={i18n.t('neu_dauer')}
                placeholderTextColor="#616161"
              />
            </View>
            <View style={styles.zeile}>
              {liste.map((k) => {
                const aktiv = neuKategorie === k.id;
                return (
                  <TouchableOpacity
                    key={k.id}
                    testID={`neu-kat-${k.id}`}
                    style={[styles.chip, aktiv && styles.chipAktiv]}
                    onPress={() => setNeuKategorie(k.id)}
                  >
                    <View style={[styles.chipDot, { backgroundColor: k.farbe }]} />
                    <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{k.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {neuHinweis ? <Text style={styles.fehlerText} testID="neu-hinweis">{neuHinweis}</Text> : null}
            <View style={styles.dialogButtons}>
              <TouchableOpacity testID="neu-speichern" style={styles.dialogButton} onPress={neuSpeichern}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_speichern')}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="neu-abbrechen" style={styles.dialogButton} onPress={() => setNeuTag(null)}>
                <Text style={styles.dialogButtonText}>{i18n.t('profil_abbrechen')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', paddingTop: 8, paddingHorizontal: 12 },
  kopf: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  pfeil: { color: '#FFFFFF', fontSize: 28, paddingHorizontal: 16 },
  bereich: { color: '#9E9E9E', marginTop: 4, marginBottom: 8 },
  chipsLeiste: { flexGrow: 0, marginBottom: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E1E1E',
    borderRadius: 16,
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#424242',
  },
  chipAktiv: { borderColor: '#4CAF50', backgroundColor: '#1B2E1B' },
  chipDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  chipText: { color: '#BDBDBD', fontSize: 12 },
  chipTextAktiv: { color: '#FFFFFF', fontWeight: '600' },
  tag: { marginBottom: 12 },
  tagKopf: { color: '#BDBDBD', fontWeight: '600', marginBottom: 4 },
  leer: { color: '#616161' },
  instanz: {
    backgroundColor: '#1E1E1E',
    borderRadius: 6,
    padding: 8,
    marginBottom: 4,
    borderLeftWidth: 3,
    borderLeftColor: '#4CAF50',
  },
  konflikt: { borderLeftColor: '#F44336' },
  gefiltert: { opacity: 0.4 },
  instanzZeit: { color: '#9E9E9E', fontSize: 12 },
  instanzTitel: { color: '#FFFFFF', fontSize: 14 },
  filterHinweis: { color: '#757575', fontSize: 11 },
  summe: { color: '#BDBDBD', paddingVertical: 8 },
  hinweis: { color: '#FFB74D', marginTop: 12 },
  verwaltung: { flexDirection: 'row', marginBottom: 8 },
  verwaltungsButton: {
    backgroundColor: '#1E1E1E',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#424242',
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 8,
  },
  verwaltungsText: { color: '#BDBDBD', fontSize: 12 },
  zeile: { flexDirection: 'row', flexWrap: 'wrap' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  dialog: {
    backgroundColor: '#1E1E1E',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 24,
    width: '100%',
    maxWidth: 420,
  },
  dialogTitel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', marginBottom: 12 },
  dialogText: { color: '#BDBDBD', marginBottom: 12 },
  eingabe: {
    borderWidth: 1,
    borderColor: '#424242',
    borderRadius: 6,
    color: '#FFFFFF',
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginBottom: 10,
  },
  eingabeHalb: { flex: 1, marginRight: 8 },
  dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
  dialogButton: {
    backgroundColor: '#2E2E2E',
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginLeft: 8,
  },
  dialogButtonText: { color: '#FFFFFF', fontSize: 13 },
  fehlerText: { color: '#FFB74D', marginBottom: 10, fontSize: 12 },
});
