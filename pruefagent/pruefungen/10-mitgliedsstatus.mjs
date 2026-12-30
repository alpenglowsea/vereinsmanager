import { readFileSync } from 'node:fs';

export const titel = 'Mitgliedschaftsstatus selbst festlegen';

export async function pruefe(p) {
  const s = p.seite;
  const oeffne = async () => { await p.menue('Einstellungen'); await p.knopf('2. Vereinsstammdaten').click(); };
  const karte = s.locator('[data-karte="mitgliedsstatus"]');
  const speichern = async () => { await p.speichernKnopf().click(); await s.locator('header').getByText('Gespeichert', { exact: true }).waitFor(); };
  const neu = async (name, basis) => {
    await karte.getByPlaceholder(/Neuer Status/).fill(name);
    await karte.getByLabel('Verhalten des neuen Status').selectOption(basis);
    await karte.getByRole('button', { name: 'Status hinzufügen' }).click();
  };

  await oeffne();
  await neu('Elternzeit', 'suspended');
  await neu('aktiv', 'passive'); // gibt es schon
  await p.speichernKnopf().click();
  await karte.getByText('Diesen Namen gibt es schon.').waitFor();
  p.gleich('Doppelter Name gespeichert', (await p.daten('settings')).filter(x => x.membershipStatuses).length, 0);
  await karte.getByLabel('Name des Status').last().fill('Probemitglied');
  // Einen vorhandenen umbenennen
  await karte.locator('input[aria-label="Name des Status"][value="Passiv"]').fill('Förderer');
  p.wahr('„Aktiv“ lässt sich löschen', await karte.getByRole('button', { name: 'Aktiv löschen', exact: true }).isDisabled());
  await karte.scrollIntoViewIfNeeded();
  await p.bild('karte');
  await speichern();
  const liste = (await p.daten('settings')).find(x => x.membershipStatuses).membershipStatuses;
  p.gleich('Gespeicherte Liste', liste.map(x => [x.name, x.basis]), [
    ['Aktiv', 'active'], ['Förderer', 'passive'], ['Ruhend', 'suspended'], ['Gekündigt', 'terminated'], ['Elternzeit', 'suspended'], ['Probemitglied', 'passive']
  ]);
  const eltern = liste.find(x => x.name === 'Elternzeit').id;

  // Mitglied auf den eigenen Status setzen
  await p.menue('Mitgliederverwaltung', 'members');
  const m = (await p.daten('members')).find(x => x.status === 'active' && x.paymentMethod === 'sepa' && x.feeAmount > 0);
  await s.getByPlaceholder(/Suche nach Name/).fill(m.memberNumber);
  const zeile = s.locator('tr', { hasText: m.memberNumber }).first();
  await zeile.getByTitle('Bearbeiten').first().click();
  await s.getByRole('button', { name: /3\. Mitgliedschaft/ }).click();
  const feld = s.getByLabel('Mitgliedschaftsstatus');
  p.gleich('Auswahl im Formular', (await feld.locator('option').allInnerTexts()).map(t => t.replace(/^\S+ /, '').trim()),
    ['Aktiv', 'Förderer', 'Ruhend', 'Gekündigt', 'Elternzeit', 'Probemitglied']);
  await feld.selectOption({ value: eltern });
  await p.bild('formular');
  await p.knopf(/speichern/i).click();
  const nachher = await p.warteAufDaten('Mitglied mit eigenem Status', 'members', x => x.id === m.id && x.statusId === eltern);
  p.gleich('Verhalten am Mitglied', nachher.status, 'suspended');
  p.gleich('Beitrag unverändert', nachher.feeAmount, m.feeAmount);
  const eintrag = await p.warteAufDaten('Historie', 'audit_logs', l => l.memberId === m.id && l.changes?.some(c => c.newValue === 'Elternzeit'));
  p.gleich('Historie, vorheriger Status', eintrag.changes.find(c => c.field === 'status').oldValue, 'Aktiv');
  await zeile.locator('td[data-col-content="status"]').getByText('Elternzeit').waitFor();
  await p.bild('tabelle');

  // Filter über der Tabelle
  await s.getByPlaceholder(/Suche nach Name/).fill('');
  await s.locator('select', { has: s.locator('option', { hasText: 'Alle Status' }) }).selectOption(eltern);
  p.gleich('Filter „Elternzeit“', await s.locator('td[data-col-content="status"]').count(), 1);
  // Export: Name statt Kennung
  const [datei] = await Promise.all([s.waitForEvent('download'), s.getByRole('button', { name: 'CSV Export' }).click()]);
  p.wahr('CSV enthält „Elternzeit“ nicht', readFileSync(await datei.path(), 'utf8').includes('Elternzeit'));

  const [pdf] = await Promise.all([s.waitForEvent('download'), s.getByRole('button', { name: 'PDF Liste' }).click()]);
  p.wahr('Mitgliederliste als PDF nennt „Elternzeit“ nicht', readFileSync(await pdf.path(), 'latin1').includes('(Elternzeit)'));

  // Löschen mit Verschieben
  await oeffne();
  await karte.getByRole('button', { name: 'Elternzeit löschen' }).click();
  await karte.getByText(/Ein Mitglied hat den Status „Elternzeit“/).waitFor();
  await karte.getByLabel('Verschieben nach').selectOption('active');
  await p.bild('loeschen');
  await karte.getByRole('button', { name: 'Verschieben und löschen' }).click();
  await speichern();
  const zurueck = await p.warteAufDaten('Verschobenes Mitglied', 'members', x => x.id === m.id && x.status === 'active');
  p.wahr('Eigener Status hängt noch am Mitglied', !zurueck.statusId);
  p.gleich('Beitrag nach dem Verschieben', [zurueck.feeAmount, zurueck.paymentMethod], [m.feeAmount, m.paymentMethod]);

  // Statistik und PDF: Name statt Verhalten; Sammelbearbeitung kennt den eigenen Status
  await p.menue('Mitgliederverwaltung', 'members');
  await s.getByPlaceholder(/Suche nach Name/).fill(m.memberNumber);
  await s.locator('select', { has: s.locator('option', { hasText: 'Alle Status' }) }).selectOption('all');
  await zeile.locator('input[type=checkbox]').check();
  await s.getByRole('button', { name: 'Stammdaten bearbeiten' }).click();
  await s.getByText('Mitgliedsstatus anpassen').click();
  await s.getByRole('button', { name: /Probemitglied/ }).click();
  await p.bild('sammel');
  await s.getByRole('button', { name: /Mitglieder aktualisieren/ }).click();
  const probe = liste.find(x => x.name === 'Probemitglied').id;
  await p.warteAufDaten('Sammelbearbeitung', 'members', x => x.id === m.id && x.statusId === probe && x.status === 'passive');
  await p.menue('Mitglieder-Statistiken', 'members');
  await s.locator('select', { has: s.locator('option[value="all"]') }).first().selectOption('all');
  await s.getByPlaceholder(/such/i).last().fill(m.memberNumber);
  await s.locator('tr', { hasText: m.memberNumber }).first().getByText('Probemitglied').waitFor();

  // Vorgemerktes Verschieben verwerfen: Designwechsel setzt die Liste zurück, danach darf Speichern niemanden verschieben
  await oeffne();
  await karte.getByRole('button', { name: 'Probemitglied löschen' }).click();
  await karte.getByRole('button', { name: 'Verschieben und löschen' }).click();
  await p.knopf('1. Allgemeine Einstellungen').click();
  await s.getByText('Dunkler Modus (Dark)').click();
  await p.knopf('2. Vereinsstammdaten').click();
  await speichern();
  await s.waitForTimeout(500);
  p.gleich('Status nach verworfenem Verschieben', (await p.daten('members')).find(x => x.id === m.id).statusId, probe);

  // Dasselbe bei den Mitgliedsarten
  const artKarte = s.locator('div.rounded-3xl', { has: s.getByRole('heading', { name: 'Mitgliedsarten' }) }).last();
  const artLoeschen = async name => {
    const namen = await artKarte.getByLabel('Name der Mitgliedsart').evaluateAll(l => l.map(e => e.value));
    await artKarte.getByTitle('Art löschen').nth(namen.indexOf(name)).click();
    await artKarte.getByRole('button', { name: 'Verschieben und löschen' }).click();
  };
  const art = (await p.daten('settings'))[0].membershipTypes.find(a => a.id === m.membershipType).name;
  await artLoeschen(art);
  await p.knopf('1. Allgemeine Einstellungen').click();
  await s.getByText('Heller Modus (Light)').click();
  await p.knopf('2. Vereinsstammdaten').click();
  await speichern();
  await s.waitForTimeout(500);
  p.gleich('Mitgliedsart nach verworfenem Verschieben', (await p.daten('members')).find(x => x.id === m.id).membershipType, m.membershipType);

  // Status und Mitgliedsart desselben Mitglieds zugleich verschieben: gekündigt bleibt gekündigt
  await karte.getByRole('button', { name: 'Probemitglied löschen' }).click();
  await karte.getByLabel('Verschieben nach').selectOption('terminated');
  await karte.getByRole('button', { name: 'Verschieben und löschen' }).click();
  await artLoeschen(art);
  await speichern();
  const ende = await p.warteAufDaten('Beide Umzüge', 'members', x => x.id === m.id && x.status === 'terminated');
  p.gleich('Mitgliedsart nach beiden Umzügen', ende.membershipType, 'ausgetreten');
}
