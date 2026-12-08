import { describe, it, expect } from 'vitest';
import { protokollAnzeige, protokollWert } from './protokollWerte';
import { leseArten } from './mitgliedsarten';

const arten = leseArten(undefined);

describe('Änderungsprotokoll auf Deutsch', () => {
  it('schreibt neue Einträge mit deutschen Werten', () => {
    expect(protokollWert('status', 'active', arten)).toBe('Aktiv');
    expect(protokollWert('paymentMethod', 'sepa', arten)).toBe('SEPA-Lastschrift');
    expect(protokollWert('feePeriod', 'half_yearly', arten)).toBe('halbjährlich');
    expect(protokollWert('gender', 'w', arten)).toBe('weiblich');
    expect(protokollWert('entryDate', '2026-10-01', arten)).toBe('01.10.2026');
    expect(protokollWert('feeAmount', 60, arten)).toBe('60,00 €');
    expect(protokollWert('membershipType', arten[0].id, arten)).toBe(arten[0].name);
    expect(protokollWert('notes', '', arten)).toBe('–');
    expect(protokollWert('dataPrivacyConsent', false, arten)).toBe('Nicht erteilt');
  });

  it('übersetzt beim Anzeigen nur Kennungen älterer Einträge', () => {
    expect(protokollAnzeige('status', 'terminated', arten)).toBe('Gekündigt');
    expect(protokollAnzeige('status', 'Aktiv', arten)).toBe('Aktiv');
    expect(protokollAnzeige('birthDate', '1990-02-03', arten)).toBe('03.02.1990');
    expect(protokollAnzeige('feeAmount', 120.5, arten)).toBe('120,50 €');
    expect(protokollAnzeige('feeAmount', '60,00 €', arten)).toBe('60,00 €');
    expect(protokollAnzeige('notes', 'active', arten)).toBe('active');
    expect(protokollAnzeige('membershipType', arten[0].id, arten)).toBe(arten[0].name);
    expect(protokollAnzeige('membershipType', 'Ordentlich', arten)).toBe('Ordentlich');
    expect(protokollAnzeige(undefined, '', arten)).toBe('–');
  });
});
