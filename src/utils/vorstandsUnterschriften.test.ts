import { describe, expect, it } from 'vitest';
import {
  ordneZu, protokollHinweis, protokollUnterschrift, setzeDokument, setzeUnterschrift, spendenUnterschrift, unterschriftFuer, unterschriftOhneNamen
} from './vorstandsUnterschriften';
import type { BoardMember } from '../types';

const u = (x: number) => ({ aspect: 3, strokes: [[[0, 0], [x, 1]]] });
const vorstand: BoardMember[] = [
  { id: 'a', role: '1. Vorsitzende', name: 'Anna Berg' },
  { id: 'b', role: 'Kassenwart', name: 'Bernd  Tal' }
];

describe('Unterschriften der Vorstandsmitglieder', () => {
  it('eine Person je Spendenbescheinigung, Einladung und Rechnung; mehrere beim Protokoll', () => {
    let l = setzeUnterschrift(setzeUnterschrift(vorstand, 'a', u(0.1)), 'b', u(0.2));
    for (const d of ['donation', 'protocol'] as const) l = setzeDokument(setzeDokument(l, 'a', d, true), 'b', d, true);
    expect(unterschriftFuer(l, 'donation')).toEqual({ name: 'Bernd  Tal', funktion: 'Kassenwart', u: u(0.2) });
    expect(l[0].signatureFor).toEqual(['protocol']);
    expect(protokollUnterschrift(l, 'anna berg')).toEqual(u(0.1));
    expect(protokollUnterschrift(l, 'Bernd Tal')).toEqual(u(0.2));
    expect(unterschriftFuer(l, 'invoice')).toBeNull();
  });
  it('fremde und nicht freigegebene Namen bekommen keine Unterschrift', () => {
    const l = setzeUnterschrift(vorstand, 'a', u(0.1));
    expect(protokollUnterschrift(l, 'Anna Berg')).toBeNull();
    expect(protokollUnterschrift(setzeDokument(l, 'a', 'protocol', true), 'Anna')).toBeNull();
    expect(protokollUnterschrift(setzeDokument(l, 'a', 'protocol', true), '')).toBeNull();
  });
  it('Häkchen ohne Unterschrift zählt nicht; Entfernen nimmt auch die Dokumente', () => {
    expect(unterschriftFuer(setzeDokument(vorstand, 'a', 'invoice', true), 'invoice')).toBeNull();
    const l = setzeUnterschrift(ordneZu(vorstand, 'a', u(0.3)), 'a', undefined);
    expect(l[0]).toEqual(vorstand[0]);
  });
  it('frühere Unterschrift ohne Namen bleibt gültig, bis sie zugeordnet ist', () => {
    const alt = u(0.5);
    expect(unterschriftOhneNamen({ signature: alt, boardMembers: vorstand })).toEqual(alt);
    expect(spendenUnterschrift(vorstand, alt)).toEqual(alt);
    const l = ordneZu(vorstand, 'b', alt);
    expect(unterschriftOhneNamen({ signature: alt, boardMembers: l })).toBeNull();
    expect(spendenUnterschrift(l, null)).toEqual(alt);
    // Person gelöscht: Die Unterschrift verschwindet mit ihr
    expect(spendenUnterschrift([vorstand[0]], null)).toBeUndefined();
  });
  it('Reihenfolge, Titel und Großschreibung des Namens zählen im Protokoll nicht', () => {
    const l = setzeDokument(setzeUnterschrift(vorstand, 'a', u(0.1)), 'a', 'protocol', true);
    for (const n of ['Berg, Anna', 'Dr. Anna Berg', 'anna  BERG']) expect(protokollUnterschrift(l, n)).toEqual(u(0.1));
    expect(protokollUnterschrift(l, 'Anna Bergmann')).toBeNull();
  });
  it('sagt, warum im Protokoll nichts einzusetzen ist', () => {
    const l = setzeUnterschrift(vorstand, 'a', u(0.1));
    expect(protokollHinweis(l, false, 'Anna Berg')).toContain('nicht für Protokolle freigegeben');
    expect(protokollHinweis(l, false, 'Bernd Tal')).toContain('nur für Anna Berg');
    expect(protokollHinweis(setzeDokument(l, 'a', 'protocol', true), false, 'Anna Berg')).toBeNull();
    expect(protokollHinweis(vorstand, true, 'Anna Berg')).toContain('gehört noch niemandem');
    expect(protokollHinweis(vorstand, false, 'Anna Berg')).toBeNull();
  });
});
