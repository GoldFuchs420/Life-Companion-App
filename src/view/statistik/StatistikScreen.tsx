/**
 * StatistikScreen (FA-600..603): Zeitraum-Auswertung eines Profils - Starttag
 * + Range-Chips (7/14/28 Tage, FA-600), Zeit + orientierender kcal-Verbrauch
 * je Kategorie (FA-603, NUR Vorlagen-kcal/h) und DGE-Ampel der durchschnitt-
 * lichen taeglichen Zufuhr (FA-601/602, Ampel +/-10 %). FA-341: unvoll-
 * staendige Tage/Fehlwerte erscheinen als kenntliche Hinweise. FA-800:
 * Fehler als Hinweistext statt Absturz. Design dunkel wie Rezeptbuch/Kochen.
 */
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { Statistik } from '../../core/statistik/Statistik';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import { I18n } from '../../core/i18n/I18n';
import { useStatistik, RANGEN } from './useStatistik';

const AMPEL_FARBE: Record<string, string> = {
  unterhalb: '#E57373',
  innerhalb: '#4CAF50',
  oberhalb: '#FFB74D',
  referenz_fehlt: '#757575',
};

export default function StatistikScreen({
  statistik,
  referenz,
  i18n = new I18n(),
}: {
  statistik: Statistik;
  referenz: DgeReferenz;
  i18n?: I18n;
}) {
  const { vonText, setVonText, tage, setTage, ergebnis, laden } = useStatistik(
    statistik,
    referenz,
    i18n,
  );
  const r = ergebnis?.ergebnis ?? null;
  const leer = r != null && r.kategorien.length === 0 && r.dge.zeilen.every((z) => z.intake_pro_tag === 0);

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('statistik')}</Text>

      <View style={styles.zeile}>
        <Text style={styles.label}>{i18n.t('statistik_von')}</Text>
        <TextInput
          style={styles.eingabe}
          testID="statistik-von"
          value={vonText}
          onChangeText={setVonText}
          placeholder="2027-01-01"
          placeholderTextColor="#616161"
        />
        {RANGEN.map((n) => (
          <TouchableOpacity
            key={n}
            testID={`statistik-range-${n}`}
            style={[styles.chip, tage === n && styles.chipAktiv]}
            onPress={() => setTage(n)}
          >
            <Text style={[styles.chipText, tage === n && styles.chipTextAktiv]}>
              {i18n.t('statistik_range_tage', { n: String(n) })}
            </Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={styles.knopf} testID="statistik-laden" onPress={laden}>
          <Text style={styles.knopfText}>{i18n.t('statistik_laden')}</Text>
        </TouchableOpacity>
      </View>

      {ergebnis?.hinweis ? (
        <Text style={styles.hinweis} testID="statistik-hinweis">
          {ergebnis.hinweis}
        </Text>
      ) : null}

      {r != null ? (
        leer ? (
          <Text style={styles.hinweis} testID="statistik-leer">
            {i18n.t('statistik_leer')}
          </Text>
        ) : (
          <>
            {r.hinweise.length > 0 ? (
              <View style={styles.hinweisBox}>
                {r.hinweise.map((h, i) => (
                  <Text key={i} style={styles.hinweis}>
                    {h}
                  </Text>
                ))}
              </View>
            ) : null}

            <Text style={styles.abschnitt}>{i18n.t('statistik_dge')}</Text>
            {r.dge.zeilen.map((z) => (
              <View key={z.nutrient_name} style={styles.dgeZeile}>
                <View style={[styles.ampelDot, { backgroundColor: AMPEL_FARBE[z.status] ?? '#757575' }]} />
                <Text style={styles.zeilenWert}>
                  {z.nutrient_name}: {z.intake_pro_tag} / {z.empfohlen_tag} {z.einheit}
                </Text>
              </View>
            ))}

            <Text style={styles.abschnitt}>{i18n.t('statistik_kategorien')}</Text>
            {r.kategorien.map((k) => (
              <View key={k.kategorie_id} style={styles.katZeile}>
                <Text style={styles.zeilenWert}>
                  {k.name}: {k.minuten} min
                  {k.kcal_verbrauch > 0 ? ` \u2013 ${k.kcal_verbrauch} kcal` : ''}
                </Text>
              </View>
            ))}
            <Text style={styles.summe} testID="statistik-summe">
              {i18n.t('statistik_gesamt')}:{' '}
              {r.gesamtMinuten} min
              {r.gesamtKcalVerbrauch > 0 ? ` \u2013 ${r.gesamtKcalVerbrauch} kcal` : ''}
            </Text>
          </>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 16 },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', marginBottom: 12 },
  zeile: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  label: { color: '#BDBDBD' },
  eingabe: {
    borderColor: '#424242',
    borderWidth: 1,
    borderRadius: 6,
    color: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 110,
  },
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
  knopf: { backgroundColor: '#2E7D32', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6 },
  knopfText: { color: '#FFFFFF', fontWeight: '600' },
  hinweis: { color: '#FFB74D', marginTop: 8 },
  hinweisBox: { marginTop: 8 },
  abschnitt: { color: '#FFFFFF', fontWeight: '700', marginTop: 16, marginBottom: 4 },
  dgeZeile: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  ampelDot: { width: 10, height: 10, borderRadius: 5 },
  zeilenWert: { color: '#E0E0E0' },
  katZeile: { paddingVertical: 2 },
  summe: { color: '#90CAF9', marginTop: 8, fontWeight: '600' },
});
