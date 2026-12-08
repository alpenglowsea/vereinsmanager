import { describe, it, expect } from 'vitest';
import {
  KEIN_FILTER, LEER, alsZahl, datumFeld, filterBeschreibung, filtere, mitFeldFilter, passt, spalteGefiltert, textFeld, werteListe, zahlFeld
} from './spaltenfilter';

interface Z {
  nk: string[];
  betrag: number;
  datum: string;
  notiz?: string;
}
const zeilen: Z[] = [
  { nk: ['40000 - Beiträge'], betrag: 100, datum: '2026-01-10' },
  { nk: ['40400 - Spenden'], betrag: -30, datum: '2026-02-01', notiz: 'Rückerstattung' },
  { nk: ['60000 - Sport', '40000 - Beiträge'], betrag: -80, datum: '2026-03-05' },
  { nk: [], betrag: 10, datum: '' }
];
const nk = textFeld<Z>('skr42', 'Nummernkreis', z => z.nk, 'nummernkreis');
const betrag = zahlFeld<Z>('amount', 'Betrag', z => z.betrag);
const datum = datumFeld<Z>('date', 'Datum', z => z.datum);
const notiz = textFeld<Z>('notes', 'Notizen', z => z.notiz);
const felder = [nk, betrag, datum, notiz];

describe('Spaltenfilter wie Excel', () => {
  it('bietet die vorkommenden Werte mit Anzahl an, sortiert, „(Leer)“ zuletzt', () => {
    expect(werteListe(zeilen, nk)).toEqual([
      { wert: '40000 - Beiträge', anzahl: 2 },
      { wert: '40400 - Spenden', anzahl: 1 },
      { wert: '60000 - Sport', anzahl: 1 },
      { wert: LEER, anzahl: 1 }
    ]);
  });

  it('lässt eine Zeile mit mehreren Werten (aufgeteilte Buchung) durch, wenn einer abgehakt ist', () => {
    const z = mitFeldFilter(KEIN_FILTER, 'nummernkreis', { werte: ['40000 - Beiträge'] });
    expect(filtere(zeilen, felder, z).map(x => x.betrag)).toEqual([100, -80]);
    expect(filtere(zeilen, felder, mitFeldFilter(KEIN_FILTER, 'notes', { werte: [LEER] })).length).toBe(3);
    expect(filtere(zeilen, felder, mitFeldFilter(KEIN_FILTER, 'notes', { werte: [] })).length).toBe(0);
  });

  it('filtert Zahlen und Daten von/bis einschließlich; leere Grenzen zählen nicht', () => {
    expect(filtere(zeilen, felder, { amount: { von: '-30', bis: '10' } }).map(x => x.betrag)).toEqual([-30, 10]);
    expect(filtere(zeilen, felder, { amount: { von: '', bis: '' } }).length).toBe(4);
    expect(filtere(zeilen, felder, { date: { von: '2026-02-01', bis: '2026-03-05' } }).map(x => x.betrag)).toEqual([-30, -80]);
    expect(passt(zeilen[3], datum, { von: '2026-01-01' })).toBe(false);
    expect(alsZahl('1.234,50')).toBe(1234.5);
    expect(alsZahl('1234.5')).toBe(1234.5);
    expect(alsZahl('abc')).toBeNull();
  });

  it('mehrere Spalten gelten zugleich; die Werteliste einer Spalte richtet sich nach den übrigen Filtern', () => {
    const z = { nummernkreis: { werte: ['40000 - Beiträge'] }, amount: { bis: '0' } };
    expect(filtere(zeilen, felder, z).map(x => x.betrag)).toEqual([-80]);
    const ohneNk = filtere(zeilen, felder, z, 'nummernkreis');
    expect(werteListe(ohneNk, nk).map(w => w.wert)).toEqual(['40000 - Beiträge', '40400 - Spenden', '60000 - Sport']);
  });

  it('ohne Filter ist der Zustand genau KEIN_FILTER (für „Filter zurücksetzen“)', () => {
    const a = mitFeldFilter(KEIN_FILTER, 'amount', { von: '5' });
    expect(a).not.toBe(KEIN_FILTER);
    expect(spalteGefiltert(felder, a, 'amount')).toBe(true);
    expect(spalteGefiltert(felder, a, 'date')).toBe(false);
    expect(mitFeldFilter(a, 'amount', null)).toBe(KEIN_FILTER);
    expect(mitFeldFilter(a, 'amount', { von: '', bis: '' })).toBe(KEIN_FILTER);
  });

  it('beschreibt gesetzte Filter kurz', () => {
    expect(
      filterBeschreibung(felder, { nummernkreis: { werte: ['40000 - Beiträge'] }, date: { von: '2026-02-01' }, amount: { von: '1', bis: '9' } })
    ).toBe('Nummernkreis: 40000 - Beiträge · Betrag: ab 1 bis 9 · Datum: ab 01.02.2026');
  });
});
