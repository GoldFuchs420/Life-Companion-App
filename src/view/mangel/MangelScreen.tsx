/**
 * MangelScreen (FA-613/614, TC-FEH-05): Prognose-Fenster eingeben (Standard
 * 14 Tage, 1-365), Prognose laden, Zeilen mit Ampelstatus anzeigen
 * (Luecken-/unvollstaendige Tage kenntlich, FA-341/FA-800) und
 * Schliessungs-Vorschlaege mit Tap-Uebernahme anbieten (FA-362): vorraetig/
 * lokal legen einen Essen-Eintrag am gewaehlten Tag an, extern braucht erst
 * die Provider-Suche (FA-507, FA-800-Hinweis). Design dunkel wie Kochen.
 */
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { MangelPrognose } from '../../core/nutrition/MangelPrognose';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import { I18n } from '../../core/i18n/I18n';
import { useMangel } from './useMangel';

const HERKUNFT_SCHLUESSEL: Record<string, string> = {
  vorraetig: 'mangel_herkunft_vorraetig',
  lokal: 'mangel_herkunft_lokal',
  extern: 'mangel_herkunft_extern',
};

export default function MangelScreen({
  prognose,
  referenz,
  kategorieId,
  i18n = new I18n(),
}: {
  prognose: MangelPrognose;
  referenz: DgeReferenz;
  kategorieId: number | null;
  i18n?: I18n;
}) {
  const {
    vonText,
    setVonText,
    tageText,
    setTageText,
    mengeText,
    setMengeText,
    ergebnis,
    vorschlaege,
    hinweis,
    uebernahme,
    laden,
    uebernehmen,
  } = useMangel(prognose, referenz, i18n);

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('mangel')}</Text>
      {hinweis ? <Text style={styles.hinweis}>{hinweis}</Text> : null}
      {uebernahme?.aktivitaet_id ? (
        <Text style={styles.erfolg}>{i18n.t('mangel_uebernommen')}</Text>
      ) : null}
      {uebernahme?.hinweis ? <Text style={styles.hinweis}>{uebernahme.hinweis}</Text> : null}

      <View style={styles.zeile}>
        <Text style={styles.label}>{i18n.t('mangel_von')}</Text>
        <TextInput
          style={styles.eingabe}
          testID="mangel-von"
          value={vonText}
          onChangeText={setVonText}
          placeholder="2027-01-01"
          placeholderTextColor="#616161"
        />
        <Text style={styles.label}>{i18n.t('mangel_tage')}</Text>
        <TextInput
          style={styles.eingabe}
          testID="mangel-tage"
          value={tageText}
          onChangeText={setTageText}
          keyboardType="number-pad"
        />
        <TouchableOpacity style={styles.knopf} testID="mangel-laden" onPress={laden}>
          <Text style={styles.knopfText}>{i18n.t('mangel_laden')}</Text>
        </TouchableOpacity>
      </View>

      {ergebnis?.ergebnis ? (
        <>
          <Text style={styles.bereich}>{i18n.t('mangel_zeilen')}</Text>
          {ergebnis.ergebnis.zeilen.map((z) => (
            <View key={z.nutrient_name} style={styles.karte}>
              <Text style={styles.zeilenName}>
                {z.nutrient_name} ({z.einheit}) - {i18n.t(`mangel_status_${z.status}` as string)}
              </Text>
              <Text style={styles.zeilenWert}>
                {i18n.t('mangel_mangel')}: {z.mangel} {z.einheit} / Deckung {Math.round(z.deckung * 100)}%
              </Text>
            </View>
          ))}
          {ergebnis.ergebnis.lueckenTage.length > 0 ? (
            <Text style={styles.hinweis}>
              {i18n.t('mangel_luecken')} ({ergebnis.ergebnis.lueckenTage.length})
            </Text>
          ) : null}
          {ergebnis.ergebnis.unvollstaendigeTage.length > 0 ? (
            <Text style={styles.hinweis}>
              {i18n.t('mangel_unvollstaendig')} ({ergebnis.ergebnis.unvollstaendigeTage.length})
            </Text>
          ) : null}

          <Text style={styles.bereich}>{i18n.t('mangel_vorschlaege')}</Text>
          <View style={styles.zeile}>
            <Text style={styles.label}>{i18n.t('mangel_menge')}</Text>
            <TextInput
              style={styles.eingabe}
              testID="mangel-menge"
              value={mengeText}
              onChangeText={setMengeText}
              keyboardType="decimal-pad"
            />
          </View>
          {vorschlaege.length === 0 ? (
            <Text style={styles.zeilenWert}>{i18n.t('mangel_keine_vorschlaege')}</Text>
          ) : null}
          {vorschlaege.map((v) =>
            v.kandidaten.map((k, idx) => (
              <View key={`${v.nutrient_name}-${k.origin}-${idx}`} style={styles.karte}>
                <Text style={styles.zeilenName}>
                  {v.nutrient_name}: {k.name} ({i18n.t(HERKUNFT_SCHLUESSEL[k.origin] ?? 'mangel_herkunft_extern')})
                  {k.menge_basis != null ? ` - ${k.menge_basis} g/ml` : ''}
                </Text>
                {k.origin === 'extern' || kategorieId == null ? (
                  <Text style={styles.hinweis}>{k.hinweis ?? i18n.t('fehler_mangel_extern')}</Text>
                ) : (
                  <TouchableOpacity
                    style={styles.knopf}
                    testID={`mangel-uebernehmen-${k.origin}-${k.ingredient_id ?? ''}`}
                    onPress={() => uebernehmen(k, kategorieId)}
                  >
                    <Text style={styles.knopfText}>{i18n.t('mangel_uebernehmen')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )),
          )}
        </>
      ) : ergebnis?.hinweis ? (
        <Text style={styles.hinweis}>{ergebnis.hinweis}</Text>
      ) : (
        <Text style={styles.zeilenWert}>{i18n.t('mangel_noch_nicht_geladen')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 8 },
  titel: { color: '#F5F5F5', fontSize: 20, fontWeight: '600', marginVertical: 8 },
  bereich: { color: '#F57C00', fontSize: 16, fontWeight: '600', marginTop: 12, marginBottom: 4 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  label: { color: '#BDBDBD', fontSize: 13 },
  eingabe: {
    backgroundColor: '#1E1E1E',
    borderColor: '#424242',
    borderWidth: 1,
    borderRadius: 6,
    color: '#F5F5F5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 90,
  },
  knopf: {
    backgroundColor: '#263238',
    borderColor: '#F57C00',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  knopfText: { color: '#F57C00', fontSize: 13 },
  karte: {
    backgroundColor: '#1E1E1E',
    borderRadius: 8,
    padding: 10,
    marginVertical: 4,
    gap: 4,
  },
  zeilenName: { color: '#F5F5F5', fontSize: 14 },
  zeilenWert: { color: '#9E9E9E', fontSize: 12 },
  hinweis: { color: '#FFB74D', fontSize: 12 },
  erfolg: { color: '#4CAF50', fontSize: 13 },
});
