import { describe, expect, it } from 'vitest';
import { austrittZuruecknehmen, standVorAustritt } from './austritt';
import { STANDARD_VORGABEN } from './beitragsVorgaben';
import { STANDARD_ARTEN } from './mitgliedsarten';
import { wendeSammelRegelnAn } from './mitgliedRegeln';
import type { Member, MemberAuditLog } from '../types';

const log = (timestamp: string, werte: Record<string, [unknown, unknown]>, memberId = 'm1') =>
  ({
    id: timestamp, memberId, memberNumber: '1', memberName: '', timestamp, author: '', action: 'update', summary: '',
    changes: Object.entries(werte).map(([field, [oldValue, newValue]]) => ({ field, label: field, oldValue, newValue }))
  }) as unknown as MemberAuditLog;
const austritt = log('2026-05-01T10:00:00Z', {
  status: ['Aktiv', 'Gekündigt'], membershipType: ['Familie', 'Ausgetreten'], feeAmount: ['1.234,50 €', '0,00 €'],
  feePeriod: ['halbjährlich', 'beitragsfrei'], paymentMethod: ['Überweisung', 'Beitragsfrei']
});
const raus = { id: 'm1', status: 'terminated', membershipType: 'ausgetreten', feeAmount: 0, feePeriod: 'none', paymentMethod: 'exempt', exitDate: '2026-05-01' } as Member;

describe('Austritt zurücknehmen', () => {
  it('findet den Stand vor dem Austritt im Protokoll', () => {
    expect(standVorAustritt([austritt], 'm1', STANDARD_ARTEN)).toEqual({ membershipType: 'family', feeAmount: 1234.5, feePeriod: 'half_yearly', paymentMethod: 'transfer' });
    expect(standVorAustritt([austritt], 'm2', STANDARD_ARTEN)).toBeNull();
  });
  it('nimmt den letzten Austritt und versteht ältere Einträge mit Kennungen und geschütztem Leerzeichen', () => {
    const neu = log('2026-06-01T10:00:00Z', { membershipType: ['full', 'ausgetreten'], feeAmount: [60, 0], feePeriod: ['yearly', 'none'], paymentMethod: ['sepa', 'exempt'] });
    expect(standVorAustritt([austritt, neu], 'm1', STANDARD_ARTEN)).toEqual({ membershipType: 'full', feeAmount: 60, feePeriod: 'yearly', paymentMethod: 'sepa' });
    const handy = log('2026-07-01T10:00:00Z', { membershipType: ['Vollmitglied', 'Ausgetreten'], feeAmount: ['84,00\u00a0€', '–'], feePeriod: ['monatlich', 'beitragsfrei'] });
    expect(standVorAustritt([handy, neu], 'm1', STANDARD_ARTEN)).toMatchObject({ feeAmount: 84, feePeriod: 'monthly' });
  });
  it('löscht das Austrittsdatum und stellt den Beitrag wieder her', () => {
    const r = wendeSammelRegelnAn(raus, { status: 'passive' }, '2026-12-30', STANDARD_ARTEN, { vorher: standVorAustritt([austritt], 'm1', STANDARD_ARTEN), vorgaben: STANDARD_VORGABEN });
    expect(r.mitglied).toMatchObject({ status: 'passive', membershipType: 'family', feeAmount: 1234.5, feePeriod: 'half_yearly', paymentMethod: 'transfer' });
    expect(r.mitglied.exitDate).toBeUndefined();
  });
  it('nimmt ohne Protokoll die Beitragsvorgabe; SEPA nur mit IBAN', () => {
    const { felder, herkunft } = austrittZuruecknehmen(raus, null, 'youth', STANDARD_ARTEN, STANDARD_VORGABEN);
    expect(felder).toMatchObject({ membershipType: 'youth', feeAmount: STANDARD_VORGABEN.youth.amount, feePeriod: STANDARD_VORGABEN.youth.period, paymentMethod: 'transfer' });
    expect(herkunft).toBe('vorgabe');
    expect(austrittZuruecknehmen({ bankDetails: { iban: 'DE1' } } as Member, null, 'youth', STANDARD_ARTEN, STANDARD_VORGABEN).felder.paymentMethod).toBe('sepa');
  });
  it('Ehrenmitglied und einzeln Befreite bleiben beitragsfrei', () => {
    expect(austrittZuruecknehmen(raus, standVorAustritt([austritt], 'm1', STANDARD_ARTEN), 'honorary', STANDARD_ARTEN, STANDARD_VORGABEN).felder).toMatchObject({ feeAmount: 0, feePeriod: 'none' });
    const frei = log('2026-05-01T10:00:00Z', { status: ['Aktiv', 'Gekündigt'], membershipType: ['Vollmitglied', 'Ausgetreten'] });
    expect(austrittZuruecknehmen(raus, standVorAustritt([frei], 'm1', STANDARD_ARTEN), undefined, STANDARD_ARTEN, STANDARD_VORGABEN).felder).toMatchObject({ membershipType: 'full', feePeriod: 'none', paymentMethod: 'exempt' });
  });
  it('ein ausdrücklich gesetztes Datum in der Sammelbearbeitung gilt', () => {
    expect(wendeSammelRegelnAn(raus, { status: 'active', exitDate: '2027-01-31' }, 'x').mitglied.exitDate).toBe('2027-01-31');
  });
  it('ohne Austritt bleibt ein eingetragenes künftiges Datum stehen', () => {
    expect(wendeSammelRegelnAn({ ...raus, status: 'active', membershipType: 'full' } as Member, { status: 'passive' }, 'x').mitglied.exitDate).toBe('2026-05-01');
  });
});
