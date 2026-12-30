/** Werkzeuge für die Bedienprüfungen: Server, Browser, Testverein, Datenbank lesen. */
/* global process, setTimeout, window, indexedDB */
import { execSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ORDNER = dirname(fileURLToPath(import.meta.url));
export const PROJEKT = resolve(ORDNER, '..');
export const TESTVEREIN = join(PROJEKT, 'testdaten', 'Testverein.json');
const LIVE_DB = 'VereinsManager_LiveDB_v1';

/** Playwright steht bewusst nicht in package.json: Nur der Prüfagent braucht es. */
function ladePlaywright() {
  const orte = [join(PROJEKT, 'package.json')];
  try {
    orte.push(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'x.js'));
  } catch { /* kein globales npm */ }
  for (const ort of orte) {
    try {
      return createRequire(ort)('playwright');
    } catch { /* nächster Ort */ }
  }
  throw new Error('Playwright fehlt. Einmalig: npm install --no-save playwright && npx playwright install chromium');
}

export class Umgebung {
  constructor(bericht) {
    this.bericht = bericht;
  }

  async starten() {
    this.adresse = await new Promise((ok, nein) => {
      this.server = spawn(process.execPath, ['dist/server.cjs'], {
        cwd: PROJEKT, env: { ...process.env, NODE_ENV: 'production', PORT: '3170' }
      });
      let text = '';
      const lesen = d => {
        text += d;
        const m = text.match(/VM_SERVER_BEREIT (\S+)/);
        if (m) ok(m[1]);
      };
      this.server.stdout.on('data', lesen);
      this.server.stderr.on('data', lesen);
      this.server.on('exit', () => nein(new Error(`Server startet nicht: ${text.slice(-400)}`)));
      setTimeout(() => nein(new Error('Server meldet sich nicht')), 20000).unref();
    });
    const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
    this.browser = await ladePlaywright().chromium.launch({ executablePath: chrome, args: ['--no-sandbox', '--lang=de-DE'] });

    // Testverein einmal über die Oberfläche einspielen; jede Prüfung startet mit einer Kopie davon.
    const p = await this.neuePruefung('00', { leer: true });
    await p.einspielen(TESTVEREIN);
    this.stand = await p.context.storageState({ indexedDB: true });
    await p.schliessen();
    if (p.fehler.length) throw new Error(`Testverein einspielen: ${p.fehler.join('; ')}`);
  }

  async neuePruefung(kurz, { leer = false } = {}) {
    const context = await this.browser.newContext({
      storageState: leer ? undefined : this.stand, viewport: { width: 1440, height: 900 },
      locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true
    });
    // Ohne den Speichern-Dialog des Betriebssystems (den kann niemand fernsteuern) lädt die App die Datei herunter.
    await context.addInitScript(() => { delete window.showSaveFilePicker; });
    const p = new Pruefung(this, context, await context.newPage(), kurz);
    await p.seite.goto(this.adresse);
    if (!leer) await p.bereit();
    return p;
  }

  async beenden() {
    await this.browser?.close();
    this.server?.kill();
  }
}

export class Pruefung {
  constructor(umgebung, context, seite, kurz) {
    Object.assign(this, { umgebung, context, seite, kurz, fehler: [], notizen: [] });
    seite.setDefaultTimeout(8000);
    // Gilt für jede Prüfung nebenbei: keine Programmfehler, keine Verbindung nach draußen.
    seite.on('pageerror', e => this.fehler.push(`Programmfehler: ${e.message}`));
    seite.on('console', m => m.type() === 'error' && this.fehler.push(`Fehler in der Konsole: ${m.text().slice(0, 250)}`));
    seite.on('request', r => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith(umgebung.adresse)) this.fehler.push(`Verbindung nach draußen: ${r.url().slice(0, 120)}`);
    });
  }

  /** Vergleich; ein Unterschied wird gemeldet, die Prüfung läuft weiter. */
  gleich(was, ist, soll) {
    const a = JSON.stringify(ist), b = JSON.stringify(soll);
    if (a !== b) this.fehler.push(`${was}: erwartet ${String(b).slice(0, 200)}, gefunden ${String(a).slice(0, 200)}`);
  }
  wahr(was, bedingung) {
    if (!bedingung) this.fehler.push(was);
  }
  notiz(text) {
    this.notizen.push(text);
  }
  bild(name) {
    return this.seite.screenshot({ path: join(this.umgebung.bericht, `${this.kurz}-${name}.png`) });
  }
  schliessen() {
    return this.context.close();
  }

  async bereit() {
    await this.seite.locator('nav').first().waitFor();
    await this.seite.locator('header, h1, h2').first().waitFor();
  }

  /** Menüpunkt öffnen, bei Bedarf vorher die Gruppe aufklappen. */
  async menue(punkt, gruppe) {
    if (punkt === 'Einstellungen') {
      await this.seite.getByText('Einstellungen', { exact: true }).first().click();
    } else {
      const eintrag = this.seite.locator('nav').first().getByText(punkt, { exact: true });
      if (gruppe && !(await eintrag.count())) await this.seite.locator(`#nav-btn-${gruppe}-group`).click();
      await eintrag.first().click();
    }
    await this.seite.waitForTimeout(400);
  }

  knopf(text) {
    return this.seite.getByRole('button', { name: text }).last();
  }

  /** „Speichern“ der Einstellungen; steht seit 30.12.2026 in der Kopfzeile der App. */
  speichernKnopf() {
    return this.seite.locator('header').getByRole('button', { name: 'Speichern', exact: true });
  }

  /** Eingabefeld zu einer sichtbaren Beschriftung (die Beschriftungen sind im Code nicht verknüpft). */
  feld(beschriftung) {
    return this.seite.locator('label', { hasText: beschriftung }).last()
      .locator('xpath=following::*[self::input or self::select or self::textarea][1]');
  }

  /** Alle Einträge eines Datenbereichs direkt aus der Datenbank – unabhängig von der Anzeige. */
  daten(bereich) {
    return this.seite.evaluate(async ([db, name]) => {
      const d = await new Promise((ok, nein) => {
        const q = indexedDB.open(db);
        q.onsuccess = () => ok(q.result);
        q.onerror = () => nein(q.error);
      });
      try {
        const lies = n => new Promise((ok, nein) => {
          const q = d.transaction(n).objectStore(n).getAll();
          q.onsuccess = () => ok(q.result);
          q.onerror = () => nein(q.error);
        });
        if (name) return await lies(name);
        const alles = {};
        for (const n of d.objectStoreNames) alles[n] = await lies(n);
        return alles;
      } finally {
        d.close();
      }
    }, [LIVE_DB, bereich ?? null]);
  }

  /** Einen Eintrag vorbereiten (danach die Seite neu laden). Nur um eine Ausgangslage herzustellen, nie statt der Bedienung. */
  setzeDaten(bereich, eintrag) {
    return this.seite.evaluate(async ([db, name, wert]) => {
      const d = await new Promise(ok => { const q = indexedDB.open(db); q.onsuccess = () => ok(q.result); });
      await new Promise((ok, nein) => {
        const t = d.transaction(name, 'readwrite');
        t.objectStore(name).put(wert);
        t.oncomplete = ok;
        t.onerror = () => nein(t.error);
      });
      d.close();
    }, [LIVE_DB, bereich, eintrag]);
  }

  /** Das erste Auswahlfeld mit dieser Überschrift (Nummernkreis, Konto). */
  auswahl(ueberschrift) {
    return this.seite.getByText(ueberschrift, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"relative")][1]');
  }
  async kontoWaehlen(ueberschrift, nummer) {
    const a = this.auswahl(ueberschrift);
    await a.locator('button.h-10').click();
    await a.locator('input').fill(nummer);
    await a.locator('.max-h-60 button').filter({ hasText: nummer }).first().click();
  }

  /** Wartet, bis in der Datenbank steht, was erwartet wird. */
  async warteAufDaten(was, bereich, bedingung) {
    for (let i = 0; i < 40; i++) {
      const treffer = (await this.daten(bereich)).find(bedingung);
      if (treffer) return treffer;
      await this.seite.waitForTimeout(200);
    }
    throw new Error(`${was}: nach 8 Sekunden nicht in der Datenbank`);
  }

  /** Sicherung beim ersten Start einspielen, so wie es ein Anwender tut. */
  async einspielen(datei, passwort) {
    const s = this.seite;
    await s.getByText('Vorhandene Daten importieren').click();
    await s.locator('input[type=file]').setInputFiles(datei);
    if (passwort) {
      await s.locator('input[type=password]').first().fill(passwort);
      await s.locator('input[type=password]').first().press('Enter');
    }
    await s.getByText('Mir ist bewusst').click();
    await this.knopf('Bestand ersetzen').click();
    await this.bereit();
  }
}

export const euro = zahl => `${zahl.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
