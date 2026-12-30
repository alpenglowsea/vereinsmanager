import { describe, expect, it } from 'vitest';
import {
  STANDARD_STATUS, anzahlMitStatus, endziel, leseStatus, neuerStatus, pruefeStatus, statusAusText, statusAuswahl, statusFelder, statusHistorie,
  statusKennung, statusLoeschen, statusName, statusWiederherstellen, statusZumSpeichern
} from './mitgliedsstatus';
import { wendeSammelRegelnAn, wirdEingezogen } from './mitgliedRegeln';
import { uebernehmeMitglied } from '../services/memberImportService';
import { ergaenzeStammdaten } from '../services/backupContents';
import type { Member } from '../types';

const probe = leseStatus([
  { id: 'active', name: 'Aktiv' },
  { id: 'status-probe', name: 'Probemitglied', basis: 'active' },
  { id: 'status-pause', name: 'Elternzeit', basis: 'suspended' },
  { id: 'kaputt', name: 'X', basis: 'unsinn' },
  { id: 'status-probe', name: 'doppelt', basis: 'passive' }
]);

describe('Mitgliedschaftsstatus', () => {
  it('ohne gespeicherte Liste gelten die vier bisherigen', () => {
    expect(leseStatus(undefined)).toEqual(STANDARD_STATUS);
  });
  it('Unbrauchbares fällt weg, fehlende Standardstatus kommen dazu, ihr Verhalten ist fest', () => {
    expect(probe.map(s => s.id)).toEqual(['active', 'status-probe', 'status-pause', 'passive', 'suspended', 'terminated']);
    expect(leseStatus([{ id: 'passive', name: 'Förderer', basis: 'terminated' }])[0]).toEqual({ id: 'passive', name: 'Förderer', basis: 'passive' });
  });
  it('am Mitglied steht das Verhalten, der eigene Status zusätzlich', () => {
    expect(statusFelder(probe, 'status-pause')).toEqual({ status: 'suspended', statusId: 'status-pause' });
    expect(statusFelder(probe, 'passive')).toEqual({ status: 'passive', statusId: undefined });
    expect(statusName(probe, { status: 'suspended', statusId: 'status-pause' })).toBe('Elternzeit');
  });
  it('ein eigener Status, der nicht zum Verhalten passt oder unbekannt ist, zählt nicht', () => {
    expect(statusKennung(probe, { status: 'terminated', statusId: 'status-probe' })).toBe('terminated');
    expect(statusKennung(probe, { status: 'active', statusId: 'fremd' })).toBe('active');
  });
  it('Beitragseinzug richtet sich nach dem Verhalten', () => {
    const m = { entryDate: '2020-01-01', exitDate: '' };
    expect(wirdEingezogen({ ...m, ...statusFelder(probe, 'status-probe') }, '2026-12-30')).toBe(true);
    expect(wirdEingezogen({ ...m, ...statusFelder(probe, 'status-pause') }, '2026-12-30')).toBe(false);
  });
  it('löschen, wiederherstellen; Aktiv und Gekündigt bleiben', () => {
    const weg = statusLoeschen(probe, 'status-probe');
    expect(statusName(weg, { status: 'active', statusId: 'status-probe' })).toBe('Probemitglied (gelöscht)');
    expect(statusAuswahl(weg).map(s => s.id)).not.toContain('status-probe');
    expect(statusAuswahl(weg, 'status-probe').map(s => s.id)).toContain('status-probe');
    expect(statusWiederherstellen(weg, 'status-probe')).toEqual(probe);
    expect(statusLoeschen(probe, 'active')).toEqual(probe);
  });
  it('Namen prüfen, neue Kennung ist eindeutig, Speichern und Lesen ergibt dasselbe', () => {
    const neu = neuerStatus(probe, ' Aktiv ', 'passive', 1000);
    expect(pruefeStatus([...probe, neu])[`name.${neu.id}`]).toBe('Diesen Namen gibt es schon.');
    expect(neuerStatus([...probe, neu], 'Y', 'active', 1000).id).not.toBe(neu.id);
    expect(leseStatus(JSON.parse(JSON.stringify(statusZumSpeichern(probe))))).toEqual(probe);
  });
  it('Zählung und Import nach Namen', () => {
    const ms = [{ status: 'active' }, { status: 'active', statusId: 'status-probe' }, { status: 'passive', statusId: 'status-probe' }];
    expect(anzahlMitStatus(probe, ms, 'status-probe')).toBe(1);
    expect(anzahlMitStatus(probe, ms, 'active')).toBe(1);
    expect(statusAusText(probe, ' elternzeit ')).toBe('status-pause');
    expect(statusAusText(probe, 'irgendwas')).toBeNull();
  });
  it('Sammelbearbeitung: eigener Status bei gleichem Verhalten, Austritt nimmt ihn weg', () => {
    const m = { status: 'active', membershipType: 'full', feePeriod: 'yearly', feeAmount: 10, paymentMethod: 'sepa' } as Member;
    const a = wendeSammelRegelnAn(m, statusFelder(probe, 'status-probe'), '2026-12-30').mitglied;
    expect([a.status, a.statusId, a.feeAmount]).toEqual(['active', 'status-probe', 10]);
    const zurueck = wendeSammelRegelnAn(a, statusFelder(probe, 'active'), '2026-12-30').mitglied;
    expect([zurueck.status, zurueck.statusId]).toEqual(['active', undefined]);
    const weg = wendeSammelRegelnAn(a, { membershipType: 'ausgetreten' }, '2026-12-30').mitglied;
    expect([weg.status, weg.statusId, weg.feeAmount]).toEqual(['terminated', undefined, 0]);
  });
  it('gelöschter Status wird mit seinem Exportnamen wieder erkannt', () => {
    const weg = statusLoeschen(probe, 'status-pause');
    expect(statusAusText(weg, 'Elternzeit (gelöscht)')).toBe('status-pause');
    expect(statusAusText(weg, 'Elternzeit')).toBeNull();
  });
  it('„Ausgetreten“ behält einen eigenen Status, der wie Gekündigt zählt', () => {
    const m = { status: 'terminated', statusId: 'status-tot', membershipType: 'full' } as Member;
    expect(wendeSammelRegelnAn(m, { membershipType: 'ausgetreten' }, '2026-12-30').mitglied.statusId).toBe('status-tot');
  });
  it('Import aktualisiert auch den eigenen Status', () => {
    const alt = { status: 'active', statusId: 'status-probe', address: {}, bankDetails: {} } as unknown as Member;
    const neu = { ...alt, status: 'suspended', statusId: 'status-pause' } as Member;
    expect(uebernehmeMitglied(alt, neu, ['status']).statusId).toBe('status-pause');
    expect(uebernehmeMitglied(alt, { ...neu, statusId: undefined } as Member, ['status']).statusId).toBeUndefined();
    expect(uebernehmeMitglied(alt, neu, []).statusId).toBe('status-probe');
  });
  it('Verschiebekette endet beim letzten Ziel, auch bei einem Kreis', () => {
    expect(endziel({ a: 'b', b: 'c' }, 'b')).toBe('c');
    expect(['a', 'b']).toContain(endziel({ a: 'b', b: 'a' }, 'b'));
  });
  it('Historie beim Löschen ohne Verschieben und beim Wiederherstellen', () => {
    const weg = statusLoeschen(probe, 'status-pause');
    expect(statusHistorie(probe, weg, {}).map(h => [h.id, h.alt, h.neu])).toEqual([['status-pause', 'Elternzeit', 'Elternzeit (gelöscht)']]);
    expect(statusHistorie(probe, weg, { 'status-pause': 'active' })).toEqual([]);
    expect(statusHistorie(weg, probe, {}).map(h => h.neu)).toEqual(['Elternzeit']);
  });
  it('Sicherung „Ergänzen“: Status der Datei kommen dazu, eine fremde Spendenunterschrift nicht ohne Namen', () => {
    const datei = {
      membershipStatuses: [{ id: 'active', name: 'Anders', basis: 'active' }, { id: 'status-neu', name: 'Neu', basis: 'passive' }],
      signature: { aspect: 3, strokes: [[[0, 0], [1, 1]]] },
      boardMembers: [{ id: 'x', role: 'R', name: 'N', signatureFor: ['donation'] }]
    };
    const hier = { membershipStatuses: [{ id: 'active', name: 'Aktiv', basis: 'active' }], boardMembers: [{ id: 'y', role: 'R', name: 'Hier' }] };
    const e = ergaenzeStammdaten(datei, hier, {})!;
    expect(leseStatus(e.membershipStatuses).slice(0, 2).map(s => s.name)).toEqual(['Aktiv', 'Neu']);
    expect(e.signature).toBeUndefined();
    expect(ergaenzeStammdaten(datei, { clubName: '' }, {})!.signature).toBeDefined();
  });
});
