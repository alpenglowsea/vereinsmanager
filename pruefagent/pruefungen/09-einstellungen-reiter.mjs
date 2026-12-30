export const titel = 'Einstellungen: Reiter, Finanzen, kein „Projekt unterstützen“';

export async function pruefe(p) {
  const s = p.seite;
  await p.menue('Einstellungen');
  const reiter = async () => (await s.getByRole('button', { name: /^\d\. / }).allInnerTexts()).map(t => t.trim());
  p.gleich('Reiter', await reiter(), [
    '1. Allgemeine Einstellungen', '2. Vereinsstammdaten', '3. Finanzen', '4. Datensicherung und Import', '5. Problem melden'
  ]);

  await p.knopf('2. Vereinsstammdaten').click();
  const text2 = await s.locator('form').first().innerText();
  p.wahr('Kachel „Offizielle Vereinsstammdaten“ ist noch da', !text2.includes('Offizielle Vereinsstammdaten'));
  for (const t of ['Steuerliche Angaben', 'SEPA-Gläubiger', 'Kontenrahmen (SKR']) {
    p.wahr(`„${t}“ steht noch in den Vereinsstammdaten`, !(await s.locator('main').innerText()).includes(t));
  }
  await p.bild('verein-oben');

  // „Speichern“ steht in der Kopfzeile und bleibt beim Hinunterrollen im Bild; unten gibt es keinen zweiten Knopf
  await s.locator('[data-karte="mitgliedsstatus"]').scrollIntoViewIfNeeded();
  const lage = await p.speichernKnopf().boundingBox();
  p.wahr('„Speichern“ nach dem Rollen nicht im Kopf zu sehen', lage && lage.y >= 0 && lage.y < 64);
  p.gleich('Speichern-Knöpfe in der Seite', await s.locator('form#vereins-formular button[type=submit]').count(), 0);
  await p.bild('speichern-oben');

  // Eingabe in den Vereinsstammdaten darf beim Wechsel zum Reiter Finanzen nicht verloren gehen
  await p.feld(/Vereinsname|Name des Vereins/).fill('TSV Agent 1921');
  await p.knopf('3. Finanzen').click();
  await s.locator('[data-karte="steuer"]').waitFor();
  await s.locator('[data-karte="sepa"]').waitFor();
  await s.getByText(/Kontenrahmen \(SKR/).first().waitFor();
  await p.bild('finanzen');
  await p.feld('Zuständiges Finanzamt').fill('Finanzamt Agentenstadt');
  await p.feld('Vereins-BIC').fill('GENODEF1AGT');
  await p.speichernKnopf().click();
  const e = await p.warteAufDaten('Finanzangaben', 'settings', x => x.taxOffice === 'Finanzamt Agentenstadt');
  p.gleich('BIC gespeichert', e.creditorBic, 'GENODEF1AGT');
  p.gleich('Eingabe aus dem anderen Reiter mitgespeichert', e.clubName, 'TSV Agent 1921');
  await p.bild('finanzen-gespeichert');

  // Fehler im anderen Reiter: Meldung nennt den Reiter, gespeichert wird nichts
  await p.knopf('2. Vereinsstammdaten').click();
  const karte = s.locator('[data-karte="mitgliedsstatus"]');
  await karte.getByLabel('Name des Status').nth(1).fill('');
  await p.knopf('3. Finanzen').click();
  await p.feld('Zuständiges Finanzamt').fill('Finanzamt Falsch');
  await p.speichernKnopf().click();
  await s.getByText(/Nicht gespeichert: Bitte im Reiter „Vereinsstammdaten“/).waitFor();
  await p.bild('fehler-am-knopf');
  await s.waitForTimeout(500);
  p.gleich('Trotz Fehler gespeichert', (await p.daten('settings')).filter(x => x.taxOffice === 'Finanzamt Falsch').length, 0);

  // Nach einem Neustart ist alles noch da
  await s.reload();
  await p.bereit();
  await p.menue('Einstellungen');
  await p.knopf('3. Finanzen').click();
  for (const r of ['1. Allgemeine Einstellungen', '4. Datensicherung und Import', '5. Problem melden']) {
    await p.knopf(r).click();
    p.gleich(`„Speichern“ im Kopf bei „${r}“`, await p.speichernKnopf().count(), 0);
  }
  await p.knopf('3. Finanzen').click();
  p.gleich('Finanzamt nach Neustart', await p.feld('Zuständiges Finanzamt').inputValue(), 'Finanzamt Agentenstadt');
  await s.emulateMedia({ colorScheme: 'dark' });
}
