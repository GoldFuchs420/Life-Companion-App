/**
 * StatistikScreen (FA-600..603): Zeitraum-Auswertung eines Profils - Starttag
 * + Range-Chips (7/14/28 Tage, FA-600), Zeit + orientierender kcal-Verbrauch
 * je Kategorie (FA-603, NUR Vorlagen-kcal/h) und DGE-Ampel der durchschnitt-
 * lichen taeglichen Zufuhr (FA-601/602, Ampel +/-10 %). FA-341: unvoll-
 * staendige Tage/Fehlwerte erscheinen als kenntliche Hinweise. FA-800:
 * Fehler als Hinweistext statt Absturz. Design dunkel wie Rezeptbuch/Kochen.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { Statistik } from '../../core/statistik/Statistik';
import type { DgeReferenz } from '../../core/nutrition/DgeComparator';
import type {
  EnergieBilanz,
  EnergieBilanzErgebnis,
} from '../../core/nutrition/EnergieBilanz';
import {
  RING_GROESSE,
  balkenZeilen,
  ringSegmente,
} from '../../core/statistik/DiagrammDaten';
import { I18n } from '../../core/i18n/I18n';
import type { KategorieZeile } from '../../core/dao/KategorieDao';
import { bisVon, useStatistik, RANGEN } from './useStatistik';
import { useZeitraumVergleich } from './useZeitraumVergleich';
import type { VergleichZeile } from '../../core/statistik/ZeitraumVergleich';

/** FA-604: Eine Vergleichszeile als Text - "Name: A → B (+delta, +x %)". */
function vergleichText(z: VergleichZeile): string {
  const vorzeichen = z.delta >= 0 ? '+' : '';
  const prozent =
    z.deltaProzent != null
      ? `, ${z.deltaProzent >= 0 ? '+' : ''}${z.deltaProzent} %`
      : '';
  return `${z.name}: ${z.wertA} \u2192 ${z.wertB} (${vorzeichen}${z.delta}${prozent})`;
}

/** FA-611: Energiebilanz-Sektion - Grundumsatz, PAL, Gesamtumsatz, Zufuhr, Bilanz. */
function EnergiebilanzSektion({
  b,
  i18n,
}: {
  b: EnergieBilanzErgebnis;
  i18n: I18n;
}) {
  const richtung =
    (b.bilanz_kcal ?? 0) <= 0
      ? i18n.t('energiebilanz_defizit')
      : i18n.t('energiebilanz_ueberschuss');
  return (
    <View style={styles.vergleichBox} testID="energiebilanz-box">
      <Text style={styles.abschnitt}>{i18n.t('energiebilanz')}</Text>
      {b.grundumsatz_kcal != null ? (
        <Text style={styles.zeilenWert} testID="energiebilanz-grundumsatz">
          {i18n.t('energiebilanz_grundumsatz', { kcal: b.grundumsatz_kcal })}
        </Text>
      ) : null}
      {b.pal != null ? (
        <Text style={styles.zeilenWert} testID="energiebilanz-pal">
          {i18n.t('energiebilanz_pal', { pal: b.pal })}
        </Text>
      ) : null}
      {b.gesamtumsatz_kcal != null && b.gesamtumsatz_zeitraum_kcal != null ? (
        <Text style={styles.zeilenWert} testID="energiebilanz-gesamt">
          {i18n.t('energiebilanz_gesamt', {
            kcal: b.gesamtumsatz_kcal,
            gesamt: b.gesamtumsatz_zeitraum_kcal,
          })}
        </Text>
      ) : null}
      {b.zufuhr_kcal != null ? (
        <Text style={styles.zeilenWert} testID="energiebilanz-zufuhr">
          {i18n.t('energiebilanz_zufuhr', { kcal: b.zufuhr_kcal })}
        </Text>
      ) : (
        <Text style={styles.zeilenWert} testID="energiebilanz-zufuhr">
          {i18n.t('energiebilanz_zufuhr_offen')}
        </Text>
      )}
      {b.bilanz_kcal != null ? (
        <Text style={styles.summe} testID="energiebilanz-bilanz">
          {i18n.t('energiebilanz_bilanz', { kcal: b.bilanz_kcal, richtung })}
        </Text>
      ) : null}
      {b.hinweise.length > 0 ? (
        <View style={styles.hinweisBox} testID="energiebilanz-hinweise">
          {b.hinweise.map((h, i) => (
            <Text key={i} style={styles.hinweis}>
              {h}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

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
  kategorieLader,
  energiebilanz,
}: {
  statistik: Statistik;
  referenz: DgeReferenz;
  i18n?: I18n;
  /** FA-612: Kategorie-Chips (dieselbe Logik wie FA-214 in der Wochenansicht). */
  kategorieLader?: () => KategorieZeile[];
  /** FA-611: Energiebilanz-Kern (optional, z. B. in Tests ohne Profil-DB). */
  energiebilanz?: EnergieBilanz;
}) {
  const { vonText, setVonText, tage, setTage, kategorieId, setKategorieId, ergebnis, laden, viewModel } =
    useStatistik(statistik, referenz, i18n);
  const [kategorien, setKategorien] = useState<KategorieZeile[] | null>(null);

  useEffect(() => {
    if (kategorieLader) {
      try {
        setKategorien(kategorieLader());
      } catch {
        setKategorien(null);
      }
    }
  }, [kategorieLader]);
  const v = useZeitraumVergleich(viewModel, vonText, tage, referenz, i18n);
  const vErgebnis = v.ergebnis;
  const vVergleich = vErgebnis?.vergleich ?? null;
  const vLeer =
    vVergleich != null &&
    vVergleich.gesamtMinuten.wertA === 0 &&
    vVergleich.gesamtMinuten.wertB === 0 &&
    vVergleich.dgeZeilen.every((z) => z.wertA === 0 && z.wertB === 0);
  const r = ergebnis?.ergebnis ?? null;
  const leer = r != null && r.kategorien.length === 0 && r.dge.zeilen.every((z) => z.intake_pro_tag === 0);
  const balken = useMemo(() => balkenZeilen(r?.dge.zeilen ?? []), [r]);
  const ring = useMemo(() => ringSegmente(r?.kategorien ?? []), [r]);

  // FA-611: Energiebilanz zum gewaehlten Zeitraum (rechnet nach "Laden" nach).
  const eb = useMemo(() => {
    if (!energiebilanz || ergebnis == null) return null;
    return viewModel.ladeEnergiebilanz(energiebilanz, vonText, bisVon(vonText, tage));
  }, [energiebilanz, viewModel, vonText, tage, ergebnis]);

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

      {kategorien != null && kategorien.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsLeiste}>
          <TouchableOpacity
            testID="filter-chip-alle"
            style={[styles.chip, kategorieId == null && styles.chipAktiv]}
            onPress={() => setKategorieId(null)}
          >
            <Text style={[styles.chipText, kategorieId == null && styles.chipTextAktiv]}>
              {i18n.t('filter_alle')}
            </Text>
          </TouchableOpacity>
          {kategorien.map((k) => {
            const aktiv = kategorieId === k.id;
            return (
              <TouchableOpacity
                key={k.id}
                testID={`filter-chip-${k.id}`}
                style={[styles.chip, aktiv && styles.chipAktiv]}
                onPress={() => setKategorieId(aktiv ? null : k.id)}
              >
                <View style={[styles.chipDot, { backgroundColor: k.farbe }]} />
                <Text style={[styles.chipText, aktiv && styles.chipTextAktiv]}>{k.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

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
            {balken.map((b, i) => (
              <View key={`${b.nutrient_name}-${i}`} style={styles.balkenZeile} testID={`diagramm-balken-${i}`}>
                <View style={styles.balkenTrack}>
                  <View
                    style={[
                      styles.balkenFuell,
                      { width: `${b.fuellProzent}%`, backgroundColor: b.farbe },
                    ]}
                  />
                </View>
                <Text style={styles.balkenText}>{b.tooltip}</Text>
              </View>
            ))}

            <Text style={styles.abschnitt}>{i18n.t('statistik_kategorien')}</Text>
            {ring.segmente.length > 0 ? (
              <View style={styles.ringWrap} testID="diagramm-ring">
                <Svg width={RING_GROESSE} height={RING_GROESSE} viewBox="0 0 120 120">
                  {ring.segmente.map((s, i) =>
                    s.pfad === '' ? (
                      <Circle
                        key={i}
                        cx={60}
                        cy={60}
                        r={44}
                        stroke={s.farbe}
                        strokeWidth={24}
                        fill="none"
                      />
                    ) : (
                      <Path key={i} d={s.pfad} fill={s.farbe} />
                    ),
                  )}
                </Svg>
                <Text style={styles.ringSumme}>
                  {ring.gesamtMinuten} min
                </Text>
              </View>
            ) : null}
            {ring.segmente.map((s, i) => {
              // FA-612/FA-214: gefilterte Kategorie ausgegraut, Summen bleiben vollstaendig
              const kat = r.kategorien.find((x) => x.name === s.label);
              const gefiltert = kat != null && r.gefilterteKategorieId === kat.kategorie_id;
              return (
                <View
                  key={`${s.label}-${i}`}
                  style={[styles.legendeZeile, gefiltert && styles.gefiltert]}
                  testID={`diagramm-legende-${i}`}
                >
                  <View style={[styles.legendeDot, { backgroundColor: s.farbe }]} />
                  <Text style={styles.zeilenWert}>{s.tooltip}</Text>
                  {gefiltert ? <Text style={styles.filterHinweis}>{i18n.t('filter_gefiltert')}</Text> : null}
                </View>
              );
            })}
            {r.kategorien.length === 0 && r.dge.zeilen.length === 0 ? (
              <Text style={styles.hinweis}>{i18n.t('statistik_leer')}</Text>
            ) : null}
            <Text style={styles.summe} testID="statistik-summe">
              {i18n.t('statistik_gesamt')}:{' '}
              {r.gesamtMinuten} min
              {r.gesamtKcalVerbrauch > 0 ? ` \u2013 ${r.gesamtKcalVerbrauch} kcal` : ''}
            </Text>
          </>
        )
      ) : null}

      {eb?.hinweis ? (
        <Text style={styles.hinweis} testID="energiebilanz-hinweis">
          {eb.hinweis}
        </Text>
      ) : null}
      {eb?.bilanz != null ? <EnergiebilanzSektion b={eb.bilanz} i18n={i18n} /> : null}

      {referenz != null ? (
        <View style={styles.vergleichBox}>
          <Text style={styles.abschnitt}>{i18n.t('statistik_vergleich_von')}</Text>
          <View style={styles.zeile}>
            <TextInput
              style={styles.eingabe}
              testID="statistik-vergleich-von"
              value={v.vonBText}
              onChangeText={v.setVonBText}
              placeholder="2027-01-01"
              placeholderTextColor="#616161"
            />
            {RANGEN.map((n) => (
              <TouchableOpacity
                key={n}
                testID={`statistik-vergleich-range-${n}`}
                style={[styles.chip, v.tageB === n && styles.chipAktiv]}
                onPress={() => v.setTageB(n)}
              >
                <Text style={[styles.chipText, v.tageB === n && styles.chipTextAktiv]}>
                  {i18n.t('statistik_range_tage', { n: String(n) })}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.knopf} testID="statistik-vergleich-laden" onPress={v.laden}>
              <Text style={styles.knopfText}>{i18n.t('statistik_vergleich_laden')}</Text>
            </TouchableOpacity>
          </View>

          {vErgebnis?.hinweis ? (
            <Text style={styles.hinweis} testID="statistik-vergleich-hinweis">
              {vErgebnis.hinweis}
            </Text>
          ) : null}
          {vVergleich != null ? (
            vLeer ? (
              <Text style={styles.hinweis} testID="statistik-vergleich-leer">
                {i18n.t('statistik_vergleich_leer')}
              </Text>
            ) : (
              <>
                {vVergleich.dgeZeilen.map((z, i) => (
                  <Text key={z.name} style={styles.vergleichZeile} testID={`vergleich-dge-${i}`}>
                    {vergleichText(z)}
                  </Text>
                ))}
                {vVergleich.kategorieZeilen.map((z, i) => (
                  <Text key={z.name} style={styles.vergleichZeile} testID={`vergleich-kat-${i}`}>
                    {vergleichText(z)}
                  </Text>
                ))}
                <Text style={styles.summe} testID="vergleich-gesamt">
                  {vergleichText(vVergleich.gesamtMinuten)}
                </Text>
              </>
            )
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
  balkenZeile: { paddingVertical: 3 },
  balkenTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: '#2A2A2A',
    overflow: 'hidden',
  },
  balkenFuell: { height: 10, borderRadius: 5 },
  balkenText: { color: '#BDBDBD', fontSize: 12, marginTop: 2 },
  ringWrap: { alignItems: 'center', marginTop: 8 },
  ringSumme: { color: '#E0E0E0', marginTop: -70, fontWeight: '700' },
  legendeZeile: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  legendeDot: { width: 10, height: 10, borderRadius: 5 },
  vergleichBox: { marginTop: 8 },
  vergleichZeile: { color: '#E0E0E0', paddingVertical: 2 },
  chipsLeiste: { marginTop: 8 },
  chipDot: { width: 10, height: 10, borderRadius: 5 },
  gefiltert: { opacity: 0.4 },
  filterHinweis: { color: '#FFB74D', fontSize: 12, marginLeft: 8 },
});
