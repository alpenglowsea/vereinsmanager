import { join } from 'node:path';
export const titel = 'Sicherung mit Passwort: hin und zurück ohne Verlust';

const PASSWORT = 'Pruefagent-Testverein-2026';

export async function pruefe(p) {
  const s = p.seite;
  const vorher = await p.daten();
  await p.menue('Einstellungen');
  await s.getByText('3. Datensicherung und Import').click();
  await p.knopf('Sicherung herunterladen').click();
  await s.getByText('Sicherungspaket (.zip)').click();
  await s.getByText('Mit Passwort verschlüsseln').click();
  await s.locator('input[autocomplete=new-password]').nth(0).fill(PASSWORT);
  await s.locator('input[autocomplete=new-password]').nth(1).fill(PASSWORT);
  await s.getByText('Ich habe verstanden und das Passwort').click();
  await p.bild('dialog');
  const [download] = await Promise.all([
    s.waitForEvent('download', { timeout: 60000 }),
    s.locator('button').filter({ hasText: /erstellen|herunterladen|speichern/i }).last().click()
  ]);
  const datei = join(p.umgebung.bericht, 'sicherung-testverein.zip');
  await download.saveAs(datei);

  // Neues, leeres Gerät
  const neu = await p.umgebung.neuePruefung(p.kurz, { leer: true });
  try {
    await neu.einspielen(datei, PASSWORT);
    const nachher = await neu.daten();
    for (const bereich of Object.keys(vorher)) {
      const da = new Map((nachher[bereich] ?? []).map(x => [x.id, x]));
      const anders = vorher[bereich].filter(x => sortiert(x) !== sortiert(da.get(x.id)));
      p.wahr(`${bereich}: ${anders.length} Einträge fehlen oder kamen verändert an, z. B. ${anders[0]?.id}`, anders.length === 0);
      // „kontenrahmen“ legt die App beim Einspielen selbst an (leer, wenn es keine eigenen Konten gibt)
      const neue = [...da.keys()].filter(id => id !== 'kontenrahmen' && !vorher[bereich].some(x => x.id === id));
      p.wahr(`${bereich}: ${neue.length} Einträge zu viel, z. B. ${neue[0]}`, neue.length === 0);
    }
    await neu.bild('neues-geraet');
    p.notiz(`${Object.values(vorher).reduce((n, l) => n + l.length, 0)} Einträge Feld für Feld verglichen`);
  } finally {
    p.fehler.push(...neu.fehler);
    await neu.schliessen();
  }
}

/** Vergleichstext, unabhängig von der Reihenfolge der Felder. */
function sortiert(wert) {
  return JSON.stringify(wert, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);
}
