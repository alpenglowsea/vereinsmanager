export const titel = 'Mitglied anlegen, Neustart, Historie, Pflichtfelder';

export async function pruefe(p) {
  const s = p.seite;
  const vorher = (await p.daten('members')).length;
  await p.menue('Mitgliederverwaltung', 'members');

  // Ohne Namen darf nichts gespeichert werden
  await p.knopf('Neues Mitglied').click();
  await p.knopf('Mitglied anlegen').click();
  await s.waitForTimeout(600);
  p.gleich('Mitglieder nach leerem Formular', (await p.daten('members')).length, vorher);

  await s.getByPlaceholder('z.B. Maximilian', { exact: true }).fill('Prüfa');
  await s.getByPlaceholder('z.B. Müller', { exact: true }).fill('Agentin-Öß');
  await p.feld('Geburtsdatum').fill('1990-05-17');
  await s.getByRole('button', { name: '2. Adresse & Kontakt' }).click();
  await s.getByPlaceholder('z.B. Hauptstraße').fill('Testweg');
  await s.getByPlaceholder('z.B. 42a').fill('7b');
  await s.getByPlaceholder('z.B. 12345').fill('98765');
  await s.getByPlaceholder('z.B. Musterstadt', { exact: true }).fill('Testhausen');
  await s.getByRole('button', { name: '4. Bank & SEPA-Lastschrift' }).click();
  await s.getByRole('button', { name: 'Überweisung' }).click();
  await p.bild('formular');
  await p.knopf('Mitglied anlegen').click();

  const m = await p.warteAufDaten('Neues Mitglied', 'members', x => x.lastName === 'Agentin-Öß');
  p.gleich('Vorname', m.firstName, 'Prüfa');
  p.gleich('Geburtsdatum', m.birthDate, '1990-05-17');
  p.gleich('Hausnummer', m.address.houseNumber, '7b');
  p.gleich('Zahlungsart', m.paymentMethod, 'transfer');
  const alle = await p.daten('members');
  p.gleich('Anzahl Mitglieder', alle.length, vorher + 1);
  p.gleich('Mitgliedsnummer kommt nur einmal vor', alle.filter(x => x.memberNumber === m.memberNumber).length, 1);
  await p.warteAufDaten('Eintrag in der Historie', 'audit_logs', x => x.memberId === m.id && x.action === 'create');

  await s.reload();
  await p.bereit();
  await p.menue('Mitgliederverwaltung', 'members');
  await s.getByPlaceholder(/such/i).first().fill('Agentin');
  await s.getByText('Agentin-Öß').first().waitFor();
  await p.bild('nach-neustart');
}
