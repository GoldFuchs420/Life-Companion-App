/**
 * KochenScreen (FA-300/302/303/324): Rezept-Vorschlaege waehlen, Portionszahl
 * und Start setzen, Plan-Vorschau mit N\u00e4hrwerten (FA-324, \u00fcbliche Einheiten
 * FA-322), kcal-Referenz nur als Anzeige (FA-302/TC-POR-03), FA-300-Schritt-
 *folge; \u00dcbernehmen legt den Kalendereintrag an. FA-800: Hinweise statt
 * Absturz; unvollst\u00e4ndige Pl\u00e4ne werden mit Hinweisen angezeigt (FA-341).
 */
import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { KochenPlanung } from '../../core/kochen/KochenPlanung';
import { I18n } from '../../core/i18n/I18n';
import { useKochen } from './useKochen';

export default function KochenScreen({
  planung,
  kategorieId,
  onFertig,
  i18n = new I18n(),
}: {
  planung: KochenPlanung;
  kategorieId: number | null;
  onFertig?: (aktivitaetId: string) => void;
  i18n?: I18n;
}) {
  const {
    vorschlaege,
    ausgewaehlt,
    waehleRezept,
    portionenText,
    setzePortionen,
    startText,
    setzeStart,
    plan,
    hinweis,
    uebernahme,
    uebernehmen,
    viewModel,
  } = useKochen(planung, kategorieId, i18n);

  // FA-300: nach erfolgreicher Uebernahme schliesst die App den Kochen-Flow.
  useEffect(() => {
    if (uebernahme?.aktivitaet_id) onFertig?.(uebernahme.aktivitaet_id);
  }, [uebernahme, onFertig]);

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('kochen')}</Text>
      {hinweis ? <Text style={styles.hinweis}>{hinweis}</Text> : null}
      {uebernahme?.aktivitaet_id ? (
        <Text style={styles.erfolg}>{i18n.t('kochen_uebernommen')}</Text>
      ) : null}
      <ScrollView>
        <Text style={styles.abschnitt}>{i18n.t('kochen_vorschlaege')}</Text>
        {vorschlaege.length === 0 ? (
          <Text style={styles.leer}>{i18n.t('kochen_keine_rezepte')}</Text>
        ) : (
          vorschlaege.map((v) => (
            <TouchableOpacity
              key={v.rezept_id}
              testID={`kochen-rezept-${v.rezept_id}`}
              style={[styles.rezept, ausgewaehlt === v.rezept_id && styles.rezeptAktiv]}
              onPress={() => waehleRezept(v.rezept_id)}
            >
              <Text style={styles.rezeptTitel}>{v.titel}</Text>
              <Text style={styles.rezeptInfo}>
                {v.kcal_pro_portion != null ? `${v.kcal_pro_portion} kcal` : '\u2013'}
                {v.fehlende_zeilen > 0 ? `  \u00b7  ${v.fehlende_zeilen} \u00d7 FA-305` : ''}
              </Text>
            </TouchableOpacity>
          ))
        )}

        {ausgewaehlt ? (
          <View style={styles.formular}>
            <Text style={styles.abschnitt}>{i18n.t('kochen_portionen')}</Text>
            <TextInput
              style={styles.eingabe}
              value={portionenText}
              onChangeText={setzePortionen}
              keyboardType="numeric"
              testID="kochen-portionen"
            />
            <Text style={styles.abschnitt}>{i18n.t('kochen_start')}</Text>
            <TextInput
              style={styles.eingabe}
              value={startText}
              onChangeText={setzeStart}
              autoCapitalize="none"
              testID="kochen-start"
            />
            {plan ? (
              <View style={styles.plan}>
                <Text style={styles.planKopf}>
                  {i18n.t('kochen_kcal')}: {plan.kcal_pro_portion ?? '\u2013'} / {plan.kcal_gesamt ?? '\u2013'}
                </Text>
                <Text style={styles.planInfo}>{plan.kcalReferenz.text}</Text>
                {viewModel.naehrwertZeilen(plan).map((z) => (
                  <Text key={z.name} style={styles.naehrwert}>
                    {z.name}: {z.wert} {z.einheit}
                  </Text>
                ))}
                {plan.teilAktivitaeten.length > 0 ? (
                  <View style={styles.schritte}>
                    {plan.teilAktivitaeten.map((t, i) => (
                      <Text key={`${t.titel}-${i}`} style={styles.schritt}>
                        {t.start.slice(11, 16)}{'\u2013'}{t.ende.slice(11, 16)} {t.titel}
                      </Text>
                    ))}
                  </View>
                ) : null}
                {plan.hinweise.map((h, i) => (
                  <Text key={i} style={styles.hinweis}>
                    {h}
                  </Text>
                ))}
                <TouchableOpacity
                  style={[styles.knopf, kategorieId == null && styles.knopfAus]}
                  onPress={() => {
                    uebernehmen();
                  }}
                  disabled={kategorieId == null}
                  testID="kochen-uebernehmen"
                >
                  <Text style={styles.knopfText}>{i18n.t('kochen_uebernehmen')}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', paddingTop: 8, paddingHorizontal: 12 },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', marginBottom: 8 },
  abschnitt: { color: '#BDBDBD', fontWeight: '600', marginTop: 12, marginBottom: 4 },
  hinweis: { color: '#FFB74D', marginTop: 4 },
  erfolg: { color: '#4CAF50', marginBottom: 4 },
  leer: { color: '#616161' },
  rezept: {
    backgroundColor: '#1E1E1E',
    borderRadius: 6,
    padding: 10,
    marginBottom: 6,
    borderLeftWidth: 3,
    borderLeftColor: '#F57C00',
  },
  rezeptAktiv: { borderColor: '#4CAF50' },
  rezeptTitel: { color: '#FFFFFF', fontSize: 15 },
  rezeptInfo: { color: '#9E9E9E', fontSize: 12 },
  formular: { marginTop: 8 },
  eingabe: {
    backgroundColor: '#1E1E1E',
    color: '#FFFFFF',
    borderRadius: 6,
    padding: 8,
    marginBottom: 4,
  },
  plan: { backgroundColor: '#181818', borderRadius: 6, padding: 10, marginTop: 8 },
  planKopf: { color: '#FFFFFF', fontWeight: '600' },
  planInfo: { color: '#FFB74D', fontSize: 12, marginBottom: 4 },
  naehrwert: { color: '#BDBDBD', fontSize: 12 },
  schritte: { marginTop: 6 },
  schritt: { color: '#9E9E9E', fontSize: 12 },
  knopf: {
    backgroundColor: '#2E7D32',
    borderRadius: 6,
    padding: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  knopfAus: { backgroundColor: '#424242' },
  knopfText: { color: '#FFFFFF', fontWeight: '600' },
});
