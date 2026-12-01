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
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
}: {
  lader: WochenansichtLader;
  startFokus?: string;
  /** FA-214: Kategorien fuer die Filter-Chips; ohne Lader bleibt die Leiste leer. */
  kategorieLader?: () => KategorieZeile[];
  /** FA-852: Profil-Wechsel-Chips; ohne Liste bleibt die Leiste leer. */
  profilListe?: ProfilEintrag[];
  aktivesProfil?: ProfilEintrag;
  profilWechseln?: (id: string) => void;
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
            <Text style={styles.tagKopf}>
              {tag.wochentagLabel} {tag.datum}
              {tag.summeMin > 0 ? `  \u00b7  ${tag.summeMin} min` : ''}
            </Text>
            {tag.instanzen.length === 0 ? <Text style={styles.leer}>-</Text> : tag.instanzen.map(instanzZeile)}
          </View>
        ))}
      </ScrollView>
      <Text style={styles.summe}>Gesamt: {modell.gesamtMin} min</Text>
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
});
