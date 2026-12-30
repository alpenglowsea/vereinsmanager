/**
 * Prüfagent: prüft den VereinsManager so, wie ihn jemand bedient.
 *
 *   node pruefagent/lauf.mjs              alles: npm run check, Bau, Bedienprüfungen
 *   node pruefagent/lauf.mjs --nur-app    ohne npm run check
 *   node pruefagent/lauf.mjs --ohne-bau   vorhandenes dist/ verwenden
 *   node pruefagent/lauf.mjs --nur=03,06  nur einzelne Bedienprüfungen
 *
 * Arbeitet ausschließlich mit dem Testverein in einem eigenen, leeren
 * Browserprofil auf eigenem Port. Die echten Vereinsdaten berührt er nicht.
 * Bericht und Bilder: pruefagent/bericht/ (nicht im Repository).
 */
/* global process, console */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { ORDNER, PROJEKT, Umgebung } from './hilfen.mjs';

const args = process.argv.slice(2);
const hat = name => args.includes(name);
const nur = args.find(a => a.startsWith('--nur='))?.slice(6).split(',').filter(Boolean);
const BERICHT = join(ORDNER, 'bericht');
rmSync(BERICHT, { recursive: true, force: true });
mkdirSync(BERICHT, { recursive: true });

const ergebnisse = [];
const melde = (name, ok, details = [], sekunden = 0) => {
  ergebnisse.push({ name, ok, details, sekunden });
  console.info(`${ok ? 'OK    ' : 'FEHLER'} ${name} (${sekunden.toFixed(1)} s)`);
  for (const d of details) console.info(`         ${d}`);
};

function befehl(name, skript) {
  const start = Date.now();
  const r = spawnSync('npm', ['run', skript], {
    cwd: PROJEKT, encoding: 'utf8', maxBuffer: 1 << 28, shell: process.platform === 'win32'
  });
  const ausgabe = stripVTControlCharacters(`${r.stdout ?? ''}${r.stderr ?? ''}`);
  writeFileSync(join(BERICHT, `${skript}.txt`), ausgabe);
  const ok = r.status === 0;
  const wichtig = ausgabe.split('\n').map(z => z.trim())
    .filter(z => /^Tests |problems? \(/.test(z) || (!ok && /error|FAIL|AssertionError/i.test(z)));
  melde(name, ok, wichtig.slice(0, 25), (Date.now() - start) / 1000);
  return ok;
}

let weiter = true;
if (!hat('--nur-app') && !nur) befehl('npm run check (Typen, ESLint, Rechentests)', 'check');
if (!hat('--ohne-bau')) weiter = befehl('App bauen', 'build');

if (weiter) {
  const dateien = readdirSync(join(ORDNER, 'pruefungen')).filter(f => f.endsWith('.mjs')).sort()
    .filter(f => !nur || nur.some(n => f.startsWith(n)));
  if (dateien.length === 0) melde('Auswahl der Bedienprüfungen', false, ['Keine Prüfung passt zu --nur']);
  const umgebung = new Umgebung(BERICHT);
  try {
    await umgebung.starten();
    for (const datei of dateien) {
      const { titel, pruefe } = await import(pathToFileURL(join(ORDNER, 'pruefungen', datei)).href);
      const kurz = datei.slice(0, 2);
      const start = Date.now();
      const p = await umgebung.neuePruefung(kurz);
      try {
        await pruefe(p);
      } catch (e) {
        p.fehler.push(`Abgebrochen: ${stripVTControlCharacters(String(e.message ?? e)).split('\n').slice(0, 4).join(' ')}`);
        await p.bild('abbruch').catch(() => {});
      }
      await p.schliessen();
      melde(`${kurz} ${titel}`, p.fehler.length === 0, [...p.fehler.map(f => `✗ ${f}`), ...p.notizen], (Date.now() - start) / 1000);
    }
  } catch (e) {
    melde('Prüfumgebung starten', false, [String(e.message ?? e)]);
  } finally {
    await umgebung.beenden();
  }
}

const schlecht = ergebnisse.filter(e => !e.ok).length;
writeFileSync(join(BERICHT, 'bericht.md'), [
  `# Prüfbericht ${new Date().toLocaleString('de-DE')}`, '',
  schlecht ? `**${schlecht} von ${ergebnisse.length} Prüfungen mit Fehlern.**` : `**Alle ${ergebnisse.length} Prüfungen bestanden.**`, '',
  ...ergebnisse.flatMap(e => [`- ${e.ok ? '✅' : '❌'} ${e.name}`, ...e.details.map(d => `  - ${d}`)]), '',
  '**Nicht geprüft:** Handy-App (dafür gibt es auf GitHub „Handy-App prüfen“), das Programmfenster der Desktop-Fassung (WebView), Installation, Druck.', ''
].join('\n'));
console.info(`\n${schlecht ? `${schlecht} PRÜFUNG(EN) MIT FEHLERN` : 'ALLES BESTANDEN'} – Bericht: pruefagent/bericht/bericht.md`);
process.exit(schlecht ? 1 : 0);
