/**
 * NaehrwertDetailScreen (FA-325, Issue #75): Detailansicht pro Rezept/Zutat -
 * alle verfuegbaren Naehrwerte, gruppiert nach Naehrwertkategorien. Suchart-
 * Chips (Zutaten/Rezepte), Suchfeld, Auswahl-Liste und Detail-Gruppen.
 * FA-800: Fehler als Hinweistext statt Absturz. Design dunkel wie die
 * uebrigen Screens (FA-900-Familie, #121212-Hintergrund).
 */
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { NaehrwertDetail } from '../../core/nutrition/NaehrwertDetail';
import { KATEGORIE_LABEL } from '../../core/nutrition/NaehrwertDetail';
import { I18n } from '../../core/i18n/I18n';
import { useNaehrwertDetail } from './useNaehrwertDetail';

export default function NaehrwertDetailScreen({
  detail,
  i18n = new I18n(),
}: {
  detail: NaehrwertDetail;
  i18n?: I18n;
}) {
  const { art, wechseln, begriff, setBegriff, liste, auswahlId, waehlen, ergebnis } =
    useNaehrwertDetail(detail);

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('details')}</Text>

      <View style={styles.zeile}>
        {(['zutat', 'rezept'] as const).map((a) => (
          <TouchableOpacity
            key={a}
            testID={`detail-art-${a}`}
            style={[styles.chip, art === a && styles.chipAktiv]}
            onPress={() => wechseln(a)}
          >
            <Text style={[styles.chipText, art === a && styles.chipTextAktiv]}>
              {i18n.t(a === 'zutat' ? 'details_zutaten' : 'details_rezepte')}
            </Text>
          </TouchableOpacity>
        ))}
        <TextInput
          style={styles.eingabe}
          testID="detail-suche"
          value={begriff}
          onChangeText={setBegriff}
          placeholder={i18n.t('details_suche')}
          placeholderTextColor="#616161"
        />
      </View>

      <View style={styles.liste}>
        {liste.map((e) => (
          <TouchableOpacity
            key={e.id}
            testID={`detail-treffer-${e.id}`}
            style={[styles.treffer, auswahlId === e.id && styles.trefferAktiv]}
            onPress={() => waehlen(auswahlId === e.id ? null : e.id)}
          >
            <Text style={styles.trefferText}>{e.name}</Text>
          </TouchableOpacity>
        ))}
        {liste.length === 0 ? (
          <Text style={styles.hinweis}>{i18n.t('details_leer')}</Text>
        ) : null}
      </View>

      {ergebnis === 'fehler' ? (
        <Text style={styles.hinweis} testID="detail-fehler">
          {i18n.t('fehler_details_laden')}
        </Text>
      ) : null}
      {ergebnis != null && ergebnis !== 'fehler' ? (
        <View style={styles.detail} testID="detail-ergebnis">
          <Text style={styles.detailTitel}>
            {ergebnis.art === 'zutat' ? ergebnis.name : ergebnis.titel}
          </Text>
          <Text style={styles.detailUnterzeile}>
            {ergebnis.art === 'zutat'
              ? `${i18n.t('details_pro_100')} \u2013 ${i18n.t('details_kcal')}: ${ergebnis.kcal_pro_100}`
              : `${i18n.t('details_pro_portion')} \u2013 ${i18n.t('details_typ')}: ${ergebnis.typ}`}
          </Text>
          {ergebnis.art === 'rezept' && ergebnis.unvollstaendig.length > 0 ? (
            <View style={styles.unvollstaendigBox}>
              {ergebnis.unvollstaendig.map((u, i) => (
                <Text key={i} style={styles.hinweis}>
                  {u}
                </Text>
              ))}
            </View>
          ) : null}
          {ergebnis.gruppen.map((g) => (
            <View key={g.kategorie} testID={`detail-gruppe-${g.kategorie}`}>
              <Text style={styles.gruppe}>
                {KATEGORIE_LABEL[g.kategorie] ?? g.kategorie}
              </Text>
              {g.zeilen.map((z) => (
                <View key={z.name} style={styles.detailZeile}>
                  <Text style={styles.detailZeileName}>{z.name}</Text>
                  <Text style={styles.detailZeileWert}>
                    {z.wert} {z.einheit}
                  </Text>
                </View>
              ))}
            </View>
          ))}
          {ergebnis.gruppen.length === 0 ? (
            <Text style={styles.hinweis}>{i18n.t('details_keine_werte')}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 16 },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', marginBottom: 12 },
  zeile: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderColor: '#424242',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipAktiv: { backgroundColor: '#2E7D32', borderColor: '#2E7D32' },
  chipText: { color: '#BDBDBD' },
  chipTextAktiv: { color: '#FFFFFF' },
  eingabe: {
    borderColor: '#424242',
    borderWidth: 1,
    borderRadius: 6,
    color: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 110,
  },
  liste: { marginTop: 8 },
  treffer: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#2A2A2A' },
  trefferAktiv: { backgroundColor: '#1B3D1B' },
  trefferText: { color: '#E0E0E0' },
  detail: { marginTop: 12 },
  detailTitel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  detailUnterzeile: { color: '#90CAF9', marginTop: 2, marginBottom: 8 },
  gruppe: { color: '#FFFFFF', fontWeight: '700', marginTop: 10, marginBottom: 2 },
  detailZeile: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  detailZeileName: { color: '#E0E0E0', flex: 1 },
  detailZeileWert: { color: '#BDBDBD' },
  unvollstaendigBox: { marginTop: 4 },
  hinweis: { color: '#FFB74D', marginTop: 8 },
});
