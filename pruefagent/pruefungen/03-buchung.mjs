import { euro } from '../hilfen.mjs';
export const titel = 'Einnahme und Ausgabe buchen, Kontostand auf den Cent';

const cent = z => Math.round(z * 100);

/** Kontostand unabhängig von der App: Startwert plus alle Buchungen des Kontos. */
async function erwartet(p) {
  const start = (await p.daten('accounts')).reduce((n, k) => n + cent(k.initialBalance), 0);
  // Umbuchungen zwischen eigenen Konten ändern die Summe nicht
  return (await p.daten('transactions')).reduce((n, t) =>
    n + (t.type === 'income' ? cent(Math.abs(t.amount)) : t.type === 'expense' ? -cent(Math.abs(t.amount)) : 0), start);
}

export async function pruefe(p) {
  const s = p.seite;
  const vorher = await erwartet(p);
  await p.menue('Buchungen & Journal', 'finance');
  p.wahr(`Gesamt-Liquidität ${euro(vorher / 100)} nicht zu sehen`, (await s.locator('main').innerText()).includes(euro(vorher / 100)));

  for (const [art, betrag, typ] of [[/Einnahme \(\+\)/, '1234.56', 'income'], [/Ausgabe \(-\)/, '0.07', 'expense']]) {
    await p.knopf('Neue Buchung').click();
    await s.getByRole('button', { name: art }).click();
    await s.getByPlaceholder('0,00').first().fill(betrag);
    await s.getByPlaceholder(/Stadtwerke AG/).fill('Prüfagent');
    await s.getByPlaceholder(/Neue Trainingsbälle/).fill(`Agentenbuchung ${typ}`);
    await p.bild(typ);
    await p.knopf('Buchung speichern').click();
    const t = await p.warteAufDaten(`Buchung ${typ}`, 'transactions', x => x.bookingText === `Agentenbuchung ${typ}`);
    p.gleich(`Betrag ${typ}`, cent(Math.abs(t.amount)), typ === 'income' ? 123456 : 7);
    p.gleich(`Art ${typ}`, t.type, typ);
    p.gleich(`Belegnummer ${t.documentNumber} kommt nur einmal vor`,
      (await p.daten('transactions')).filter(x => x.documentNumber === t.documentNumber).length, 1);
  }

  const soll = euro((vorher + 123456 - 7) / 100);
  await s.reload();
  await p.bereit();
  await p.menue('Buchungen & Journal', 'finance');
  p.wahr(`Nach dem Neustart steht nicht ${soll} als Gesamt-Liquidität da`, (await s.locator('main').innerText()).includes(soll));
  await p.bild('nach-neustart');
  p.notiz(`Kontostand vorher ${euro(vorher / 100)}, nachher ${soll}`);
}
