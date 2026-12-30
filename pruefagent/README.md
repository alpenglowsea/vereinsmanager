# Prüfagent

Bedient die gebaute App in einem echten Browser und meldet, was nicht stimmt. Gedacht für Claude: Er lässt den
Prüfagenten nach jeder Änderung laufen, bevor er etwas ausliefert. Von Hand geht es auch:

    npm install --no-save playwright && npx playwright install chromium    (einmalig)
    node pruefagent/lauf.mjs

| Zusatz | Wirkung |
|---|---|
| `--nur-app` | ohne `npm run check` |
| `--ohne-bau` | vorhandenes `dist/` verwenden (nur sinnvoll, wenn sich an der App nichts geändert hat) |
| `--nur=03,06` | nur diese Bedienprüfungen (baut vorher, ohne `npm run check`) |

Bericht und Bilder liegen danach in `pruefagent/bericht/` (nicht im Repository).

**Daten:** Es wird nur mit `testdaten/Testverein.json` gearbeitet, in einem leeren Browserprofil und auf eigenem
Port (3170). Die echten Vereinsdaten sind nicht beteiligt.

## Was geprüft wird

| Nr. | Prüfung |
|---|---|
| – | `npm run check` und Bau |
| 01 | Alle 15 Bereiche öffnen, hell und dunkel; kein „NaN“, „undefined“ oder „Invalid Date“ im Text |
| 02 | Mitglied anlegen: Pflichtfelder, gespeicherte Werte, Nummer einmalig, Historie, nach Neustart noch da |
| 03 | Einnahme und Ausgabe buchen: Betrag und Kontostand auf den Cent, Belegnummer einmalig, nach Neustart |
| 04 | Spaltenfilter: Trefferzahl gegen die Datenbank gezählt, zwei Filter zugleich, gemerkt bis zum Neustart |
| 05 | Verschlüsselte Sicherung in eine leere App einspielen, jeden Eintrag Feld für Feld vergleichen |
| 06 | Minderungs-Hinweis: Lage und Breite, Einzelbuchung (breit und schmal) und Splittbuchung |
| 07 | Splittbuchung: Teil 1 übernimmt die gewählten Angaben, Bearbeitetes bleibt, erneutes Speichern ändert nichts, Artwechsel nach dem Aufteilen |
| 08 | „+ Kontakt“ in Buchungen, Rechnungen, Spenden: Abbrechen, Anlegen als Privatperson, Anschrift, Schildchen springt um; kein Knopf bei Mitgliedern |
| 09 | Einstellungen: Reiter, „Speichern“ in der Kopfzeile, „Finanzen“, Eingaben über Reiter hinweg, Fehlermeldung nennt den Reiter, nach Neustart |
| 10 | Eigener Mitgliedschaftsstatus: anlegen, doppelter Name, Formular, Historie, Filter, CSV, Löschen mit Verschieben, verworfenes Verschieben (auch bei Mitgliedsarten) |
| 11 | Unterschriften des Vorstands: zuordnen, zeichnen, Dokumente wählen, ins Protokoll einsetzen, Hinweis bei anderem Namen, dunkles Design |
| 12 | Austritt zurücknehmen: verklickt, später, ohne früheren Beitrag, Sammelbearbeitung |

In jeder Prüfung nebenbei: keine Programmfehler, keine Fehler in der Konsole, keine Verbindung nach draußen.

## Handy-App

Läuft auf GitHub in einem Android-Emulator, nur auf Knopfdruck: Actions → „Handy-App prüfen“ → „Run workflow“. Ein Push
löst nichts aus. Geprüft werden die Rechentests, das Übersetzen und die Bedienung mit dem Testverein
(`android/app/src/androidTest/…/HandyBedienungTest.kt`): alle Bereiche öffnen, Buchung mit neuem Kontakt, Splittbuchung
(auch mit Artwechsel), Kontakt aus Rechnung und Spende samt Anschrift, Filter in allen Listen, Einstellungen mit „Finanzen“, eigener
Mitgliedschaftsstatus, Austritt zurücknehmen, Unterschriften des Vorstands. Fehler stehen auf der Seite des Laufs, Bilder unter „Artifacts“.

**Nie auf dem eigenen Handy starten:** Die Bedienprüfung ersetzt den Bestand der App durch den Testverein. Ohne den
Schalter `testverein=ja`, den nur der Ablauf auf GitHub setzt, bricht sie deshalb ab.

## Was er nicht prüft

Tablet-Ansicht, Kamera und Fingerabdruck am Handy, das Programmfenster der Desktop-Fassung (WebView statt Chrome) samt Speichern-Dialog, Installation,
Druck, Inhalt der PDFs. Ob etwas gut aussieht oder verständlich ist, entscheidet ein Mensch.

## Neue Prüfung

Eine Datei `pruefungen/NN-name.mjs` mit `export const titel` und `export async function pruefe(p)`. Werkzeuge stehen
in `hilfen.mjs`. Regeln: gegen `p.daten(…)` (Datenbank) vergleichen, nicht nur gegen die Anzeige, und die Gegenprobe
machen: Fehler absichtlich einbauen, die Prüfung muss ihn melden.
