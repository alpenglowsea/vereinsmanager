/* global window */
export const titel = '„+ Kontakt“ in Buchungen, Rechnungen und Spenden';

const BEREICHE = [
  { punkt: 'Buchungen & Journal', bereich: 'transactions', feld: 'partner', spalte: 'partner', typ: 'sponsor', name: 'Agent Tabelle Buchung' },
  { punkt: 'Rechnungen', bereich: 'invoices', feld: 'recipientName', anschrift: 'recipientAddress', spalte: 'recipient', typ: 'sponsor', name: 'Agent Tabelle Rechnung' },
  { punkt: 'Spenden', bereich: 'donations', feld: 'donorName', anschrift: 'donorAddress', spalte: 'donor', typ: 'donor', name: 'Agent Tabelle Spende' }
];

const ANSCHRIFT = { street: 'Agentenweg', houseNumber: '7b', zip: '98765', city: 'Prüfstadt', country: 'Deutschland' };

export async function pruefe(p) {
  const s = p.seite;
  const mitglied = (await p.daten('members'))[0];
  for (const b of BEREICHE) {
    // Je Bereich bekommt der neueste Eintrag einen Namen, den die Kontaktkartei nicht kennt
    // und der zweite den Namen eines Mitglieds.
    const [eintrag, zweiter] = (await p.daten(b.bereich)).filter(x => b.bereich !== 'transactions' || x.type === 'income')
      .sort((x, y) => (y.date || y.invoiceDate || '').localeCompare(x.date || x.invoiceDate || ''));
    const frei = b.bereich === 'invoices' ? { recipientCompany: '', recipientType: 'custom', recipientId: '' } : {};
    await p.setzeDaten(b.bereich, { ...eintrag, [b.feld]: b.name, ...(b.anschrift ? { [b.anschrift]: ANSCHRIFT } : {}), ...frei });
    await p.setzeDaten(b.bereich, { ...zweiter, [b.feld]: `${mitglied.firstName} ${mitglied.lastName}`, ...frei });
  }
  await s.reload();
  await p.bereit();

  for (const b of BEREICHE) {
    await p.menue(b.punkt, 'finance');
    const zelle = s.locator(`td[data-col-content="${b.spalte}"]`).filter({ hasText: b.name }).first();
    const knopf = zelle.getByRole('button', { name: '+ Kontakt' });
    await knopf.waitFor();
    p.wahr(`${b.punkt}: „Kontakt“-Schildchen bei bekannten Namen fehlt`,
      await s.locator(`td[data-col-content="${b.spalte}"]`).getByText('Kontakt', { exact: true }).count() > 0);
    await p.bild(`${b.bereich}-vorher`);
    // Mitglieder brauchen keinen Kontakt (Entscheidung Johannes, 30.12.2026)
    const beimMitglied = s.locator(`td[data-col-content="${b.spalte}"]`).filter({ hasText: `${mitglied.firstName} ${mitglied.lastName}` }).first();
    await beimMitglied.waitFor();
    p.gleich(`${b.punkt}: Knopf bei einem Mitglied`, await beimMitglied.getByRole('button', { name: '+ Kontakt' }).count(), 0);

    // Abbrechen legt nichts an
    const vorher = (await p.daten('contacts')).length;
    await knopf.click();
    const plz = s.locator('.beispielfelder').getByPlaceholder('12345', { exact: true });
    p.gleich(`${b.punkt}: PLZ im Fenster`, await plz.inputValue(), b.anschrift ? ANSCHRIFT.zip : '');
    if (!b.anschrift) {
      const farbe = () => plz.evaluate(e => window.getComputedStyle(e, '::placeholder').color);
      p.wahr('Beispiel für die PLZ ist unsichtbar', !/, 0\)|transparent|\/ 0\)/.test(await farbe()));
      await p.bild('beispiel-grau');
      await plz.click();
      p.wahr(`Beispiel bleibt beim Hineinklicken stehen (${await farbe()})`, /, 0\)|transparent|\/ 0\)/.test(await farbe()));
      await p.bild('beispiel-weg');
    }
    await p.bild(`${b.bereich}-fenster`);
    await p.knopf('Abbrechen').click();
    p.gleich(`${b.punkt}: Kontakte nach Abbrechen`, (await p.daten('contacts')).length, vorher);

    // Als Privatperson anlegen (gespeichert mit Anrede): Das Schildchen muss trotzdem umspringen
    await knopf.click();
    await s.getByText(/Privatperson|Natürliche Person/).first().click();
    await p.knopf(/Kontakt (anlegen|speichern)|^Speichern/).click();
    const k = await p.warteAufDaten('Kontakt', 'contacts', x => `${x.firstName} ${x.lastName}` === b.name);
    p.gleich(`${b.punkt}: Kontakttyp`, k.types, [b.typ]);
    p.gleich(`${b.punkt}: Personenart`, k.personType, 'natural');
    p.gleich(`${b.punkt}: Anschrift`, k.address, b.anschrift ? ANSCHRIFT : { street: '', houseNumber: '', zip: '', city: '', country: 'Deutschland' });
    await zelle.getByText('Kontakt', { exact: true }).waitFor();
    p.gleich(`${b.punkt}: Knopf nach dem Anlegen`, await knopf.count(), 0);
    p.wahr(`${b.punkt}: Bereich wurde gewechselt`, await zelle.isVisible());
    await p.bild(`${b.bereich}-nachher`);
  }
  p.gleich('Kontaktnummern doppelt vergeben',
    await p.daten('contacts').then(l => l.length - new Set(l.map(k => k.contactNumber)).size), 0);
}
