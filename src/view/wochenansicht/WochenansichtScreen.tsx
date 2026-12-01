/**
 * WochenansichtScreen - erster echter App-Screen (FA-202/204/214,
 * TC-UI-09-Vorbereitung). Duenne View ueber useWochenansicht (MVVM):
 * KW-Ueberschrift mit Pfeil-Navigation, 7 Tage Mo-So, Instanzen mit
 * Uhrzeit/Titel; FA-214: gefilterte Instanzen ausgegraut statt entfernt;
 * FA-211/TC-OVR-02: 'beschaeftigt'-Konflikte rot markiert; FA-800:
 * Lade-Fehler als Hinweis statt Absturz.
 */
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { KalenderInstanz } from '../../core/activity/ActivityRepository';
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
}: {
  lader: WochenansichtLader;
  startFokus?: string;
}) {
  const { modell, hinweis, vorherigeWoche, naechsteWoche } = useWochenansicht(lader, startFokus);

  if (hinweis || !modell) {
    return (
      <View style={styles.root}>
        <Text style={styles.titel}>LifeCompanion</Text>
        <Text style={styles.hinweis}>{hinweis ?? ''}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.kopf}>
        <TouchableOpacity onPress={vorherigeWoche} accessibilityLabel="Vorherige Woche">
          <Text style={styles.pfeil}>{'\u2039'}</Text>
        </TouchableOpacity>
        <Text style={styles.titel}>{modell.ueberschrift}</Text>
        <TouchableOpacity onPress={naechsteWoche} accessibilityLabel="Naechste Woche">
          <Text style={styles.pfeil}>{'\u203a'}</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.bereich}>
        {modell.von} bis {modell.bis}
        {modell.konfliktAnzahl > 0 ? `  \u00b7  ${modell.konfliktAnzahl} Konflikt(e)` : ''}
      </Text>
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
  root: { flex: 1, backgroundColor: '#121212', paddingTop: 48, paddingHorizontal: 12 },
  kopf: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  pfeil: { color: '#FFFFFF', fontSize: 28, paddingHorizontal: 16 },
  bereich: { color: '#9E9E9E', marginTop: 4, marginBottom: 8 },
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
