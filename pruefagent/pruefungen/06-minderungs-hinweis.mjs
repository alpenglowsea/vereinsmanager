export const titel = 'Minderungs-Hinweis im Buchungsfenster (T-493)';

export async function pruefe(p) {
  const s = p.seite;
  await p.menue('Buchungen & Journal', 'finance');
  await p.knopf('Neue Buchung').click();

  // Ausgabe auf einem Einnahmenkonto → gelber Hinweis
  await s.getByRole('button', { name: /Ausgabe \(-\)/ }).click();
  p.gleich('Hinweis bei passendem Konto', await s.getByRole('note').count(), 0);
  await p.kontoWaehlen('Nummernkreis (SKR 42) *', '40000');
  const hinweis = s.getByRole('note');
  await hinweis.waitFor();
  await hinweis.scrollIntoViewIfNeeded();

  const kasten = async () => ({
    kreis: await p.auswahl('Nummernkreis (SKR 42) *').boundingBox(),
    konto: await p.auswahl('Konto (SKR 42) *').boundingBox(),
    hinweis: await hinweis.boundingBox()
  });
  const breit = await kasten();
  p.wahr('Hinweis beginnt nicht links unter dem Nummernkreis', Math.abs(breit.hinweis.x - breit.kreis.x) < 2);
  p.wahr('Hinweis reicht nicht bis zum rechten Rand des Kontos',
    Math.abs(breit.hinweis.x + breit.hinweis.width - breit.konto.x - breit.konto.width) < 2);
  await p.bild('breit');

  await s.setViewportSize({ width: 620, height: 900 });
  await s.waitForTimeout(400);
  await hinweis.scrollIntoViewIfNeeded();
  const schmal = await kasten();
  p.wahr('Schmal: Hinweis steht nicht unter dem Konto', schmal.hinweis.y >= schmal.konto.y + schmal.konto.height - 1);
  p.wahr('Schmal: Nummernkreis und Konto stehen nicht untereinander', schmal.konto.y > schmal.kreis.y + 10);
  await p.bild('schmal');

  // Dasselbe als Splittbuchung: Jede Teilbuchung zeigt ihren eigenen Hinweis
  await s.setViewportSize({ width: 1440, height: 900 });
  await s.getByPlaceholder('0,00').first().fill('100');
  await s.getByText('Als Splittbuchung aufteilen').click();
  // Teil 1 übernimmt das gewählte Konto 40000, also auch den Hinweis
  await hinweis.first().waitFor();
  await hinweis.first().scrollIntoViewIfNeeded();
  const teil = await hinweis.first().boundingBox();
  const kreis = await p.auswahl('Nummernkreis (SKR 42) *').boundingBox();
  const konto = await p.auswahl('Konto *').boundingBox();
  p.wahr('Splitt: Hinweis reicht nicht über die volle Breite',
    Math.abs(teil.x - kreis.x) < 2 && Math.abs(teil.x + teil.width - konto.x - konto.width) < 2);
  await p.bild('splitt');
}
