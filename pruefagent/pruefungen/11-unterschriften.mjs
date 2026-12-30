/* global document, getComputedStyle */
export const titel = 'Unterschriften der Vorstandsmitglieder';

export async function pruefe(p) {
  const s = p.seite;
  await p.menue('Einstellungen');
  await p.knopf('2. Vereinsstammdaten').click();
  const karte = s.locator('[data-karte="unterschriften"]');
  const speichern = async () => { await p.speichernKnopf().click(); await s.locator('header').getByText('Gespeichert', { exact: true }).waitFor(); };
  const alt = (await p.daten('settings')).find(x => x.signature);
  const [eins, zwei] = alt.boardMembers;
  await karte.scrollIntoViewIfNeeded();
  await p.bild('vorher');

  // Bei jemand anderem „Spendenbescheinigung“ an- und wieder abhaken: Die frühere Unterschrift bleibt
  const zeichne = async wer => {
    await wer.getByRole('button', { name: 'Unterschrift zeichnen' }).click();
    const f = await s.getByRole('dialog').locator('.touch-none').boundingBox();
    await s.mouse.move(f.x + 20, f.y + 40);
    await s.mouse.down();
    await s.mouse.move(f.x + 200, f.y + 90, { steps: 8 });
    await s.mouse.up();
    await s.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  };
  const dritte = alt.boardMembers[2];
  const k3 = karte.locator(`[data-person="${dritte.name}"]`);
  await zeichne(k3);
  await k3.getByLabel('Spendenbescheinigung').check();
  await k3.getByLabel('Spendenbescheinigung').uncheck();
  await speichern();
  p.gleich('Frühere Unterschrift nach An- und Abhaken', (await p.daten('settings'))[0].signature, alt.signature);
  p.gleich('Zuordnen nur an Personen ohne Unterschrift',
    await karte.getByLabel('Person für die frühere Unterschrift').locator('option', { hasText: dritte.name }).count(), 0);

  // Die frühere Unterschrift ohne Namen (steht im Testverein) der ersten Person zuordnen
  await karte.getByText('Diese Unterschrift wurde früher ohne Namen hinterlegt').waitFor();
  await karte.getByLabel('Person für die frühere Unterschrift').selectOption(eins.id);
  await karte.getByRole('button', { name: 'Zuordnen' }).click();
  const k1 = karte.locator(`[data-person="${eins.name}"]`), k2 = karte.locator(`[data-person="${zwei.name}"]`);
  p.wahr('Spendenbescheinigung nach dem Zuordnen nicht angehakt', await k1.getByLabel('Spendenbescheinigung').isChecked());

  // Zweite Person zeichnet selbst; vorher sind die Dokumente gesperrt
  p.wahr('Dokumente ohne Unterschrift wählbar', await k2.getByLabel('Rechnung').isDisabled());
  await k2.getByRole('button', { name: 'Unterschrift zeichnen' }).click();
  const flaeche = s.getByRole('dialog').locator('.touch-none');
  const b = await flaeche.boundingBox();
  await s.mouse.move(b.x + 20, b.y + b.height * 0.7);
  await s.mouse.down();
  for (let i = 1; i <= 12; i++) await s.mouse.move(b.x + 20 + i * 12, b.y + b.height * (i % 2 ? 0.3 : 0.7));
  await s.mouse.up();
  await p.bild('zeichnen');
  await s.getByRole('button', { name: 'Übernehmen', exact: true }).click();
  for (const d of ['Rechnung', 'Einladung zur Sitzung', 'Sitzungsprotokoll', 'Spendenbescheinigung']) await k2.getByLabel(d).check();
  await k1.getByLabel('Sitzungsprotokoll').check();
  p.wahr('Zwei Personen auf der Spendenbescheinigung', !(await k1.getByLabel('Spendenbescheinigung').isChecked()));
  p.wahr('Protokoll nur für eine Person', await k2.getByLabel('Sitzungsprotokoll').isChecked());
  await p.bild('fertig');
  await speichern();

  const e = (await p.daten('settings')).find(x => x.boardMembers);
  const [n1, n2] = e.boardMembers;
  p.gleich('Unterschrift der ersten Person', n1.signature, alt.signature);
  p.gleich('Dokumente der ersten Person', n1.signatureFor, ['protocol']);
  p.gleich('Dokumente der zweiten Person', [...n2.signatureFor].sort(), ['donation', 'invitation', 'invoice', 'protocol']);
  p.gleich('Unterschrift für Spendenbescheinigungen', e.signature, n2.signature);

  // Nach Neustart unverändert, kein Hinweis „ohne Namen“
  await s.reload();
  await p.bereit();

  // Protokoll: Knopf nur, wenn die Leitung ein Vorstandsmitglied mit Freigabe ist; nichts unterschreibt von selbst
  const sitzung = (await p.daten('meetings')).find(m => !(m.signatures || []).length && m.status !== 'cancelled');
  await p.setzeDaten('meetings', { ...sitzung, title: 'Agent Unterschrift', status: 'review', chairperson: eins.name, minuteKeeper: 'Niemand Bekannt' });
  await s.reload();
  await p.bereit();
  await p.menue('Sitzungen');
  await s.getByPlaceholder(/Sitzung, TOP/).fill('Agent Unterschrift');
  p.gleich('Unterschriften vor dem Klick', ((await p.daten('meetings')).find(m => m.id === sitzung.id).signatures || []).length, 0);
  await s.getByRole('button', { name: 'Digital unterschreiben' }).first().click();
  const einsetzen = s.getByRole('button', { name: 'Hinterlegte Unterschrift einsetzen' });
  await einsetzen.waitFor();
  await p.bild('protokoll');
  await einsetzen.click();
  const m = await p.warteAufDaten('Unterschrift im Protokoll', 'meetings', x => x.id === sitzung.id && (x.signatures || []).length === 1);
  p.gleich('Name im Protokoll', m.signatures[0].name, eins.name);
  p.gleich('Linien im Protokoll', m.signatures[0].strokes, alt.signature.strokes);
  p.wahr('Bild der Unterschrift fehlt', (m.signatures[0].signatureDataUrl || '').startsWith('data:image/png'));
  p.wahr('Prüfmerkmal des Protokolltextes fehlt', Boolean(m.signatures[0].contentHash));
  await p.knopf(/Protokollführung/).click();
  await s.waitForTimeout(300);
  p.gleich('Knopf bei unbekannter Protokollführung', await einsetzen.count(), 0);
  await s.getByText(/Für „Niemand Bekannt“ ist keine Unterschrift hinterlegt, nur für/).waitFor();
  await p.bild('protokoll-danach');

  // Dunkles Design: Unterschrift und Zeichenfeld stehen auf Weiß. Schreibweise „Nachname, Vorname“ gilt als derselbe Name;
  // eine gezeichnete Unterschrift lässt sich durch die hinterlegte ersetzen.
  const gezeichnet = { ...m.signatures[0], id: 'sig-agent', role: m.signatures[0].role, strokes: [[[0.1, 0.5], [0.6, 0.6]]] };
  const [vor, ...nach] = zwei.name.split(' ');
  await p.setzeDaten('meetings', { ...m, chairperson: `${nach.join(' ')}, ${vor}`, signatures: [{ ...gezeichnet, name: `${nach.join(' ')}, ${vor}` }] });
  await s.reload();
  await p.bereit();
  await p.menue('Einstellungen');
  await p.knopf('1. Allgemeine Einstellungen').click();
  await s.getByText('Dunkler Modus (Dark)').click();
  await p.menue('Sitzungen');
  await s.getByPlaceholder(/Sitzung, TOP/).fill('Agent Unterschrift');
  await s.getByRole('button', { name: /1\/2 unterschrieben/ }).first().click();
  p.wahr('Dunkles Design ist nicht an', await s.evaluate(() => document.documentElement.classList.contains('dark')));
  const farbe = l => l.evaluate(e => getComputedStyle(e).backgroundColor);
  for (const [was, l] of [['Zeichenfeld', s.locator('canvas').locator('..')], ['Gespeicherte Unterschrift', s.getByAltText(/^Unterschrift von/).locator('..')]]) {
    p.wahr(`${was} im dunklen Design nicht weiß: ${await farbe(l)}`, /^(rgb\(255, 255, 255\)|oklch\(1 0 0\)|color\(srgb 1 1 1\))$/.test(await farbe(l)));
  }
  await p.bild('protokoll-dunkel');
  await s.getByRole('button', { name: 'Durch hinterlegte Unterschrift ersetzen' }).click();
  const ersetzt = await p.warteAufDaten('Ersetzte Unterschrift', 'meetings', x => x.id === sitzung.id && JSON.stringify(x.signatures?.[0]?.strokes) === JSON.stringify(n2.signature.strokes));
  p.gleich('Zahl der Unterschriften nach dem Ersetzen', ersetzt.signatures.length, 1);
  await s.waitForTimeout(400);
  await p.bild('protokoll-dunkel-ersetzt');
}
