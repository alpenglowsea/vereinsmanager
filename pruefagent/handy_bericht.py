"""Fasst die Prüfung der Handy-App zusammen (Aufruf aus .github/workflows/handy-pruefen.yml).

Liest die Testergebnisse von Gradle und schreibt Fehler als Hinweise auf die Seite des Laufs. Fehlt ein Teil ganz, ist das
ebenfalls ein Fehler: „keine Ergebnisse“ darf nie wie „bestanden“ aussehen.
"""
import glob
import os
import re
import sys
import xml.etree.ElementTree as ET

TEILE = [
    ("Rechentests", "android/core/build/test-results/test/*.xml"),
    ("Bedienung im Emulator", "android/app/build/outputs/androidTest-results/connected/**/*.xml"),
]


def maskiert(text):
    return text.replace("%", "%25").replace("\r", "").replace("\n", "%0A")


def main(bau_datei):
    zeilen, schlecht = [], 0

    def fehler(titel, text):
        nonlocal schlecht
        schlecht += 1
        print(f"::error title={maskiert(titel)}::{maskiert(text[:900])}")
        zeilen.append(f"- ❌ **{titel}**: {text.splitlines()[0][:300] if text else ''}")

    if os.path.exists(bau_datei):
        with open(bau_datei, encoding="utf-8", errors="replace") as f:
            for z in [z.strip() for z in f if re.match(r"\s*e: ", z)][:15]:
                fehler("Übersetzen", z)

    for name, muster in TEILE:
        dateien = glob.glob(muster, recursive=True)
        anzahl = 0
        vorher = schlecht
        soll = uebersprungen = 0
        for datei in dateien:
            try:
                wurzel = ET.parse(datei).getroot()
            except ET.ParseError as e:
                fehler(name, f"Ergebnisdatei nicht lesbar ({os.path.basename(datei)}: {e}). Vermutlich ist der Lauf abgebrochen.")
                continue
            # Bei <testsuites> steht die Sollzahl an jeder Testgruppe darunter
            gruppen = [wurzel] if wurzel.tag == "testsuite" else wurzel.findall("testsuite")
            soll += sum(int(g.get("tests") or 0) for g in gruppen)
            for fall in wurzel.iter("testcase"):
                anzahl += 1
                if fall.find("skipped") is not None:
                    uebersprungen += 1
                for art in ("failure", "error"):
                    for f in fall.findall(art):
                        fehler(f"{name}: {fall.get('name')}", (f.get("message") or f.text or "ohne Meldung").strip())
        if anzahl == 0:
            fehler(name, "Keine Ergebnisse. Dieser Teil ist nicht gelaufen und gilt als nicht geprüft.")
        elif anzahl < soll or uebersprungen:
            fehler(name, f"Unvollständig: {soll} Tests vorgesehen, {anzahl} mit Ergebnis, davon {uebersprungen} übersprungen.")
        elif schlecht == vorher:
            print(f"::notice title={name}::{anzahl} Tests bestanden")
            zeilen.append(f"- ✅ {name}: {anzahl} Tests bestanden")

    text = "# Handy-App\n\n" + "\n".join(zeilen) + "\n"
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(text)
    return 1 if schlecht else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else ""))
