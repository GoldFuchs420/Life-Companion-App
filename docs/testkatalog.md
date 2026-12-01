# Test-Katalog: LifeCompanion

> **Status:** Verbindliche Ausgestaltung zu FA-854/855 (M1-Start-Artefakt neben `docs/datamodel.md` und `docs/proxy-api.md`).
> **Geltungsbereich:** Alle Testfälle referenzieren ihre FA-ID (FA-854) und greifen auf die Seed-/Fixture-Konvention aus
> `docs/datamodel.md` (Abschnitt 6/8) zurück (FA-855). Die Gruppen TC-ENE…TC-PRF sind die Grundlage für
> Abnahmekriterium 1 („alle M-Anforderungen laut Test-Katalog bestanden“).

## 1. Zielsetzung und Grundregeln

| # | Regel |
|---|---|
| R1 | **Jeder Testfall trägt seine FA-ID** – damit bleibt das Lastenheft rückverfolgbar (FA-854); FA-IDs ohne Testfall werden in der Traceability (Abschnitt 6) sichtbar |
| R2 | **Determinismus:** alle Tests laufen ohne reale Provider-Netzabrufe; Provider-Antworten kommen aus Fixtures (FA-855), Zeiten werden gefroren (Time-Mocking); keine Abhängigkeit von echtem GPS, Kamera, BLE oder Netz |
| R3 | **Robustheitsfälle sind Pflicht:** für jede Rechenlogik existiert mindestens ein „fehlende Grundlage“-Fall → Eingabeaufforderung statt Absturz (FA-800) |
| R4 | Fixture-Datensätze sind synthetisch; reale Nährwertwerte nur als fachliche Beispielwerte, nie personenbezogene Daten |
| R5 | Testfälle sind automatisiert, sofern technisch möglich; manuelle Prüfpunkte sind explizit als solche gekennzeichnet |
| R6 | Jeder gefundene Fehler erzeugt einen Regressionstestcase, der dauerhaft im Katalog bleibt |

**Testpyramide (Stufen):**

| Stufe | Inhalt | Werkzeug (Voreinstellung) | Umfang |
|---|---|---|---|
| L1 | Unit-Tests: UseCases/Calculation-Services, ViewModel-Selektoren | **Vitest** (TS, native ESM) | schnell, ohne DB/Gerät – deckt die komplette Rechen-Domäne ab |
| L2 | DB-Integration: Migrationen, DAOs, Views, FIFO gegen jedes Migrationslevel | **Vitest** + SQLite-Treiber (in CI `better-sqlite3` als kompatibler Treiber für expo-sqlite-Schemata) | Schema-/FIFO-/Seed-Pflicht |
| L3 | API-Vertragstests gegen das In-App-Backend (Endpunkte + Fehlercodes) | **Vitest** + Fastify `inject()` (keine echten Sockets) | E1–E9 komplett |
| L4 | Provider-Adapter mit aufgezeichneten Fixtures und Golden-Drafts | **Vitest** (Fixture-Loader) | 5 Provider |
| L5 | Component-/UI-Smoke der Kernflüsse | **jest-expo @testing-library/react-native** für Komponenten; **Maestro**-Flows für Geräte-Smoke | Kern-Flüsse 4.1–4.11 |
| L6 | Abnahme-Mapping: Abnahmekriterien 1–14 ↔ Testgruppen | Checkliste (Abschnitt 6) | manuell + automatisiert |

## 2. Berechnungslogik (L1/L2 – UseCases & Calculation-Services)

### TC-ENE · EnergyCalculator (FA-329, O-2)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-ENE-01 | FA-329 | Haferflocken 13 g P / 60 g KH / 7 g F je 100 g | **355,0 kcal/100 g** (Referenz aus `datamodel.md`, kcal-View) |
| TC-ENE-02 | FA-329 | 8 g Ballaststoffe zusätzlich | 355 + 8 × 2 = **371,0 kcal** |
| TC-ENE-03 | FA-329/323 | Alkohol 5 g (Getränk, FA-307) | Faktor **× 7** = 35 kcal zusätzlich, nicht × 9 |
| TC-ENE-04 | FA-329 | kcal-Angabe des Providers 372 vs. berechnet 355 | Abweichung wird als Rückvergleich **angezeigt**, nicht gespeichert (FA-502) |
| TC-ENE-05 | FA-800 | Pflichtkern-Makro fehlt (z. B. Fett NULL) | Kein Absturz: Dialog „Es fehlen Daten: Fett – bitte ergänzen / überspringen / abbrechen“ |
| TC-ENE-06 | FA-329 | Rundung | eine Nachkommastelle, kaufmännisch gerundet; keine kumulierte Rundung über Serien |
| TC-ENE-07 | FA-322 | Werte in µg-normierter Form (13 000 000 statt 13) | identisches Ergebnis wie g-Eingabe |

### TC-UMR · UnitConverter (FA-330–335)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-UMR-01 | FA-331 | 1 TL Öl = 5 ml; 1 EL = 15 ml; 1 Prise = 0,5 ml | aus Seed-`unit_conversion`, exakt |
| TC-UMR-02 | FA-330 | 2 Tassen (alle drei Größen 150/250/330 ml) | entsprechend 300/500/660 ml wählbar |
| TC-UMR-03 | FA-331 | „1 Karotte“, `stueckgewicht_g` = 80 | 80 g; ohne Override greift der Seed-Default, fehlt auch dieser → Nachfrage (FA-334) |
| TC-UMR-04 | FA-331 | Dichte `dichte_g_pro_ml` für ml-Zutat | ml → g über Dichte |
| TC-UMR-05 | FA-334 | Umrechnungsregel fehlt (z. B. „1 Bund“ nicht in Tabelle) | Eingabeaufforderung mit Wertefeld statt erdachter Berechnung (FA-800) |
| TC-UMR-06 | FA-332 | Eingabe „1,5 TL“ (Komma) | 7,5 ml bzw. g über Default-Zutatenfaktor |
| TC-UMR-07 | FA-333 | Mengen-Normierung g/kg, ml/l | intern g/ml; Rezept → 1 Portion → N Portionen (mit TC-POR) |
| TC-UMR-08 | FA-331 | Nutzer-Override (Zutaten-Override) schlägt Seed | Override gewinnt; Zurücksetzen Restore |

### TC-NRM · µg-Normierung und kcal-View-Parität (FA-322, FA-329)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-NRM-01 | FA-322 | mg-Eingabe (Eisen 6 mg) | Speicherung 6 000 000 µg; Anzeige 6 mg |
| TC-NRM-02 | FA-322 | µg-Nährstoffe (B12, Vitamin D, Folsäure) | direkte µg-Erfassung, übliche Einheit µg bleibt Anzeige |
| TC-NRM-03 | FA-322 | Wasser | ML-Einheit bleibt erhalten (nicht normiert) |
| TC-NRM-04 | FA-329 | kcal-View vs. EnergyCalculator | SQL `v_ingredient_kcal_100` == `EnergyCalculator` für alle 1 000 Zufalls-Zutaten; Max-Abweichung 0,1 kcal |
| TC-NRM-05 | FA-327 | „0 / nicht angegeben“ | bewusste 0 unterscheidet sich sichtbar (Statistik) von „fehlt“ (FA-341) |

### TC-REC · RecurrenceResolver (FA-207a–d, FA-213)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-REC-01 | FA-207a | alle *x* Stunden/Tage/Wochen/Monate/Jahre | Instanzfolge exakt nach Intervall inkl. exakter Uhrzeitangaben |
| TC-REC-02 | FA-207a | „jeden 2. Sonntag“ | Intervall 14 Tage + Wochentag Sonntag (Ankerpunkt bleibt Sonntag) |
| TC-REC-03 | FA-207a | „Mo–Fr 07:00“ | 5 Instanzen je Woche, keine Wochenend-Instanz |
| TC-REC-04 | FA-207b | „jeden 31. des Monats“ im Februar | Feb überspringen (mit Kennzeichnung), März liefert |
| TC-REC-05 | FA-207c | „jeden 29.02.“ über Schaltjahre | Nur in Schaltjahren (FA-207c-Regel) |
| TC-REC-06 | FA-207 | mehrere Wiederholungen pro Aktivität | Instanzmenge = Vereinigungsmenge ohne Duplikate |
| TC-REC-07 | FA-207 | absolutes Serien-Ende | Instanzen enden korrekt (Enddatum inklusive) |
| TC-REC-08 | FA-213 | Serienlogik intern | im Systemkalender nur expandierte Einzel-Events; Serien-Record bleibt nur in der App-DB |
| TC-REC-09 | FA-201 | Zeitumstellung DST | Instanz um 07:00 Ortszeit je Tag, keine 06:00/08:00-Verschiebung |
| TC-REC-10 | FA-212 | Serien-Editing V1: Serie als Ganzes bearbeiten | Basisfelder + komplette Regelmenge ersetzt (transaktionell, alles oder nichts); FA-800: unbekannte ID/leerer Titel/Ende vor Start/ungueltige Regel sind strukturierte Fehler; Ganz-Serien-Loeschen raeumt recurrence (FK-Cascade) und calendar_sync (weiche Referenz) mit auf |

### TC-POR · PortionCalculator (FA-302/303/333)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-POR-01 | FA-303 | Rezept (1 Portion) × 4 Portionen | sämtliche Nährwerte × 4 |
| TC-POR-02 | FA-610 | Teilportion 0,5 | × 0,5; Anzeige „0,5 Portionen“ |
| TC-POR-03 | FA-302 | kcal-Anzeige 400–600 | nur Referenz/Anzeige, keine Sperre bei 220 oder 800 kcal |

### TC-AGG · NutritionAggregator (FA-610, FA-341)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-AGG-01 | FA-610 | Intake = Σ Essen-Einträge × Portionen im Zeitraum | je Nährstoff korrekt aggregiert |
| TC-AGG-02 | FA-610 | Serien-Instanzen fallen in den Zeitraum | Instanzen zählen (FA-213), nicht die Serie als Ganzes |
| TC-AGG-03 | FA-341 | Tag mit Lücken (Empfohlen/Optional fehlt) | als „unvollständig erfasst“ markiert, **nicht** als 0 |
| TC-AGG-04 | FA-612 | Kategorie-Filter im Zeitraum X | gefilterte Anteile in Statistiken ausgegraut statt entfernt (FA-612) |
| TC-AGG-05 | FA-328 | Einzel-Lebensmittel-Eintrag ohne Rezept | wird wie Essen-Eintrag aggregiert |

> **Ausgestaltung (Rev. 14, umgesetzt in `tests/db/aggregator.test.ts`):** „fehlt“ = Nährstoff im Katalog, aber keine `ingredient_nutrient`-Zeile (unabhängig von der Stufe, FA-340); eine Zeile mit Wert 0 ist bewusste 0 (TC-NRM-05). Lücken → Tag „unvollständig erfasst“ (`unvollstaendigeTage` + `fehlendeNutrientwerte` mit FA-800-Hinweis); vorhandene Teilwerte werden trotzdem aggregiert. Kategorie-Filter ergänzt `ausgegraut`, `proNutrient` bleibt unangetastet.

### TC-DGE · DgeComparator (FA-601)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-DGE-01 | FA-601 | Profil Alter/Gewicht/Geschlecht → Referenzzeile | passende `reference_dge`-Zeile (nicht hart kodiert) |
| TC-DGE-02 | FA-800 | Altersgruppe ohne Referenzwert | Dialog „Referenzwert fehlt – ergänzen/überspringen“ |
| TC-DGE-03 | FA-602 | Ampellogik | unterhalb / innerhalb / oberhalb mit korrekten Schwellen |
| TC-DGE-04 | FA-601 | Verbindliche DGE-Referenzwerte | Seed `005_reference_dge.sql` gegen DGE/ÖGE 3. Auflage 2025 geprueft (Vitamin A 850/700 µg RAE, Vitamin E 8/8 mg, Vitamin K 70/60 µg, Folat 300 µg FÄ, Jod 150 µg, Kalium/Natrium unisex, Wasser 2600 ml); 44 Zeilen m/w vollstaendig |

> **Ausgestaltung (Rev. 14, umgesetzt in `tests/db/dge.test.ts`):** „innerhalb“ = ± 10 % der Empfehlung (relative Toleranz, K-Default); Altersgruppen-Mapping 15-19 / 19-25 / 25-51 / 51-65 / 65+ aus dem Profil-Alter (K-Default, kein stiller Fallback); fehlende `reference_dge`-Zeile → „Referenzwert fehlt“ (FA-800, TC-DGE-02).

### TC-FEH · Mangel-Prognose und Vorschläge (FA-613/614)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-FEH-01 | FA-613 | Standard-Fenster 14 Tage | Prognose über 14 Tage (2 Wochen) |
| TC-FEH-02 | FA-613 | Fenster-Grenzen 1 und 365 | zugelassen; 0 und 366 abgelehnt mit Hinweis |
| TC-FEH-03 | FA-613 | Bedarf × Fenster − geplante Zufuhr | Deckung je Nährstoff korrekt inkl. Serien-Instanzen |
| TC-FEH-04 | FA-614 | Vorschlagsreihenfolge | 1. vorrätig → 2. lokal gespeicherte → 3. externe Suche |
| TC-FEH-05 | FA-614 | Vorschlags-Übernahme | Tap → Essen-Eintrag an gewähltem Tag; erscheint sofort im Rezeptbuch (FA-362) |
| TC-FEH-06 | FA-341 | Lücken-Tage im Fenster | gekennzeichnet, nicht als 0 gezählt |

## 3. Datenhaltung, Bestand, Kalender (L2)

### TC-FIF · Bestand & FIFO (FA-400–406)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-FIF-01 | FA-401 | zwei Käufe (Karotten 500 g, dann 300 g); Kochen verbraucht 600 g | 500 g Posten → 0, dann 100 g vom zweiten; Reihenfolge korrekt |
| TC-FIF-02 | FA-401 | Verbrauch > Bestand | Deckungslücke angezeigt; Bestand nie sichtbar negativ |
| TC-FIF-03 | FA-402 | Bestandsposten ohne Nährwertprofil | lokale Suche → Provider → manuelle Anlage; leerer Zustand bleibt nutzbar |
| TC-FIF-04 | FA-404 | MHD: läuft in 3 Tagen ab / abgelaufen / kein MHD | Warnliste korrekt: „läuft bald ab“ und „ist abgelaufen“; ohne Datum keine Warnung |
| TC-FIF-05 | FA-406 | Wochenplan (inkl. „jeden 2. Sonntag“-Serie) − Bestand | Fehlbestandsliste deckt alle Zutaten × Portionen inkl. Rohmengen (FA-335) |
| TC-FIF-06 | FA-406 | Fehlbestandsliste per Tap → Einkauf | Positionen in Erfassungsmaske übernommen (FA-400/407) |
| TC-FIF-07 | FA-407 | Einkauf mit Markt/Produktkategorie/Menge/Preis; Felder leer gelassen | App blockiert nicht (FA-800); spätere Vervollständigung möglich |
| TC-FIF-08 | FA-408 | bereits gekaufte Zutat erneut erfassen | Marktvorschlag aus Historie (zuletzt/ø günstigster), jederzeit änderbar |
| TC-FIF-09 | FA-409 | Preis-/Mengenverlauf über mehrere Einkäufe | Linien-/Balkenverlauf nur aus eigenen Daten (O-6); keine Online-Abfrage |

### TC-OVR · Prioritäten & Überlappungen (FA-203, FA-211)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-OVR-01 | FA-202/203 | zwei überlappende Aktivitäten | nebeneinander dargestellt + Warnhinweis (nicht verhindert) |
| TC-OVR-02 | FA-211 | Priorität „beschäftigt“ im Konflikt | löst Warnung + Hervorhebung aus |
| TC-OVR-03 | FA-211 | „verfügbar“/„abwesend“ | nur Farbe/Anzeige, keine Berechnungslogik |
| TC-OVR-04 | FA-214 | Kategorie-Filter (Chips) | ungefilterte Termine ausgegraut, Layout/Zeilen bleibt |

### TC-KAL · Systemkalender-Sync (FA-200/201/213)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-KAL-01 | FA-200 | Kalender „LifeCompanion“ fehlt auf Gerät | wird angelegt; ohne Kalender-Berechtigung Hinweis statt Absturz (FA-800) |
| TC-KAL-02 | FA-201 | LWW pro Instanz | später geschriebene Änderung gewinnt; Konflikt dokumentiert |
| TC-KAL-03 | FA-213 | Serien-Aktivität synchronisieren | Systemkalender enthält N Einzel-Events; Serienquelle bleibt App-DB |
| TC-KAL-04 | FA-201 | Sync-Wiederholung | idempotent: zweiter Lauf erzeugt keine Dubletten |
| TC-KAL-05 | FA-201 | Änderung außerhalb der App (am Systemkalender) | wird erkannt, LWW abgeglichen; fehlende Grundlagen → Hinweis |

### TC-DBC · DB-Integration (FA-850–853; gemäß `datamodel.md` §7/8)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-DBC-01 | FA-850 | Migrationen jedes Levels (0001 → aktuell) gegen frische Datei | alle Levels fehlerfrei; `db_meta.schema_version` korrekt |
| TC-DBC-02 | FA-850 | Migration auf bestehender Datei (alte Version → neu) | keine Umstrukturierung alter Dateien; neuer Migrations-Schritt läuft transaktionell |
| TC-DBC-03 | FA-852 | Profil anlegen | alle Katalog-Tabellen mit Seed gefüllt; `db_meta.seed_version` gesetzt |
| TC-DBC-04 | FA-852 | Seed zweimal einspielen | idempotent, keine Dubletten |
| TC-DBC-05 | FA-853 | Seed-Datei fehlt/beschädigt | Tabellen leer angelegt, App läuft, Hinweis bietet Re-Import (FA-800) |
| TC-DBC-06 | FA-851 | zwei Profile parallel | strikte Isolation; Profilwechsel = DB-Wechsel; keine Inhalts-Leckage (kein Datenübergriff) |
| TC-DBC-07 | FA-851 | Profil löschen | Datei vollständig entfernt; Eintrag in `app.db.profile_registry` mitgelöscht |
| TC-DBC-08 | FA-329/322 | kcal-View-Parität (siehe TC-NRM-04) auf echtem Schema | identisch |
| TC-DBC-09 | FA-507 | `provider_consent`-Seed | alle Provider mit `akzeptiert_am = NULL` |
| TC-DBC-10 | FA-851 | Laufzeit-Verbindungen | max. 2 offene Verbindungen (app.db + aktives Profil) |
| TC-DBC-11 | FA-100 | Profil umbenennen | NUR der Anzeigename aendert sich (ID/DB-Datei/Daten unberuehrt); FA-800: leerer/zulanger Name (max. 80) und unbekannte ID sind strukturierte Fehler; aktives Profil zieht sofort nach |

## 4. In-App-Backend (L3/L4 – gemäß `proxy-api.md`)

### TC-API · Vertragstests E1–E9

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-API-01 | FA-500 | Backend startet, bindet nur 127.0.0.1 | keine LAN-Schnittstelle; Port = App-Vorgabe |
| TC-API-02 | FA-506 | Handshake mit passender Version | E1-OK mit `apiVersion`; Folge-Endpunkte offen |
| TC-API-03 | FA-506 | Handshake mit falscher Major-Version | Hinweis, alle anderen Endpunkte blockiert |
| TC-API-04 | FA-500 | Backend deaktiviert | App läuft komplett, lokale/manuelle Erfassung (Abnahme 6) |
| TC-API-05 | FA-507 | Suche ohne Einwilligung | Fehler `CONSENT_REQUIRED` mit `fallback: einwilligung_einholen` |
| TC-API-06 | FA-507 | Suche nach Widerruf | `CONSENT_REVOKED`, kein erneuter Abruf |
| TC-API-07 | FA-508 | Offline-Suche mit Cache | Cache-Ergebnis `fromCache: true` mit originalem `queriedAt`; ohne Treffer → `OFFLINE` |
| TC-API-08 | FA-508 | Hintergrund-Verkehr | kein einziger Netz-Call ohne Nutzeraktion (beobachtetes Netzprotokoll im Test) |
| TC-API-09 | FA-503 | PARSE_FAILED / NOT_FOUND / TIMEOUT | strukturierter Fehler mit Fallback-Hinweis; kein Crash |
| TC-API-10 | FA-501 | Draft-Vorbefüllung | aus SearchResult wird Maske 1:1 vorbelegt; Commit nur per Nutzer |
| TC-API-11 | FA-505 | Anfragen protokolliert | Log-Zeile mit Provider-ID, Suchbegriff, Status, Dauer, Cache-Hit; keine Nutzerdaten |
| TC-API-12 | FA-502 | Standard-Reihenfolge | Nährwert-Default OFF; Rezept nur bei `rewe`; Provider separat wählbar (E6/E7) |

### TC-PRV · Provider-Adapter-Fixtures (FA-502/504)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-PRV-01 | FA-502 | OFF/USDA/naehrwertrechner/fddb/rewe: je Provider eine aufgezeichnete Suche | Draft passt zu Golden-Datei (`Fixture-HTML/JSON` → erwartetes Draft-JSON) |
| TC-PRV-02 | FA-503 | simulierte geänderte Website-Struktur (Fixture „broken“) | PARSE_FAILED, kein still falsches Ergebnis |
| TC-PRV-03 | FA-502/508 | Attribution | `sourceUrl`, OFF-Pflicht-Namensnennung übernommen |
| TC-PRV-04 | FA-504 | neuer Mock-Provider | nur Backend-Erweiterung, keine App-Änderung nötig |
| TC-PRV-05 | FA-410 | Barcode-Lookup EAN mit OFF-Fixture | Zutaten-Draft mit Barcode-Feld gefüllt; kein Treffer → NOT_FOUND (kein Dialog) |
| TC-PRV-06 | FA-502 |  Netz-Stub: Verbindungen nur zu registrierten Provider-Hosts beim Suchvorgang |

## 5. Schnittstellen und UI (L5)

### TC-EXP · Export/Import (FA-104; Basis für FA-911)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-EXP-01 | FA-104 | Export eines Profils | JSON-Bundle inkl. Versionsangabe aus `db_meta` |
| TC-EXP-02 | FA-104 | Import auf leerer Installation | alle Profildaten inkl. Kalender-Einträge rekonstruiert (Abnahme 7) |
| TC-EXP-03 | FA-104 | Bundle-Versionskonflikt | Hinweis statt Halbaufnahme; Abbruch sauber |
| TC-EXP-04 | FA-104 | invalide Bundle-Datei | klarer Fehlerhinweis, kein Absturz (FA-800) |
| TC-EXP-05 | FA-103 | Zwei-Profile-Vergleich | Statistiken, Kategoriezeit, kcal ø korrekt nebeneinander |

### TC-UI · UI-Smoke (Maestro-Flows, jeweils Ablauf 4.x)

| ID | FA | Fluss | Prüfpunkte |
|---|---|---|---|
| TC-UI-01 | FA-852/851/101 | 4.1 Erstnutzung | Seed vorhanden; Profil-Anlage; Wechsel |
| TC-UI-02 | FA-304/305/501 | 4.2 Rezept anlegen | lokal → Provider-Draft → Maske → Commit; Loop pausierbar/abbrechbar (lokal + Maske umgesetzt: `src/view/rezept/`; Provider-Draft folgt mit der Such-UI) |
| TC-UI-03 | FA-303/FA-205–207 | 4.3 Essen planen | Portionsabfrage; Wiederholungen; Kategorie/Priorität |
| TC-UI-04 | FA-360–363 | 4.4 Rezeptbuch | Range bis 1 Jahr; Tages-Summen; Vorschläge sichtbar |
| TC-UI-05 | FA-400–407 | 4.6 Einkauf/Bestand | FIFO-Anzeige; MHD-Warnliste; Einkaufsplanung-Übernahme |
| TC-UI-06 | FA-300/302/324 | 4.7 Kochen | Rezept-Vorschlag; Teilschritte; Nährwertdetails |
| TC-UI-07 | FA-600–602 | 4.8 Statistik | Diagramme; DGE-Ampel; Vergleich zweier Zeiträume |
| TC-UI-08 | FA-104 | 4.9 Export/Import | Round-Trip am Gerät |
| TC-UI-09 | FA-202/204/214 | Wochenansicht | Swipe/KW-Navigation; Kategorie-Filter ausgegraut |
| TC-UI-10 | FA-106 | Sprachwechsel | DE/EN/FR/IT/ES direkt; ohne Datenverlust (Abnahme 13) |
| TC-UI-11 | FA-500/508 | Backend aus / Flugmodus | voll nutzbar; Offline-Hinweis statt Fehler (Abnahme 6/14) |
| TC-UI-12 | FA-410 | Barcode manuell | per Tastatureingabe; Draft-Vorbefüllung; Commit am Nutzer |

### TC-I18N · Mehrsprachigkeit (FA-106)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-I18N-01 | FA-106 | alle 5 Sprachen | alle Kern-Views übersetzt; Flaggen-Umschalter wirksam |
| TC-I18N-02 | FA-106 | fehlende Übersetzung | sichtbarer Fallback Deutsch (keine rohen Keys) |
| TC-I18N-03 | FA-106 | Währung pro Profil | Anzeige folgt Profil-Einstellung (Standard EUR) |

### TC-PRF · Performance & Barrierefreiheit (NFA, FA-900–903)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-PRF-01 | FA-202 | 500 Aktivitäten in einer Woche | flüssiges Scrollen (lazy render, FlashList) |
| TC-PRF-02 | FA-360 | Rezeptbuch 365 Tage | virtualisiert, keine Verzögerung beim Scrollen |
| TC-PRF-03 | FA-903 | TalkBack / Kontrast / 48 dp | Kern-Flüsse bedienbar; Mindest-Touch-Ziele |
| TC-PRF-04 | FA-902 | Undo beim Löschen | Aktion rückholbar |

### TC-START · Backend-Startprozess (FA-500, P1/P9; nodejs-mobile-Anbindung)

| ID | FA | Fall | Erwartet |
|---|---|---|---|
| TC-START-01 | FA-500/P1 | Start mit app-gewähltem Port (0 = freier Port) | lauscht ausschließlich auf 127.0.0.1, meldet Port zurück; zweiter Start idempotent (gleiche Instanz) |
| TC-START-02 | FA-505/506 | Client-Handshake gegen den gestarteten Server; danach Stopp | Handshake ok; nach Stopp HandshakeFehler mit fallback `app_ohne_backend` (FA-800); Wiederanlauf möglich |
| TC-START-03 | FA-800 | Start-Fehler (Adapter-Fabrik wirft) | strukturierter BackendStartFehler (`START_FEHLGESCHLAGEN`), Zustand `gescheitert`, Neustart mit funktionierender Fabrik läuft |

## 6. Deterministische Fixtures (FA-855)

Alle L1–L4-Tests arbeiten aus dem Seed plus dem nachfolgenden synthetischen Satz; jede Fixture liegt versioniert
unter `tests/fixtures/` (JSON/SQL), keine zur Laufzeit generierten Werte:

| Fixture | Inhalt | Determinismus-Zweck |
|---|---|---|
| `fx-profile-test` | Profil „Test“: Geburtsdatum 1990-01-01, 70 kg, 175 cm, männlich, Aktiv-Level moderat | fester DGE-Vergleichssatz (FA-601) |
| `fx-haferflocken` | 13 g P / 60 g KH / 7 g F je 100 g (µg-normiert); TC-ENE-02 ergänzt 8 g Ballaststoffe | kcal-Parität 355,0 kcal (TC-ENE-01/TC-NRM-04); mit Ballaststoffen 371,0 (Atwater O-2) |
| `fx-karotte` | Basis-Einheit g, `stueckgewicht_g` = 80, umrechnungslos sonst | Stück-/Override-Pfad (TC-UMR-03/08) |
| `fx-karotte-500g-300g` | zwei Einkäufe mit MHD-Datumsset | FIFO-/MHD-Fälle (TC-FIF-01/04) |
| `fx-pizza` | 2 Teilschritte, 3 Zutatenzeilen (1 unresolved beim Import) | Rezept-Draft/Loop-Fälle (FA-300/305) |
| `fx-serien-set` | Aktivitäten mit 5 Wiederholungs-Mustern (alle §207-Typen) über 2026 | Resolver-Goldenliste je Muster (TC-REC-01…07) |
| `fx-week-500` | synthetische Woche mit 500 Aktivitäten (Generator mit festem Seed) | Performance TC-PRF-01 |
| `fx-bundle-ok` / `fx-bundle-broken` | Export-Bundle: gültig (im Test per `exportiereProfil` erzeugt) / falsche Version / korrumpiert (per JSON-Mutation) | TC-EXP-01…04 |
| `fx-provider-*` (5 Stück) | aufgezeichnete Provider-Antworten (HTML/JSON) + erwartetes Draft-JSON | TC-PRV, ohne Netz |
| `fx-barcode-ean` | gültige EAN + Nicht-Treffer-EAN | TC-PRV-05 |

Statistik-Erwartungen („ø pro Tag“, DGE-Ampel) werden als **erwartete Zahlenwerte** je Fixture
hinterlegt („Golden Values“), um Regressionen sichtbar zu machen (FA-855).

## 7. Traceability: Abnahmekriterien ↔ Testgruppen (FA-854)

| Abnahme | Inhalt (kurz) | abdeckt |
|---|---|---|
| 1 | M-Anforderungen bestanden | alle TC-Gruppen (alle FA mit Priorität M) |
| 2 | Wochenansicht Performance/KW | TC-PRF-01, TC-UI-09 |
| 3 | Rezept ≤ 3 min anlegbar | TC-UI-02, TC-API-10 |
| 4 | Profilwechsel = DB-Wechsel | TC-DBC-06/07, TC-UI-01 |
| 5 | FIFO korrekt | TC-FIF-01/02 |
| 6 | Backend deaktivierbar | TC-API-04, TC-UI-11 |
| 7 | Export/Import Round-Trip | TC-EXP-01/02, TC-UI-08 |
| 8 | Android 10+ / 400–600 kcal Anzeige | TC-PRF-03, TC-POR-03, TC-UI-* auf Referenzgerät |
| 9 | Mangel-Prognose + Übernahme | TC-FEH-01…06, TC-UI-04 |
| 10 | Kategorie-Filter | TC-OVR-04, TC-AGG-04 |
| 11 | Rezeptbuch-Range/Vorschläge | TC-UI-04, TC-PRF-02 |
| 12 | Einkaufsplanung | TC-FIF-05/06/07 |
| 13 | Sprachwechsel 5 Sprachen | TC-I18N-01…03, TC-UI-10 |
| 14 | Datenschutz/Offline-Verhalten | TC-API-05–08, TC-PRV-06, TC-UI-11 |

## 8. Ausführung und CI

- **Stufen/Targets:** `test:unit` (L1), `test:db` (L2), `test:api` (L3), `test:provider` (L4), `test:ui` (L5, lokal am Gerät/Emulator), Coverage-Ziel **L1 ≥ 90 %** für UseCases/Calculation-Services; für UI/Adapter kein hartes Metrik-Ziel, aber Pflicht-Case der obigen Tabellen.
- **PR-Check:** L1–L4 laufen auf jeden Pull-Request (Vitest, headless); L5-Flows laufen lokal/Emulator — im CI optional per Android-Emulator-Job.
- **Fehlerdatenbank:** reale Fehler werden als Regressionstestcase in der betroffenen TC-Gruppe dokumentiert (R6).
- **Geräte-Matrix (Voreinstellung):** Android-Emulator-API 29 und API 35; physisches Referenzgerät für finale Abnahmeläufe.

## 9. Offene Punkte (betreffen Ausgestaltung im Detail)

| # | Frage | Voreinstellung bis Klärung |
|---|---|---|
| F-1 | Testframework für L1–L4: Vitest (Voreinstellung) oder Jest überall? | Vitest für Logik/DB/API, jest-expo nur für Komponenten-Smoke |
| F-2 | UI-Smoke-Werkzeug: Maestro (Voreinstellung) oder Appium-Barrierefreiheit? | Maestro |
| F-3 | Coverage-Schwelle L1: 90 % (Voreinstellung) oder strenger/locker? | 90 % |
| F-4 | CI-Plattform: GitHub Actions (Voreinstellung)? | GitHub Actions |
| F-5 | Umfang der automatisierten UI-Flows: alle 12 TC-UI-Fälle oder nur M-Kern (01/02/05/09/11)? | M-Kern automatisiert, Rest manuell skriptgeprüft |
| F-6 | Verwaltung des USDA-API-Keys (Backend-Config-Datei)? | Key nicht in Tests nötig (Fixtures), Konfiguration später |

> **Stand (Rev. 63):** Audit Rev. 58: sechs FA-Gruppen mit fehlender UI-Ebene als Issues #193–#199 erfasst (Details im Lastenheft, Abschnitt Umsetzungsstand). Rev. 59: FA-101/102-UI Profildaten-Editor umgesetzt (Issue #195). Rev. 60: FA-106-UI Einstellungen-Maske umgesetzt (Issue #196). Rev. 61: FA-208/209-UI Vorlagen umgesetzt (Issue #194). Rev. 62: FA-207-UI Wiederholungen beim Anlegen umgesetzt (Issue #193). Rev. 63: FA-001-Rest Verwaltungs-UI umgesetzt (Issue #198, Issue #193-Batch abgeschlossen). F-1 und F-4 sind aktiv umgesetzt (Vitest + GitHub Actions auf jeden PR, node 22); F-2/F-3/F-5/F-6 folgen den Voreinstellungen ohne Änderung.

## 10. Umsetzungsstand der TC-Gruppen

Automatisierte Abdeckung nach dem Maestro-Erweiterungs-Durchlauf (Rev. 63, 365 Tests in CI; Coverage-Report optional per `npm run test:coverage`):

| TC-Gruppe | Automatisiert in | Status |
|---|---|---|
| TC-ENE (5) | `tests/unit/energy.test.ts` | umgesetzt |
| TC-UMR | `tests/unit/unitConverter.test.ts` | umgesetzt |
| TC-NRM (04/05) | `tests/db/schema.test.ts`, `tests/db/dao.test.ts` + Lücken-Semantik im Aggregator | umgesetzt |
| TC-REC (9) + TC-REC-10 (FA-212) | `tests/unit/recurrence.test.ts` + `tests/db/aktivitaetBearbeiten.test.ts` (`src/core/aktivitaet/AktivitaetBearbeiten`) | umgesetzt: Resolver-Regeln (TC-REC-01..09) sowie Serien-Editing V1 - Serie nur als Ganzes: Basisfelder + komplette Regelmenge ersetzt (transaktional BEGIN/COMMIT mit Rollback), Regel-Validierung (Intervall >= 1, Wochentage-Liste, Monatstag 1..31, Jahrstag MM-TT inkl. Schaltjahr-Probe), Ganz-Serien-Loeschen inkl. calendar_sync-Aufraeumen; UI: Tap auf eine Instanz oeffnet den Bearbeiten-Dialog mit Vorbefuellung (`details()`), Regel-Chips mit Entfernen, Regel-Hinzufuegen, Loeschen erst nach zweitem Tap |
| TC-POR (3) | `tests/unit/portion.test.ts` | umgesetzt |
| TC-FIF (Teil 01–04) | `tests/db/stock.test.ts` | umgesetzt |
| TC-AGG (5) | `tests/db/aggregator.test.ts` | umgesetzt |
| TC-DGE (4) | `tests/db/dge.test.ts`, `tests/db/dgePruefung.test.ts`, `tests/unit/nutritionHelpers.test.ts` | umgesetzt (TC-DGE-04: verbindliche FA-601-Pruefung der Seed-Werte) |
| TC-OVR (01–04) | `tests/db/activity.test.ts` | umgesetzt |
| FA-208/209 (Vorlagen), FA-603 (Aktivitätsstatistik) | `tests/db/activity.test.ts` | umgesetzt (Testfälle am Code über TC-OVR/FA-603-Namen) |
| TC-KAL (01–05) | `tests/db/calendarSync.test.ts` | umgesetzt (Fake-Kalender über den SystemCalendarPort; LWW-Semantik siehe Anhang C, T-8 des Lastenhefts) |
| TC-API (01–12, Kern) | `tests/backend/proxy.test.ts` (Fastify `inject`, FakeAdapter statt Netz) | Kern umgesetzt: Loopback-Bind (01), Handshake ok/Block nach falscher Major (02/03), deaktivierter Provider (04), CONSENT_REQUIRED/REVOKED ohne Adapter-Abruf (05/06), Cache-Offline-Pfad (07), kein Hintergrund-Verkehr (08), PARSE_FAILED/NOT_FOUND-Barcode (09), Draft-Vorbefüllung E6/E7 (10/12), Anfrage-Protokoll (11); echte Provider-Fixtures folgen in TC-PRV |
| TC-PRV (01–06) | `tests/backend/providers.test.ts` (Fixtures + Golden-Drafts pro Provider, kein Netz FA-854/855) | umgesetzt: Golden-Drafts OFF/USDA/fddb/naehrwertrechner/rewe (01), PARSE_FAILED bei unlesbaren Seiten (02), Attributions-/Quellpflicht (03), Standard-Registry + USDA ohne Key (04), Barcode Treffer/Fehlbelegung (05), Host-Whitelist + HTTP-Fehler strukturiert (06) |
| TC-FEH (01–06) | `tests/db/mangelPrognose.test.ts` + `tests/db/mangelUebernahme.test.ts` (`MangelPrognose`, `MangelViewModel`, FA-613/614/FA-362) | umgesetzt: Standard-Fenster 14 Tage (01), Fenster-Grenzen 1–365 mit Hinweis statt Absturz (02), Bedarf × Fenster − geplante Zufuhr inkl. Serien-Instanzen (03), Vorschlagsreihenfolge vorrätig → lokal → extern (04), Tap-Übernahme als essen_zutat-Aktivität am gewählten Tag mit sofortigem Prognose-Nachzug, externer Vorschlag nur über Suche (FA-507), FA-800-Hinweise bei Menge/Zutat/Fenster (05), Lücken-Tage gekennzeichnet / unvollständig ≠ 0 (06) |
| FA-505/506 (Backend-Client, Handshake-Retry) | `tests/backend/backendClient.test.ts` | umgesetzt: Handshake mit 5 Versuchen und verdoppelndem Backoff, Major-Mismatch blockiert (VERSION_MISMATCH), Dauer-Scheitern → `HandshakeFehler` mit Fallback `app_ohne_backend` (FA-800), `anforden()` reicht Fehlerkoerper strukturiert durch; Loopback-Integrationstest gegen den echten Proxy-Server |
| TC-EXP (01–04) | `tests/db/exportImport.test.ts` (`ExportRepository`, FA-104) | umgesetzt: Export-Bundle inkl. schema_version aus db_meta (01), Round-Trip auf frischer Installation inkl. Kalender-Eintraege (02), Versionskonflikt → Hinweis statt Halbaufnahme (03), invalide Datei → klarer Fehler statt Absturz (FA-800, 04) |
| TC-EXP-05 (FA-103, Zwei-Profile-Vergleich) | `tests/db/profilVergleich.test.ts` (`ProfilVergleich`/`profilSeite`) | umgesetzt: zwei Profil-DBs nebeneinander – Statistiken (Gesamtzeit, kcal-Verbrauch aus Vorlagen kcal/h), Kategoriezeit je Profil, kcal ø/Tag via Atwater (O-2); unvollständig erfasste Tage kenntlich gemacht statt stiller 0-Durchschnitte (FA-341/FA-800) |
| TC-START (01–03) | `tests/backend/backendStart.test.ts` (`BackendStartProzess`, FA-500 P1/P9) | umgesetzt: 127.0.0.1-Bind mit freiem Port, idempotenter Start (01), BackendClient-Handshake gegen den echten Server + Stopp → FA-800-Fallback `app_ohne_backend` + Wiederanlauf (02), strukturierter BackendStartFehler statt Absturz (03); nodejs-mobile-Glue bleibt dünn und ruft nur `starten()`/`stoppen()` |
| TC-I18N (01–03, Grundlage) | `tests/unit/i18n.test.ts` (`src/core/i18n/I18n.ts`, FA-106) | umgesetzt: fünf Sprachen DE/EN/FR/IT/ES mit Vollständigkeits-Check je Schüssel (01), Deutsch-Fallback bei fehlender Übersetzung statt roher Keys + Sprachwechsel zur Laufzeit (02), Währung folgt Profil-Einstellung (Standard EUR, Intl mit FA-800-Fallback) (03); die Maestro-Flows bleiben bei TC-UI-10 |
| TC-DBC (01–09) | `tests/db/schema.test.ts`, `tests/db/dbCompat.test.ts` (`seedCheck`, `ProfilVerwaltung`) | umgesetzt: Migrationen auf frischer Datei + Upgrade-Pfad auf bestehender Datei, neue Schritte transaktionell mit komplettem Rollback (01/02), Seed nach Profil-Anlage + Idempotenz (03/04), fehlende Seeds → FA-800-Re-Import-Hinweis statt Absturz (05), Profil-Isolation (06), Profil-Löschung inkl. Datei-Callback, letztes Profil bleibt bestehen (07), kcal-View-Parität (08), `provider_consent` NULL (09); |
| TC-UI (Vorbereitung) | `tests/unit/wochenansichtViewModel.test.ts` + `tests/db/wochenansichtIntegration.test.ts` (MVVM-Kette bis SQLite; `src/view/wochenansicht/`: WochenansichtViewModel, useWochenansicht, WochenansichtScreen) | Vorbereitung umgesetzt: ISO-Kalenderwoche inkl. Jahresgrenzen (FA-204), Mo–So-Rahmen, Tagesgruppierung mit Starttag-Regel, Tagessummen, Woche-zurück/vor, gefilterte Instanzen ausgegraut statt entfernt (FA-214), FA-800-Lade-Hinweis im Hook; die Maestro-Flows (TC-UI-01–12) bleiben Geräte-Fälle |
| TC-UI-02 (Vorbereitung, FA-301/302/305 Rezept-Anlegen lokal) | `tests/db/rezeptAnlegen.test.ts` (`src/core/rezept/RezeptAnlegen`, `RezeptAnlegenViewModel`, `RezeptAnlegenScreen`) | Vorbereitung umgesetzt: Grunddaten (Titel, Typ-Chips, Schritte) + Zutatenzeilen (FA-301/302, gilt für EINE Portion), FA-305-Loop über alle Zeilen mit Pflichtkern-Prüfung (FA-340: fehlende Pflichtkern-Zeilen kenntlich, naechsteOffene führt zum ersten Engpass), Speichern auch mit Lücken möglich und meldet sie kenntlich (FA-341), FA-800-Hinweise bei leerem Titel/Menge 0/unbekannter Zutat; der Provider-Draft-Zweig folgt mit der Such-UI |
| TC-UI-04 (Vorbereitung, FA-360–363 Rezeptbuch) | `tests/db/rezeptbuch.test.ts` (`src/core/rezeptbuch/Rezeptbuch`, `RezeptbuchViewModel`, `RezeptbuchScreen`) | Vorbereitung umgesetzt: Tagesliste 1–365 Tage mit FA-800-Range-Fehler (FA-360), Serien-Instanzen tagesweise inkl. Portionen (FA-361), Tages-Summen mit DGE-Ampel über die Pflichtkern-Zeilen, Lücken-Tage kenntlich (FA-341), gelöschte Rezept-Referenz bleibt sichtbar mit FA-363-Hinweis statt Absturz, kcal abgeleitet (Atwater FA-329); Range-Chips 1/2/4 Wochen + 1 Jahr; die Maestro-Flows bleiben Geräte-Fälle |
| Bootstrap-E2: Migrations-/Seed-Bundle | `tests/db/bundle.test.ts` (`src/core/db/bundle.ts`, erzeugt von `tools/erzeugeBundle.mjs`) | umgesetzt: Parität Bundle ↔ migrations/seed (FA-850..853), frische Datei vollständig (schema_version 0002, seedStand vollständig, provider_consent NULL); die RN-Laufzeit migriert/seeded ohne node:fs |
| Bootstrap-E2: Startübergabe (FA-500/505/507) | `tests/backend/bootstrapUebergabe.test.ts` (`BootstrapUebergabe`) | umgesetzt: E2-Payload aus app.db – Voll-Spiegel der Provider mit app_settings-Overrides (P5), nur erteilte Einwilligungen gesendet (provider_consent, FA-507), Round-Trip über echten Server (accepted, effectiveConsents, E3-Spiegel), FA-800-BootstrapFehler mit Fallback `app_ohne_backend` |
| Datenquelle (Live-Verdrahtung, Profil-Wechsel) | `tests/db/datenquelle.test.ts` (`src/app/Datenquelle.ts`) | umgesetzt: Erstinbetriebnahme über das Bundle (Standardprofil `p-1`), `aktiv_profil` in app_settings inkl. Neustart, Profil-Wechsel isoliert (TC-DBC-06), Anlegen/Löschen mit FA-800-Regeln (`LETZTES_PROFIL`/`PROFIL_UNBEKANNT`, Löschung des aktiven Profils fängt auf Rest-Profil ab), FA-853-Seed-Hinweis mit Weiterbetrieb, versionsbewusste Migrationen (FA-850), Profil-Wechsel-UI (FA-852: Profil-Chips im WochenansichtScreen, App ruft `wechseln()` und erzeugt die Lader neu); Wochenansicht-/Kategorie-Lader loesen den Profil-Treiber bei JEDEM Aufruf frisch auf – ein vor einem Wechsel erzeugter Lader folgt dem neuen aktiven Profil statt still die alte DB zu lesen (FA-800-Sicherheit, Test 'Lader folgen dem aktiven Profil') |
| FA-214 Filter-Chips (Wochenansicht-UI) | `tests/db/kategorieFilter.test.ts` (`src/core/dao/KategorieDao`, `src/app/Datenquelle.kategorieLader`, `WochenansichtScreen`) | umgesetzt: 7 Seed-Kategorien in Anzeige-Reihenfolge über `kategorieLader()` (frisch je Aufruf), Chip-Flow durch die MVVM-Kette – Auswahl einer Kategorie setzt `gefiltert = true` auf deren Instanzen (Ausgrauen statt Entfernen), Tages- und Wochensummen bleiben vollständig, 'Alle' setzt den Filter zurück; FA-800: Kategorie-Lader-Fehler -> leere Chip-Leiste statt Absturz; Maestro-Flows bleiben Geräte-Fälle |
| Kochen-Planung (FA-300/302/303/324) | `tests/db/kochenPlanung.test.ts` (`src/core/kochen/KochenPlanung`) | umgesetzt: Rezept-Vorschlaege mit abgeleiteten kcal je Portion (Atwater-View FA-329), sequenzielle Teil-Aktivitaeten im Zeitraum-Block (FA-300: Schritte mit Dauer laufen ab Start, Schritte ohne Dauer teilen Restzeit bis Ende, Ueberschreitung -> Hinweis statt Absturz), Portionszahl skaliert nur die Gesamtanzeige (FA-303, Rezept gilt fuer eine Portion FA-302), 400-600 kcal nur Anzeige (TC-POR-03), FA-341-Luecken als Hinweise mit Weiterbetrieb, `uebernehmen()` legt EINE essen_rezept-Aktivitaet an (Aggregator-Lesebasis FA-610), FA-800-Strukturfehler `REZEPT_UNBEKANNT`/`PORTIONEN_UNGUELTIG` |
| Kochen-Flow-UI (FA-300/303, MVVM) | `tests/db/kochenViewModel.test.ts` (`src/view/kochen/`: KochenViewModel, useKochen, KochenScreen; `Datenquelle.kochenPlanung()`/`kochenKategorieId()`) | umgesetzt: Vorschlagsliste mit abgeleiteten kcal, Portions-/Start-Eingabe mit Plan-Vorschau, FA-800-Mapping der KochenFehler-Codes auf I18n-Hinweise (alle 5 Sprachen), FA-322-Anzeigezeilen in ueblichen Einheiten (Eiweiss -> mg), Uebernehmen legt die essen_rezept-Aktivitaet an; App schaltet zwischen Wochenansicht und Kochen (Tabs); Maestro-Flows bleiben Geraete-Faelle |
| FA-501..507 (Suchprovider-UI + Provider-Draft-Commit) | `tests/db/sucheCommit.test.ts` (`src/core/suche/SucheCommit`, `src/view/suche/`: SucheViewModel, useSuche, SucheScreen; `Datenquelle.suche()`/`appTreiber()`) | umgesetzt: Einwilligung pro Provider in `provider_consent` – setzen/lesen/widerrufen, einmalig, ViewModel-Toggle spiegelt die DB (FA-507), Suche über BackendClient E6 mit URL-Encoding und results-Extraktion, BackendFehler strukturiert durchgereicht (FA-505/506), Begriff < 2 Zeichen lokal abgefangen, Commit durch den Nutzer (FA-503): Draft → Zutat mit nur angegebenen Nährwerten (µg-normiert 1:1, quelle = providerId), DRAFT_UNGUELTIG bei Rezept-Treffern/fehlendem nutrients-Array, FA-800-Mapping ohne Backend (app_ohne_backend) und bei CONSENT_REQUIRED/REVOKED |
| FA-362-Finish (Mangel-Vorschlaege im Rezeptbuch) | `tests/db/rezeptbuchVorschlaege.test.ts` (`RezeptbuchViewModel` mit optionaler `MangelPrognose`, `useRezeptbuch`, `RezeptbuchScreen`) | umgesetzt: Schliessungs-Vorschlaege zum geladenen Zeitraum (Reihenfolge vorrätig → lokal → extern), Tap übernimmt für GENAU diesen Tag (essen_zutat, Start <Tag>T12:00, 100 g/ml) und der Eintrag erscheint sofort im Rezeptbuch, externer Kandidat → FA-800-Hinweis (FA-507) statt Absturz, ohne MangelPrognose/Referenz keine Vorschläge und kein Fehler |
| E7-Rezept-Suche (FA-501..505/302/305/329) | `tests/db/rezeptSuche.test.ts` (`src/core/suche/RezeptSuche`, `SucheViewModel`/`useSuche`/`SucheScreen`, Vorbelegung in `useRezeptAnlegen`) | umgesetzt: E7-Suche `/api/v1/search/recipes` mit URL-Encoding und results-Filter auf `kind === 'recipe'`, Begriff-/Backend-Regeln (BEGRIFF_KURZ, KEIN_BACKEND), Draft-Mapping inkl. Einheiten-Uebersetzung ('Tasse' → 'tasse_250', 'Stueck' → 'stueck', unbekannt → 'g'), lokale Aufloesung per Name (case-insensitiv), offene Zeilen kenntlich mit FA-305-Hinweis, FA-302-Hinweis bei Provider-Portionen > 1 (keine stille Skalierung), providerKcal nur als Hinweis und nie als kcal-Soll (FA-329), unbekannter Typ → 'sonstiges', leerer Name → DRAFT_UNGUELTIG; Uebergabe in die Rezept-Anlegen-Maske als Vorbelegung (Suchart-Chips Zutaten/Rezepte, FA-800-Hinweise) |
| FA-601 Altersgruppen-Ableitung (dgeReferenz) | `tests/db/dgeAlter.test.ts` (`src/app/Datenquelle.dgeReferenz`, `alterVonGeburtsdatum`/`altersgruppeVonAlter` aus `DgeComparator`) | umgesetzt: Altersgruppe wird aus dem Profil-Geburtsdatum abgeleitet (25-51/15-19/65+ je Alter, geschlecht folgt der Profil-Zeile), ohne Profil-Zeile gilt der dokumentierte Anzeige-Default '25-51' (Seed-Gruppe), unlesbares Datum faellt kenntlich auf den Default zurueck statt zu crashen (FA-800), Profilwechsel zieht die Referenz sofort nach (FA-852); fehlende Referenzzeilen anderer Gruppen bleiben kenntliche FA-800-Hinweise (TC-DGE-02) |
| FA-100 Profil umbenennen (TC-DBC-11) | `tests/db/profilUmbenennen.test.ts` (`ProfilVerwaltung.benennenUm`, `Datenquelle.benenneProfilUm`) | umgesetzt: Umbenennen aendert NUR den Anzeigenamen in `profile_registry` (ID/DB-Datei/Daten unberuehrt), max. 80 Zeichen (`PROFIL_NAME_MAX`), FA-800: leerer/zulanger Name und unbekannte ID sind strukturierte Fehler (`NAME_UNGUELTIG`/`PROFIL_UNBEKANNT`), aktives Profil zieht sofort nach; UI: Verwaltungs-Buttons unter den Profil-Chips, Umbenennen-Dialog mit FA-800-Hinweis statt Absturz |
| FA-205 Aktivitaet aus der Tageszelle anlegen | `tests/db/aktivitaetAnlegen.test.ts` (`src/core/aktivitaet/AktivitaetAnlegen`, `ActivityDao`) | umgesetzt: Tap auf die Tageszelle oeffnet die Neues-Ereignis-Maske mit vorbelegtem Datum (Titel, Start HH:MM, Dauer in Minuten, Kategorie-Chips), Ende = Start + Dauer (UTC-Minuten), Validierung im Kern: leerer Titel (TITEL_FEHLT), Ende vor Start/falsches Wanduhr-Format (ZEITRAUM_UNGUELTIG), fehlende Kategorie (KATEGORIE_FEHLT) - alles strukturierte FA-800-Fehler, Dialog bleibt offen; einfache Einzel-Aktivitaet (typ 'normal', prioritaet 'verfuegbar'), Wiederholungen folgen mit FA-207-Editing separat |
| nodejs-mobile-Verdrahtung (TC-VW 01–07) | `tests/backend/verdrahtung.test.ts` (`src/backend/start/EmbeddedEinstieg`, `src/app/BackendVerdrahtung`, `App.tsx`) | umgesetzt: EmbeddedEinstieg startet BackendStartProzess im Embedded-Node (127.0.0.1, freier Port, idempotent P9, Port-Meldung an die RN-Seite über den Messager des nativen Glue – optionale Runtime-Abhängigkeit, FA-800-sicher); BackendVerdrahtung (RN-Seite, bewusst OHNE Fastify-Importe) validiert das Start-Signal (ausschliesslich 127.0.0.1 mit gueltigem Port, P1), faehrt den FA-506-Handshake und faellt bei fehlendem/ungueltigem Signal, Quellen-Fehler oder Handshake-Scheitern kenntlich auf app_ohne_backend zurueck (FA-800); App.tsx ersetzt den Platzhalter-Port durch die echte Verdrahtung (Client-State, SucheViewModel/SucheScreen bekommen den Client oder null) |
| Maestro-Flows (TC-UI-01/02/04/06/09/11, Vorbereitung) | `tests/ui/maestroFlows.test.ts` + `.maestro/tc-ui-*.yaml` (`npm run test:maestro`, Geräte-CLI) | Vorbereitung umgesetzt: acht statisch validierte Flows (appId aus app.json, Start mit launchApp, alle referenzierten testIDs existieren – statisch oder als Template-Praefix) für Erstnutzung/Profil-Chips, Rezept-Anlegen (FA-305-Assert), Rezeptbuch-Ranges, Einkauf (FA-406/407: Range-Chips + Laden), Kochen, Statistik (FA-600..602: Range-Chips + Laden), Wochenansicht (KW-Navigation woche-zurueck/woche-vor + filter-chip-alle) und Backend-aus/Flugmodus (FA-800-Assert im Suche-Screen); die Geraetelaeufe selbst bleiben Abnahme-Faelle (Maestro-CLI) |
| TC-DBC-10 (Verbindungs-Begrenzung, FA-851) | `tests/db/verbindungen.test.ts` (`Datenquelle.schliesseInaktiveTreiber`, Beobachter `offeneProfilVerbindungen()`) | umgesetzt: nach jedem Profilwechsel/-anlegen/-loeschen bleibt genau der Treiber des aktiven Profils offen (plus app.db = max. 2 Verbindungen), inaktive Treiber sind geschlossen (Zugriff wirft) und werden aus dem Cache entfernt, ein spaeterer Wechsel oeffnet die DB neu mit vollstaendigen Daten (Isolation TC-DBC-06 unberuehrt), Loeschung schliesst den geloeschten Treiber; App.tsx zieht `profilTreiber` beim Wechsel nach (Rezept-Anlegen-Screen braucht die neue Verbindung) |
| Statistik-Screen (TC-STAT 01–05, FA-600..603) | `tests/db/statistik.test.ts` (`src/core/statistik/Statistik`, `StatistikViewModel`, `Datenquelle.statistik()`) | umgesetzt: Zeit + kcal je Kategorie (FA-603, NUR Vorlagen-kcal/h, FA-208: ohne Vorlage 0 kcal, Sortierung absteigend nach Minuten, Gesamtsummen), DGE-Ampel der durchschnittlichen Tages-Zufuhr über NutritionAggregator + DgeComparator (± 10 %, FA-601/602, Pflichtkern-Zeilen), FA-800-Zeitraum-Prüfung (StatistikFehler → ViewModel-Hinweis), FA-341-Hinweise bei unvollständig erfassten Tagen statt stiller 0, `Datenquelle.statistik()` folgt dem aktiven Profil (frische Treiber-Auflösung, FA-852); StatistikViewModel/useStatistik/StatistikScreen als siebter App-Tab (testIDs statistik-von/-range-*/-laden/-hinweis) |
| Einkaufsplanung (TC-FIF-05/06/07-Vorbereitung, FA-406/407) | `tests/db/einkauf.test.ts` (`src/core/einkauf/Einkaufsplanung`, `EinkaufsplanungViewModel`, `Datenquelle.einkaufsplanung()`) | umgesetzt: Fehlbestandsliste (Einkaufszettel) aus Bedarf der geplanten Rezepte/Zutaten im Zeitraum (Zutatenmengen × Portionen FA-302, inkl. Serien-Instanzen FA-213, Rohmengen g/ml über RecipeRepository/UnitConverter FA-333) gegen den FIFO-Bestand (FA-401); nicht umrechenbare Rezeptzeilen kenntlich (FA-334/FA-305, nicht still als 0), Essen-Eintraege ohne Zutat/Menge als unvollstaendig (FA-341); Uebernahme der Auswahl als Einkauf (FA-400/407) mit optionalem Markt (Find-or-Create, Historie-Vorschlag FA-408), leerer Markt blockiert nie (FA-800); FA-800-Zeitraum-Fehler; EinkaufsplanungViewModel/useEinkaufsplanung/EinkaufsplanungScreen als achter App-Tab; FA-408/409: Preis-/Mengenverlauf je Zutat (`verlauf()`, aeltester Einkauf zuerst, g/ml) und Markt-Vorschlag aus dem letzten Einkauf der Zutat (`marktVorschlagFuer()`, Vorbefuellung des Markt-Felds) in der selben Maske (testIDs einkauf-von/-range-*/-laden/-pos-*/-markt/-uebernehmen/-hinweis) |
| FA-602 Balken-/Ring-Diagramme (Statistik) | `tests/unit/diagrammDaten.test.ts` (`src/core/statistik/DiagrammDaten`, gerendert im `StatistikScreen`) | umgesetzt: DGE-Balken je Nährstoff mit Ampel-Färbung (± 10 %, unterhalb rot / innerhalb grün / oberhalb orange / Referenz fehlt grau), Fuellbreite bei 150 % gekappt mit echtem Anteil im Tooltip, fehlende Referenz als kenntliche Leerzeile ohne Fuellung (FA-800), Zufuhr 0 → kein Balken / minimal → sichtbarer 2-%-Strich; Ring-Donut der Kategoriezeit (react-native-svg, Palette-Rotation, Prozent gerundet mit Rest-Ausgleich = exakt 100, Winkel exakt 360, voller Kreis als Circle-Fallback) mit Legende und Tooltips (Name, Minuten, Anteil, kcal); reine Funktionen ohne RN-Import (testbar, TC-STAT ergänzt) |
| FA-604 Vergleich zweier Zeiträume | `tests/db/zeitraumVergleich.test.ts` (`src/core/statistik/ZeitraumVergleich`, Vergleichsbereich im `StatistikScreen`, `StatistikViewModel.vergleiche`) | umgesetzt: beide Zeiträume über die Statistik-Kernlogik geladen (FA-600..603 wiederverwendet), Delta = B − A, Prozentdelta relativ zu A (null bei A = 0, kein stiller Fallback FA-800), DGE-Zufuhr je Naehrstoff in der Anzeigeeinheit, Kategorien als Vereinigungsmenge sortiert nach wertB absteigend, Gesamtsummen (Minuten, kcal-Verbrauch Vorlagen-kcal/h); UI: Vergleichsbereich im StatistikScreen mit eigenem Von-Feld + Range-Chips + Vergleichen-Button (testIDs statistik-vergleich-von/-range-*/-laden/-hinweis/-leer, vergleich-dge-*/-kat-*/-gesamt), FA-800-Zeitraum-Fehler als Hinweis statt Absturz; i18n-Keys × 5 Sprachen |
| FA-612 Kategorie-Filter in Statistiken | `tests/db/statistikFilter.test.ts` (`Statistik.lade` mit `WochenansichtFilter`, `StatistikViewModel`, Filter-Chips im `StatistikScreen`) | umgesetzt: dieselbe Filter-Chip-Logik wie FA-214 – Auswahl einer Kategorie setzt `gefilterteKategorieId` im Statistik-Ergebnis, die Zeilen der gefilterten Kategorie werden im Screen ausgegraut (Opacity 0.4 + Hinweistext), ALLE Zeilen und Summen bleiben vollständig (nicht entfernt, DGE unverändert); Chips über `kategorieLader()` (frisch je Aufruf, FA-800-Fehler → leere Chip-Leiste), testIDs filter-chip-alle/filter-chip-<id>; neuer i18n-Key filter_gefiltert × 5 Sprachen |
| FA-325 Naehrwert-Detailansicht (Rezept/Zutat) | `tests/db/naehrwertDetail.test.ts` (`src/core/nutrition/NaehrwertDetail`, `NaehrwertDetailScreen` + Hook als neunter App-Tab) | umgesetzt: alle verfuegbaren Naehrwerte, gruppiert nach Naehrwertkategorien (basis/vitamin/mineral/spurenelement/lipid/aminosaeure/alkohol/sonstiges, Katalog-Reihenfolge mit Labels); Zutat pro 100 g/ml in der Anzeigeeinheit (ug-normiert / normfaktor) inkl. kcal pro 100 (Atwater-View FA-329); Rezept pro Portion (FA-302) als Summe ueber die Zeilen, unresolvierte Zeilen kenntlich in `unvollstaendig` statt stiller 0 (FA-341/FA-800); unbekannte IDs -> null; Screen mit Suchart-Chips (Zutaten/Rezepte), Suchfeld, Trefferliste und Gruppen-Detail (testIDs detail-art-*/-suche/-treffer-*/-ergebnis/-gruppe-*); 11 neue i18n-Keys × 5 Sprachen |
| FA-402 Nährwerte je Bestandsposten | `tests/db/bestandNaehrwerte.test.ts` (`src/core/stock/BestandNaehrwerte`, `BestandScreen` + `useBestand` als zehnter App-Tab) | umgesetzt: pro offenen FIFO-Posten (FA-401) die Pflichtkern-Nährwerte auf die Restmenge skaliert (intern µg-normiert pro 100 g/ml, Anzeige = Wert / normfaktor_nach_µg; 100 g Hafer-Rest → 13 700 mg Eiweiß, nach FIFO-Verbrauch von 30 g → 9 590 mg); Zutat ohne Nährwertprofil → `profilVollstaendig = false` + fehlende Pflichtkern-Namen als FA-800-Basis (Suche über Suchprovider oder manuelle Anlage statt stiller Leerwerte); MHD-Kennzeichnung je Posten nach FA-404 (abgelaufen / laeuft_bald_ab bei Vorwarnung 3 Tage / ok, ohne MHD null = keine Warnung); voll verbrauchter Posten (rest 0) erscheint nicht; `Datenquelle.bestandLader()` mit frischer Treiber-Auflösung, 7 neue i18n-Keys × 5 Sprachen |
| FA-405 Verbrauchs-Rezeptvorschlaege ("Verwende was da ist") | `tests/db/verbrauchsVorschlaege.test.ts` (`src/core/stock/VerbrauchsVorschlaege`, Modus im `BestandScreen`, `Datenquelle.verbrauchsLader()`) | umgesetzt: aus der MHD-Warnliste (FA-404) und dem FIFO-Bestand (FA-401) werden Rezepte vorgeschlagen, die den MHD-kritischen Bestand moeglichst vollstaendig verwenden - Abdeckung des kritischen Bestands je Rezept (Verbrauch auf den verfuegbaren Rest gekappt, mehrfachkritische Posten aggregiert je Zutat + Einheit), Sortierung absteigend, Zutaten kenntlich in passt/fehlt (FA-800: nicht still), unresolvierte Zeilen als fehlende_zeilen kenntlich und nicht in die Abdeckung eingerechnet (FA-305/341), Rezepte ohne kritische Zutat bleiben unberuecksichtigt, ohne kritischen Bestand leere Liste; UI: Toggle-Button im BestandScreen (testIDs bestand-verwende, verwende-<i>/-passt-/-fehlt-/-zeilen-/-leer/-hinweis), 7 neue i18n-Keys × 5 Sprachen |
| FA-410 Barcode an der Zutat | `tests/db/barcodeLookup.test.ts` (`src/core/suche/BarcodeLookup`, Barcode-Feld im `SucheScreen`, `SucheViewModel.barcodeSuchen`) | umgesetzt: optionales Barcode-Feld (manuelle Eingabe; Kamera-Scan folgt FA-411/V2) mit App-seitiger Format-/Pruefziffernkontrolle (EAN-8/UPC-A/EAN-13, Gewichte 1/3); automatischer Provider-Lookup ueber E8 `GET /api/v1/barcode/{code}` (Standard openfoodfacts, FA-502), Draft-Vorbefuellung in die Trefferliste (FA-501), Commit durch den Nutzer (FA-304/FA-503); 404 NOT_FOUND -> null ohne Fehler-Dialog (FA-503); lokale Zutat mit gleichem Barcode zuerst geprueft (Hinweis statt Duplikat, offline FA-800-sicher); FA-800-Mapping (ungueltiger Barcode / kein Backend / Backend-Fehler) als Hinweise statt Absturz; 4 neue i18n-Keys × 5 Sprachen |
| FA-611 Energiebilanz (Grundumsatz/PAL) | `tests/db/energiebilanz.test.ts` (`src/core/nutrition/EnergieBilanz`, `Datenquelle.energiebilanz()`, `StatistikViewModel.ladeEnergiebilanz`, Energiebilanz-Sektion im `StatistikScreen`) | umgesetzt: Grundumsatz nach Mifflin-St-Jeor (1990) aus Gewicht/Groesse/Alter/Geschlecht (10 x kg + 6,25 x cm - 5 x Alter, +5 maennlich / -161 weiblich), PAL-Faktor je Aktivitaetslevel (K-Defaults 1,2-1,9, Trim/Lowercase, unbekannt -> null FA-800), Gesamtumsatz = Grundumsatz x PAL (pro Tag, Zeitraum = x Tage inklusive); Bilanz gegen die FA-610-Zufuhr (alle Essen-Instanzen x Portionen), kcal abgeleitet ueber Atwater (FA-329: P x4, KH x4, F x9, Faser x2, Alkohol x7) und nie gespeichert; FA-800: fehlende Profilwerte, 'divers' ohne Mifflin-St-Jeor-Referenz und unbekannte Level -> null + kenntlicher Hinweis (kein stiller Fallback); FA-341: unvollstaendig erfasste Tage -> Zufuhr null + Hinweis statt stiller 0; 9 neue i18n-Keys x 5 Sprachen |
| FA-900/901/002 Design-Tokens, Kategorie-Farben, Tab-Icons | `tests/ui/design.test.ts` (`src/view/design/Tokens`, `src/view/design/TabIcon`, Tab-Leiste in `App.tsx`, Kategorie-Farbpunkt an den Kalender-Instanzen) | umgesetzt: zentrale Design-Tokens (FA-900: dunkle Grundflaeche #121212, klare Flaechen, Abstands-Raster, kraeftige Kategoriefarben), Kategorie-Farb-Sprache (FA-901: gueltige Seed-Farbe durchgereicht, sonst deterministische Palette; Farbe als sichtbarer Punkt an JEDER Kalender-Instanz, gefilterte bleiben ausgegraut), Menueeintraege mit Icon + beschrifteter Flaeche (FA-002: schlichte monochrome SVG-Icons in der Tab-Leiste, Icon dekorativ, Label traegt die Beschriftung), Barrierefreiheit-Grundlage (FA-903-Teil: accessibilityRole "tab" + State + 48-dp-Mindest-Touch-Ziel via Token); statischer UI-Scan statt Geraetelauf |
| FA-101/102 Profildaten-Editor | `tests/db/profilDaten.test.ts` (`src/core/db/ProfilDaten`, `Datenquelle.profilDaten()`, Profildaten-Dialog im `WochenansichtScreen`) | umgesetzt: lade() liefert die profile-Zeile oder null (fehlende Zeile kenntlich, FA-800); speichere() als UPSERT (Erstspeichern legt die Zeile mit Registry-Namen an, Zweit-Speichern updatet), Validierung FA-800: GEBURTSDATUM_UNGUELTIG (Format + Kalender-Plausibilitaet inkl. Schaltjahr), GEWICHT_UNGUELTIG (0/negativ/NaN/> 1000, Grenze 1000 gueltig), GROESSE_UNGUELTIG (null ok, 0/negativ/> 300 abgelehnt), GESCHLECHT_UNGUELTIG, LEVEL_UNBEKANNT; GUELTIGE_LEVELS = PAL_FAKTOREN-Keys, GESCHLECHTER-Katalog; Integration: nach dem Speichern liefert die Energiebilanz den Grundumsatz (1648,8 kcal, FA-611) und die DGE-Referenz folgt Geschlecht/Geburtsdatum (FA-601); `Datenquelle.profilDaten()` mit frischem Treiber je Aufruf (FA-852); UI-Dialog mit testIDs profil-editor-*; 16 neue i18n-Keys x 5 Sprachen |
| FA-106 Einstellungen-Maske | `tests/db/einstellungen.test.ts` (`Datenquelle.spracheLaden/spracheSetzen`, `ProfilDaten.setzeWaehrung`, `EinstellungenScreen` + Tab-Leiste in `App.tsx`, `tests/ui/design.test.ts` zwoelf Bereiche) | umgesetzt: App-Sprache profilunabhaengig in app_settings 'sprache' (Default de, setzen + Persistenz ueber Datenquelle-Neustart, unbekannter Wert -> dokumentierter Default de FA-800), Sprachwahl-Chips de/en/fr/it/es im Einstellungen-Screen aendern die I18n-Instanz zur Laufzeit; Waehrung je Profil (TC-I18N-03): `setzeWaehrung` nur mit bestehender profile-Zeile (sonst kenntlicher Hinweis statt stiller Aenderung, FA-800), ISO-3-Code-Validierung `WAEHRUNG_UNGUELTIG`, `waehrungVonProfil` folgt der Aenderung; Verweis auf Profilwechsel/-Umbenennen/-Loeschen/Profildaten in der Wochenansicht; testIDs einstellung-*, 7 neue i18n-Keys x 5 Sprachen |
| FA-208/209 Vorlagen-UI | tests/db/vorlagen.test.ts (src/core/vorlage/VorlagenVerwaltung, Datenquelle.vorlagen(), Vorlagen-Dialog + Chips im WochenansichtScreen) | umgesetzt: 9 Tests zu CRUD-Rundreise, Validierung (TITEL_FEHLT, DAUER_UNGUELTIG, KATEGORIE_FEHLT, KCAL_UNGUELTIG), VORLAGE_IN_BENUTZUNG-Loesch-Schutz, VORLAGE_UNBEKANNT, FA-209-Instanziierung via createAusVorlage und FA-603-kcal/h |
| FA-207-UI Wiederholungen beim Anlegen | tests/db/aktivitaetWiederholungen.test.ts (AktivitaetAnlegen mit wiederholungen, gemeinsame RegelPruefung, Regel-Editor der Neu-Maske) | umgesetzt: 14 Tests zu kombinierten Regeln (FA-207a+b), Einzel-Aktivitaet ohne Regeln, enddatum je Regel, FA-213-Expansion in der Wochenansicht, REGEL_UNGUELTIG-Faelle (Intervall/Einheit/Wochentage/Monatstag/Jahrstag/Enddatum/Format) ohne Halb-Anlage, FA-212-Delegation |
| FA-001-Rest Verwaltungs-UI (Kategorien/Zutaten) | `tests/db/verwaltung.test.ts` (`src/core/verwaltung/KategorieVerwaltung` + `ZutatenVerwaltung`, `Datenquelle.kategorienVerwaltung()/zutatenVerwaltung()`, `VerwaltungScreen` als zwoelfter App-Tab) | umgesetzt: 11 Tests zu Kategorie-CRUD (Name/Farbe/Icon, Farb- und case-insensitive Duplikat-Validierung auch gegen Seed-Kategorien, KATEGORIE_UNBEKANNT, KATEGORIE_IN_BENUTZUNG-Loesch-Schutz mit nutzung()) und Zutaten-Pflege (Liste mit Suche, NAME_FEHLT/NAME_DOPPELT/BARCODE_DOPPELT/BASIS_EINHEIT_UNGUELTIG, aendern mit ohneId-Logik, naehrwertSetzen ug-normiert mit Upsert/quelle 'manuell', naehrwertEntfernen FA-341 fehlt statt 0, WERT_UNGUELTIG, ZUTAT_UNBEKANNT); 20 neue i18n-Keys x 5 Sprachen |
| TC-PRF, TC-UI (Rest) | – | offen (M3+/Gerät) |

Der Fragenkatalog wird dem Auftraggeber zur Beantwortung vorgelegt; bis dahin gelten die Voreinstellungen (siehe letzte Spalte).
