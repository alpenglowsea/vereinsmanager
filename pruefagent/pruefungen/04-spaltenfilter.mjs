export const titel = 'Spaltenfilter in den Buchungen';

export async function pruefe(p) {
  const s = p.seite;
  const alle = await p.daten('transactions');
  await p.menue('Buchungen & Journal', 'finance');
  const anzahl = async () => Number((await s.locator('main').innerText()).match(/Belege\s*\n?\s*(\d+)/i)?.[1]);
  p.gleich('Buchungen ohne Filter', await anzahl(), alle.length);

  await s.getByRole('button', { name: /Spalte Datum filtern/ }).click();
  await s.getByLabel('Datum von').fill('2026-03-01');
  await s.getByLabel('Datum bis').fill('2026-03-31');
  await s.getByRole('button', { name: 'OK', exact: true }).click();
  await s.waitForTimeout(400);
  const maerz = alle.filter(t => t.date >= '2026-03-01' && t.date <= '2026-03-31');
  p.gleich('Buchungen im März 2026', await anzahl(), maerz.length);

  await s.getByRole('button', { name: /Spalte Betrag.* filtern/ }).click();
  await s.getByLabel(/Betrag.* von/).fill('100');
  await s.getByRole('button', { name: 'OK', exact: true }).click();
  await s.waitForTimeout(400);
  await p.bild('zwei-filter');
  const beide = await anzahl();
  p.wahr(`Zweiter Filter wirkt nicht zusätzlich (${maerz.length} → ${beide})`, beide > 0 && beide < maerz.length);

  // In einen anderen Bereich und zurück: Filter bleibt stehen; nach Neustart ist er weg.
  await p.menue('Kontakte');
  await p.menue('Buchungen & Journal', 'finance');
  p.gleich('Filter nach Bereichswechsel', await anzahl(), beide);
  await s.reload();
  await p.bereit();
  await p.menue('Buchungen & Journal', 'finance');
  p.gleich('Filter nach Neustart', await anzahl(), alle.length);
}
