export const titel = 'Austritt zurücknehmen: Datum weg, Beitrag wieder da';

export async function pruefe(p) {
  const s = p.seite;
  const mitglied = async id => (await p.daten('members')).find(x => x.id === id);
  const werte = m => [m.status, m.membershipType, m.feeAmount, m.feePeriod, m.paymentMethod, m.exitDate || ''];
  await p.menue('Mitgliederverwaltung', 'members');
  const m = (await p.daten('members')).find(x => x.status === 'active' && x.paymentMethod === 'sepa' && x.feeAmount > 0 && !x.exitDate);
  const alt = (await p.daten('members')).find(x => x.status === 'terminated'); // ohne früheren Beitrag im Protokoll

  const zeile = nr => s.locator('tr', { hasText: nr }).first();
  const formular = async nr => {
    await s.getByPlaceholder(/Suche nach Name/).fill(nr);
    await zeile(nr).getByTitle('Bearbeiten').first().click();
    await s.getByRole('button', { name: /3\. Mitgliedschaft/ }).click();
  };
  const status = s.getByLabel('Mitgliedschaftsstatus');
  const hinweis = s.getByText(/^Austritt zurückgenommen:/);

  // Verklickt: im selben Formular auf „Gekündigt“ und zurück
  await formular(m.memberNumber);
  await status.selectOption('terminated');
  await status.selectOption('active');
  await hinweis.waitFor();
  await p.knopf(/speichern/i).click();
  await s.waitForTimeout(600);
  p.gleich('Nach dem Verklicken', werte(await mitglied(m.id)), werte(m));

  // Austritt gespeichert, später zurückgenommen: der Beitrag kommt aus dem Protokoll
  await formular(m.memberNumber);
  await status.selectOption('terminated');
  await p.knopf(/speichern/i).click();
  const raus = await p.warteAufDaten('Austritt', 'members', x => x.id === m.id && x.status === 'terminated');
  p.wahr('Austrittsdatum fehlt', Boolean(raus.exitDate));
  await s.reload();
  await p.bereit();
  await p.menue('Mitgliederverwaltung', 'members');
  await formular(m.memberNumber);
  await s.waitForTimeout(300);
  await status.selectOption('active');
  await s.getByText(/wieder wie vor dem Austritt/).waitFor();
  await p.bild('zurueckgenommen');
  await p.knopf(/speichern/i).click();
  await p.warteAufDaten('Rücknahme', 'members', x => x.id === m.id && x.status === 'active');
  p.gleich('Nach der Rücknahme', werte(await mitglied(m.id)), werte(m));

  // Früherer Beitrag unbekannt: Vorgabe der Mitgliedsart, und das steht auch da
  await formular(alt.memberNumber);
  await s.waitForTimeout(300);
  await status.selectOption('active');
  await s.getByText(/Beitragsvorgabe der Mitgliedsart/).waitFor();
  await p.bild('vorgabe');
  await p.knopf('Abbrechen').click();

  // Sammelbearbeitung: dieselbe Regel
  await formular(m.memberNumber);
  await status.selectOption('terminated');
  await p.knopf(/speichern/i).click();
  await p.warteAufDaten('Zweiter Austritt', 'members', x => x.id === m.id && x.status === 'terminated');
  await zeile(m.memberNumber).locator('input[type=checkbox]').check();
  await s.getByRole('button', { name: 'Stammdaten bearbeiten' }).click();
  await s.getByText('Mitgliedsstatus anpassen').click();
  await s.getByRole('button', { name: /Aktiv$/ }).last().click();
  await s.getByRole('button', { name: /Mitglieder aktualisieren/ }).click();
  await p.warteAufDaten('Rücknahme in der Sammelbearbeitung', 'members', x => x.id === m.id && x.status === 'active');
  p.gleich('Nach der Sammelbearbeitung', werte(await mitglied(m.id)), werte(m));
}
