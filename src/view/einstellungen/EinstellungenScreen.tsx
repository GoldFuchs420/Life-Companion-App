/**
 * EinstellungenScreen (FA-106, Issue #196): Einstellungen-Maske mit
 * Sprachwahl (de/en/fr/it/es, Laufzeit-Wechsel an der I18n-Instanz,
 * Persistenz ueber die Datenquelle), Waehrung je Profil (TC-I18N-03,
 * FA-800: ohne Profildaten kenntlicher Hinweis statt stiller Aenderung)
 * und Verweis auf Profilwechsel/-Umbenennen/-Loeschen/Profildaten in der
 * Wochenansicht. FA-800: Fehler als Hinweis statt Absturz. Design dunkel
 * (FA-900), Touch-Ziele min. 48 dp (FA-903).
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SPRACHEN, type Sprache, I18n } from '../../core/i18n/I18n';
import { FARBEN, TOUCH_TARGET_MIN } from '../design/Tokens';

export default function EinstellungenScreen({
  i18n = new I18n(),
  aktiveSprache = 'de',
  onSprache,
  waehrungLader,
  waehrungSpeichern,
}: {
  i18n?: I18n;
  aktiveSprache?: Sprache;
  onSprache?: (s: Sprache) => void;
  waehrungLader?: () => string | null;
  waehrungSpeichern?: (waehrung: string) => string | null;
}) {
  const [waehrung, setWaehrung] = useState<string>(() => waehrungLader?.() ?? '');
  const [hinweis, setHinweis] = useState<string | null>(null);

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('einstellungen')}</Text>

      <Text style={styles.abschnitt}>{i18n.t('einstellung_sprache')}</Text>
      <View style={styles.chipZeile}>
        {SPRACHEN.map((s) => (
          <TouchableOpacity
            key={s}
            testID={`einstellung-sprache-${s}`}
            style={[styles.chip, aktiveSprache === s && styles.chipAktiv]}
            onPress={() => {
              setHinweis(null);
              onSprache?.(s);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: aktiveSprache === s }}
          >
            <Text style={styles.chipText}>{s.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.abschnitt}>{i18n.t('einstellung_waehrung')}</Text>
      <TextInput
        style={styles.feld}
        testID="einstellung-waehrung"
        value={waehrung}
        onChangeText={(t) => setWaehrung(t.toUpperCase())}
        placeholder="EUR"
        placeholderTextColor="#616161"
        autoCapitalize="characters"
        maxLength={3}
      />
      <TouchableOpacity
        style={styles.knopf}
        testID="einstellung-waehrung-speichern"
        onPress={() => {
          if (!waehrungSpeichern) return;
          const fehler = waehrungSpeichern(waehrung);
          setHinweis(fehler ?? i18n.t('einstellung_gespeichert'));
        }}
      >
        <Text style={styles.knopfText}>{i18n.t('einstellung_waehrung_speichern')}</Text>
      </TouchableOpacity>
      <Text style={styles.hinweisText}>{i18n.t('einstellung_waehrung_hinweis')}</Text>
      {hinweis ? (
        <Text style={styles.hinweis} testID="einstellung-hinweis">
          {hinweis}
        </Text>
      ) : null}

      <Text style={styles.profilHinweis} testID="einstellung-profil-hinweis">
        {i18n.t('einstellung_profil_hinweis')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: FARBEN.hintergrund, padding: 16 },
  titel: { color: FARBEN.text, fontSize: 20, fontWeight: '700', marginBottom: 8 },
  abschnitt: { color: FARBEN.textSekundaer, marginTop: 16, marginBottom: 6, fontWeight: '600' },
  chipZeile: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: FARBEN.textSekundaer,
    borderRadius: 6,
    paddingHorizontal: 14,
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
  },
  chipAktiv: { borderColor: FARBEN.akzent, backgroundColor: '#1B2E1B' },
  chipText: { color: FARBEN.text, fontWeight: '600' },
  feld: {
    backgroundColor: FARBEN.flaeche,
    color: FARBEN.text,
    borderRadius: 6,
    padding: 10,
    minHeight: TOUCH_TARGET_MIN,
  },
  knopf: {
    backgroundColor: '#2E7D32',
    borderRadius: 6,
    paddingHorizontal: 12,
    marginTop: 8,
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
    alignItems: 'center',
  },
  knopfText: { color: FARBEN.text, fontWeight: '600' },
  hinweisText: { color: FARBEN.textSekundaer, fontSize: 12, marginTop: 6 },
  hinweis: { color: '#FFB74D', marginTop: 6 },
  profilHinweis: { color: FARBEN.textSekundaer, fontSize: 12, marginTop: 24 },
});
