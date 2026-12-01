/**
 * BestandScreen (FA-402, Issue #94): Bestandsliste mit Naehrwerten pro Posten -
 * Restmenge (FIFO FA-401), MHD-Kennzeichnung (FA-404) und die Pflichtkern-
 * Werte auf die Restmenge skaliert. Fehlt das Naehrwertprofil der Zutat,
 * erscheint ein FA-800-Hinweis (Suche oder manuelle Anlage) statt stiller
 * Luecken. FA-800: Lader-Fehler als Hinweis statt Absturz. Design dunkel.
 */
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { BestandPostenDetail } from '../../core/stock/BestandNaehrwerte';
import { I18n } from '../../core/i18n/I18n';
import { useBestand } from './useBestand';

export default function BestandScreen({
  lader,
  i18n = new I18n(),
}: {
  lader?: () => BestandPostenDetail[];
  i18n?: I18n;
}) {
  const { posten, hinweis, laden } = useBestand(lader, i18n.t('fehler_bestand_laden'));

  return (
    <View style={styles.root}>
      <View style={styles.kopf}>
        <Text style={styles.titel}>{i18n.t('bestand')}</Text>
        <TouchableOpacity style={styles.knopf} testID="bestand-laden" onPress={laden}>
          <Text style={styles.knopfText}>{i18n.t('bestand_aktualisieren')}</Text>
        </TouchableOpacity>
      </View>

      {hinweis ? (
        <Text style={styles.hinweis} testID="bestand-hinweis">
          {hinweis}
        </Text>
      ) : null}

      {posten.map((p, i) => (
        <View key={p.purchase_item_id} style={styles.posten} testID={`bestand-posten-${i}`}>
          <View style={styles.postenKopf}>
            <Text style={styles.postenName}>{p.name}</Text>
            <Text style={styles.postenMenge}>
              {Math.round(p.rest * 10) / 10} {p.einheit}
            </Text>
          </View>
          {p.mhd_art === 'abgelaufen' || p.mhd_art === 'laeuft_bald_ab' ? (
            <Text style={styles.mhdWarnung}>
              {i18n.t(
                p.mhd_art === 'abgelaufen' ? 'bestand_mhd_abgelaufen' : 'bestand_mhd_bald',
                { datum: p.mhd ?? '' },
              )}
            </Text>
          ) : null}
          {p.profilVollstaendig ? (
            <Text style={styles.naehrwerte} testID={`bestand-naehrwerte-${i}`}>
              {p.naehrwerte.map((n) => `${n.name} ${n.wert} ${n.einheit}`).join(', ')}
            </Text>
          ) : (
            <Text style={styles.hinweis} testID={`bestand-profil-fehlt-${i}`}>
              {i18n.t('bestand_profil_fehlt')} {p.fehlendePflichtkern.join(', ')}
            </Text>
          )}
        </View>
      ))}

      {posten.length === 0 && !hinweis ? (
        <Text style={styles.hinweis} testID="bestand-leer">
          {i18n.t('bestand_leer')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', padding: 16 },
  kopf: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  titel: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  knopf: { backgroundColor: '#2E7D32', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6 },
  knopfText: { color: '#FFFFFF', fontWeight: '600' },
  posten: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#2A2A2A' },
  postenKopf: { flexDirection: 'row', justifyContent: 'space-between' },
  postenName: { color: '#FFFFFF', fontWeight: '600' },
  postenMenge: { color: '#90CAF9' },
  naehrwerte: { color: '#BDBDBD', fontSize: 12, marginTop: 2 },
  mhdWarnung: { color: '#FFB74D', fontSize: 12, marginTop: 2 },
  hinweis: { color: '#FFB74D', marginTop: 4 },
});
