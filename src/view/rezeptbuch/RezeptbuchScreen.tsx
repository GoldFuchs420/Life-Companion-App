/**
 * RezeptbuchScreen (FA-360..363): Essens-Plan tagesweise - Starttag + Range
 * waehlen (FA-360-Voreinstellungen 1/2/4 Wochen plus 1 Jahr), Tagesliste mit
 * Eintraegen (Portionen, kcal, Naehrwerte FA-322), Tages-Summen mit DGE-Ampel
 * (FA-361), Luecken-/unvollstaendige Tage kenntlich (FA-341) und
 * FA-363-Hinweise bei geloeschten Referenzen. FA-362: Schliessungs-Vorschlaege
 * der Mangel-Prognose erscheinen auf dem jeweiligen Tag und sind per Tap als
 * essen_zutat fuer GENAU diesen Tag uebernehmbar (Start 12:00, 100 g/ml;
 * extern nur ueber die Suche, FA-507). FA-800: Hinweise statt Absturz.
 * Design dunkel wie Wochenansicht/Kochen.
 */
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { Rezeptbuch } from '../../core/rezeptbuch/Rezeptbuch';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import type { MangelPrognose } from '../../core/nutrition/MangelPrognose';
import { I18n } from '../../core/i18n/I18n';
import { useRezeptbuch, RANGEN } from './useRezeptbuch';

const AMPEL_FARBE: Record<string, string> = {
  unterhalb: '#E57373',
  innerhalb: '#4CAF50',
  oberhalb: '#FFB74D',
  referenz_fehlt: '#757575',
};

export default function RezeptbuchScreen({
  rezeptbuch,
  referenz,
  mangelPrognose,
  kategorieId,
  i18n = new I18n(),
}: {
  rezeptbuch: Rezeptbuch;
  referenz: DgeReferenz | null;
  /** FA-362: Vorschlaege der Mangel-Prognose auf dem Tag (optional). */
  mangelPrognose?: MangelPrognose | null;
  /** Kochen/Rezepte-Kategorie fuer die Tap-Uebernahme (FA-800: null -> Hinweis). */
  kategorieId?: number | null;
  i18n?: I18n;
}) {
  const { vonText, setVonText, tage, setTage, ergebnis, vorschlaege, uebernahme, laden, uebernehmen } =
    useRezeptbuch(rezeptbuch, referenz, i18n, mangelPrognose ?? undefined);

  return (
    <View style={styles.root}>
      <Text style={styles.titel}>{i18n.t('rezeptbuch')}</Text>

      <View style={styles.zeile}>
        <Text style={styles.label}>{i18n.t('rezeptbuch_von')}</Text>
        <TextInput
          style={styles.eingabe}
          testID="rezeptbuch-von"
          value={vonText}
          onChangeText={setVonText}
          placeholder="2027-01-01"
          placeholderTextColor="#616161"
        />
        {RANGEN.map((r) => (
          <TouchableOpacity
            key={r}
            testID={`rezeptbuch-range-${r}`}
            style={[styles.chip, tage === r && styles.chipAktiv]}
            onPress={() => setTage(r)}
          >
            <Text style={[styles.chipText, tage === r && styles.chipTextAktiv]}>
              {r === 365 ? i18n.t('rezeptbuch_range_jahr') : `${r / 7} ${i18n.t('rezeptbuch_range_wochen')}`}
            </Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={styles.knopf} testID="rezeptbuch-laden" onPress={laden}>
          <Text style={styles.knopfText}>{i18n.t('rezeptbuch_laden')}</Text>
        </TouchableOpacity>
      </View>

      {ergebnis?.hinweis ? <Text style={styles.hinweis}>{ergebnis.hinweis}</Text> : null}
      {uebernahme?.aktivitaet_id ? (
        <Text style={styles.erfolg}>{i18n.t('rezeptbuch_uebernommen')}</Text>
      ) : null}
      {uebernahme?.hinweis ? <Text style={styles.hinweis}>{uebernahme.hinweis}</Text> : null}

      {ergebnis?.ergebnis ? (
        <>
          {ergebnis.ergebnis.tagesListe.map((tag) => (
            <View key={tag.datum} style={styles.tagKarte} testID={`rezeptbuch-tag-${tag.datum}`}>
              <View style={styles.tagKopf}>
                <Text style={styles.tagDatum}>{tag.datum}</Text>
                <View style={[styles.ampelDot, { backgroundColor: AMPEL_FARBE[tag.ampel] ?? '#757575' }]} />
                {tag.kcal != null ? <Text style={styles.tagKcal}>{tag.kcal} kcal</Text> : null}
              </View>
              {tag.luecke ? <Text style={styles.hinweis}>{i18n.t('rezeptbuch_luecke')}</Text> : null}
              {tag.eintraege.map((e) => (
                <View key={e.aktivitaet_id} style={styles.eintrag}>
                  <Text style={styles.eintragTitel}>
                    {e.titel}
                    {e.typ === 'essen_rezept' ? ` (${e.portionen} ${i18n.t('rezeptbuch_portionen')})` : ''}
                    {e.kcal != null ? ` \u2013 ${e.kcal} kcal` : ''}
                  </Text>
                  {e.naehrwerte
                    .filter((z) => z.stufe === 'pflicht')
                    .map((z) => (
                      <Text key={z.name} style={styles.zeilenWert}>
                        {z.name}: {z.wert} {z.einheit}
                      </Text>
                    ))}
                  {e.hinweise.map((h, i) => (
                    <Text key={i} style={styles.hinweis}>
                      {h}
                    </Text>
                  ))}
                </View>
              ))}
              {vorschlaege.length > 0 && kategorieId != null ? (
                <View style={styles.vorschlaege}>
                  {vorschlaege.slice(0, 2).map((v, vi) => (
                    <View key={v.nutrient_name} style={styles.vorschlagZeile}>
                      <Text style={styles.zeilenWert}>
                        {i18n.t('rezeptbuch_vorschlaege')} – {v.nutrient_name}: {v.mangel} {v.einheit}
                      </Text>
                      <View style={styles.zeile}>
                        {v.kandidaten.slice(0, 2).map((k, ki) => (
                          <TouchableOpacity
                            key={`${vi}-${ki}`}
                            testID={`rezeptbuch-vorschlag-${tag.datum}-${vi}-${ki}`}
                            style={[styles.chip, k.origin === 'extern' && styles.chipExtern]}
                            onPress={() => uebernehmen(k, kategorieId, tag.datum)}
                          >
                            <Text style={[styles.chipText, k.origin === 'extern' && styles.chipTextExtern]}>
                              {k.name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
              {tag.summen.filter((z) => z.stufe === 'pflicht').length > 0 ? (
                <Text style={styles.summen}>
                  {i18n.t('rezeptbuch_summe')}:{' '}
                  {tag.summen
                    .filter((z) => z.stufe === 'pflicht')
                    .map((z) => `${z.name} ${z.wert} ${z.einheit}`)
                    .join(' \u00b7 ')}
                </Text>
              ) : null}
            </View>
          ))}
        </>
      ) : ergebnis?.hinweis ? null : (
        <Text style={styles.zeilenWert}>{i18n.t('rezeptbuch_noch_nicht_geladen')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 8 },
  titel: { color: '#F5F5F5', fontSize: 20, fontWeight: '600', marginVertical: 8 },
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
  chip: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#424242',
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  chipAktiv: { borderColor: '#4CAF50', backgroundColor: '#1B2E1B' },
  chipText: { color: '#BDBDBD', fontSize: 12 },
  chipTextAktiv: { color: '#4CAF50' },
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
  tagKarte: {
    backgroundColor: '#1E1E1E',
    borderRadius: 8,
    padding: 10,
    marginVertical: 4,
    gap: 4,
  },
  tagKopf: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tagDatum: { color: '#F5F5F5', fontSize: 15, fontWeight: '600' },
  ampelDot: { width: 10, height: 10, borderRadius: 5 },
  tagKcal: { color: '#BDBDBD', fontSize: 12 },
  eintrag: { paddingLeft: 10, gap: 2 },
  eintragTitel: { color: '#E0E0E0', fontSize: 13 },
  zeilenWert: { color: '#9E9E9E', fontSize: 12 },
  summen: { color: '#BDBDBD', fontSize: 12, marginTop: 4 },
  hinweis: { color: '#FFB74D', fontSize: 12 },
  erfolg: { color: '#4CAF50', fontSize: 13 },
  vorschlaege: { marginTop: 6, paddingLeft: 10, gap: 4 },
  vorschlagZeile: { gap: 2 },
  chipExtern: { borderColor: '#757575' },
  chipTextExtern: { color: '#9E9E9E' },
});
