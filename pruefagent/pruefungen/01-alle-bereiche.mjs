/* global document */
export const titel = 'Alle Menüpunkte öffnen, hell und dunkel';

const PUNKTE = [
  ['Dashboard', 'Vereins-Dashboard'],
  ['Mitgliederverwaltung', 'Mitgliederverwaltung', 'members'],
  ['Mitglieder-Statistiken', 'Mitglieder-Statistiken', 'members'],
  ['Buchungen & Journal', 'Finanz- & Kassenverwaltung', 'finance'],
  ['Beitragslauf', 'Beitragslauf', 'finance'],
  ['EÜR / GuV', 'Einnahmen-Überschuss-Rechnung', 'finance'],
  ['Rechnungen', 'Rechnungen & Vorlagen', 'finance'],
  ['Spenden', 'Geld- & Sachzuwendungen', 'finance'],
  ['Finanz-Auswertungen', 'Finanzanalysen & Cashflow', 'finance'],
  ['Kontakte', 'Kontaktverwaltung'],
  ['Kalender', 'Kalender & Termine'],
  ['Sitzungen', 'Sitzungs- & Protokolldienst'],
  ['Inventar', 'Inventar- & Materialverwaltung'],
  ['Dokumente', 'Dokumentenverwaltung & Archiv'],
  ['Einstellungen', 'System- & Vereinseinstellungen']
];

export async function pruefe(p) {
  for (const art of ['hell', 'dunkel']) {
    if (art === 'dunkel') {
      await p.seite.getByText('Dunkler Modus (Dark)').click();
      await p.seite.waitForTimeout(400);
      p.wahr('Dunkler Modus wird nicht angewendet', await p.seite.evaluate(() => document.documentElement.classList.contains('dark')));
    }
    for (const [i, [punkt, ueberschrift, gruppe]] of PUNKTE.entries()) {
      await p.menue(punkt, gruppe);
      const kopf = await p.seite.locator('header').last().innerText();
      p.wahr(`${punkt} (${art}): Überschrift „${ueberschrift}“ fehlt`, kopf.includes(ueberschrift));
      const inhalt = await p.seite.locator('main').innerText();
      p.wahr(`${punkt} (${art}): Seite ist fast leer`, inhalt.length > kopf.length + 100);
      const kaputt = inhalt.match(/\b(NaN|undefined|Invalid Date)\b|\[object Object\]/);
      p.wahr(`${punkt} (${art}): „${kaputt?.[0]}“ steht im Text`, !kaputt);
      await p.bild(`${art}-${String(i + 1).padStart(2, '0')}-${gruppe ?? 'haupt'}`);
    }
  }
  p.notiz(`${PUNKTE.length} Bereiche, je hell und dunkel`);
}
