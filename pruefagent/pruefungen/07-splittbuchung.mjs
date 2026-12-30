export const titel = 'Splittbuchung übernimmt, was schon gewählt ist';

export async function pruefe(p) {
  const s = p.seite;
  await p.menue('Buchungen & Journal', 'finance');
  await p.knopf('Neue Buchung').click();
  await s.getByPlaceholder('0,00').first().fill('100');
  await s.getByPlaceholder(/Stadtwerke AG/).fill('Prüfagent');
  await s.getByPlaceholder(/Neue Trainingsbälle/).fill('Agentensplitt');
  await s.getByRole('button', { name: /Einnahme \(\+\)/ }).click();
  await s.getByRole('button', { name: /Zweckbetrieb/ }).first().click();
  await p.kontoWaehlen('Nummernkreis (SKR 42) *', '44000');
  await p.feld('Sparte / Abteilung').selectOption({ label: 'Tennis' });
  await s.getByText('Als Splittbuchung aufteilen').click();

  const [betrag1, betrag2] = [s.locator('input[type=number]').nth(1), s.locator('input[type=number]').nth(2)];
  p.gleich('Teil 1, Betrag', await betrag1.inputValue(), '100');
  await p.bild('aufgeteilt');
  await betrag1.fill('60.5');
  await betrag2.fill('39.5');

  // Zurück und wieder aufteilen: Bearbeitetes bleibt
  await s.getByText('Splittbuchung aktiv (beenden)').click();
  await s.getByText('Als Splittbuchung aufteilen').click();
  p.gleich('Teil 1 nach Hin- und Herschalten', await betrag1.inputValue(), '60.5');

  await p.knopf('Buchung speichern').click();
  const t = await p.warteAufDaten('Splittbuchung', 'transactions', x => x.bookingText === 'Agentensplitt');
  const [a, b] = t.splits;
  p.gleich('Teil 1', [a.amount, a.sphere, a.department, a.mainCategory.slice(0, 5), a.skrAccount], [60.5, 'zweckbetrieb', 'Tennis', '44000', '44000']);
  p.gleich('Teil 2 ist die Vorgabe', [b.amount, b.skrAccount], [39.5, '68500']);

  // Gespeicherte Splittbuchung öffnen und unverändert speichern: Teile bleiben gleich
  await s.reload();
  await p.bereit();
  await p.menue('Buchungen & Journal', 'finance');
  await s.getByPlaceholder(/Buchungstext, Beleg-Nr/).fill('Agentensplitt');
  await s.getByTitle('Buchung bearbeiten').first().click();
  await p.knopf('Änderungen speichern').click();
  await s.waitForTimeout(800);
  const danach = (await p.daten('transactions')).find(x => x.id === t.id);
  p.gleich('Teile nach erneutem Speichern', danach.splits, t.splits);
}
