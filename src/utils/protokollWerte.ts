/**
 * Lesbare Werte im Änderungsprotokoll eines Mitglieds: deutsche Bezeichnungen statt der gespeicherten Kennungen
 * („active“ → „Aktiv“, „sepa“ → „SEPA-Lastschrift“, „2026-10-01“ → „01.10.2026“), wie Android
 * `MemberAudit.anzeige`.
 *
 * Zwei Wege (Wunsch Johannes, 7.12.2026: Historie auf Deutsch):
 *  - `protokollWert` beim Schreiben eines neuen Eintrags.
 *  - `protokollAnzeige` beim Anzeigen: Ältere Einträge des Desktops stehen noch mit Kennungen in der Datenbank. Übersetzt
 *    wird nur, was genau eine bekannte Kennung des jeweiligen Feldes ist; schon Deutsches bleibt, wie es ist.
 */
import { STANDARD_STATUS, statusNameVon, type MitgliedsStatus } from './mitgliedsstatus';
import { artName, findeArt, type MitgliedsArt } from './mitgliedsarten';

export const STATUS_TEXT: Record<string, string> = { active: 'Aktiv', passive: 'Passiv', suspended: 'Ruhend', terminated: 'Gekündigt' };
export const ZAHLART_TEXT: Record<string, string> = {
  sepa: 'SEPA-Lastschrift',
  transfer: 'Überweisung',
  cash: 'Bargeld',
  standing_order: 'Dauerauftrag',
  exempt: 'Beitragsfrei'
};
export const ZAHLWEISE_TEXT: Record<string, string> = {
  monthly: 'monatlich',
  quarterly: 'vierteljährlich',
  half_yearly: 'halbjährlich',
  yearly: 'jährlich',
  none: 'beitragsfrei'
};
export const GESCHLECHT_TEXT: Record<string, string> = { m: 'männlich', w: 'weiblich', d: 'divers', none: '–' };

const DATUM = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATUMSFELDER = new Set(['entryDate', 'exitDate', 'birthDate']);

const euro = (n: number) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/** Wert für einen neuen Protokolleintrag. Leer wird „–“. */
export function protokollWert(
  feld: string,
  wert: unknown,
  arten: readonly MitgliedsArt[],
  statusListe: readonly MitgliedsStatus[] = STANDARD_STATUS
): string {
  if (feld === 'dataPrivacyConsent') return wert ? 'Zugestimmt' : 'Nicht erteilt';
  if (wert === undefined || wert === null || wert === '') return '–';
  const roh = String(wert);
  switch (feld) {
    case 'status':
      // `wert` ist die Kennung des Status (`statusKennung`)
      return statusNameVon(statusListe, roh);
    case 'paymentMethod':
      return ZAHLART_TEXT[roh] ?? roh;
    case 'feePeriod':
      return ZAHLWEISE_TEXT[roh] ?? roh;
    case 'gender':
      return GESCHLECHT_TEXT[roh] ?? roh;
    case 'membershipType':
      return artName(arten, roh);
    case 'feeAmount': {
      const n = Number(roh);
      return Number.isFinite(n) ? euro(n) : roh;
    }
  }
  if (DATUMSFELDER.has(feld)) {
    const d = DATUM.exec(roh);
    if (d) return `${d[3]}.${d[2]}.${d[1]}`;
  }
  return roh;
}

/** Gespeicherten Wert anzeigen: Kennungen älterer Einträge übersetzen, alles andere unverändert. */
export function protokollAnzeige(feld: string | undefined, wert: unknown, arten: readonly MitgliedsArt[]): string {
  if (wert === undefined || wert === null || wert === '' || wert === false) return '–';
  const roh = String(wert);
  if (!feld) return roh;
  if (feld === 'dataPrivacyConsent' && (roh === 'true' || roh === 'false')) return roh === 'true' ? 'Zugestimmt' : 'Nicht erteilt';
  const karte = { status: STATUS_TEXT, paymentMethod: ZAHLART_TEXT, feePeriod: ZAHLWEISE_TEXT, gender: GESCHLECHT_TEXT }[feld];
  if (karte) return karte[roh] ?? roh;
  if (feld === 'membershipType') return findeArt(arten, roh) ? artName(arten, roh) : roh;
  if (feld === 'feeAmount' && /^-?\d+(\.\d+)?$/.test(roh)) return euro(Number(roh));
  if (DATUMSFELDER.has(feld)) {
    const d = DATUM.exec(roh);
    if (d) return `${d[3]}.${d[2]}.${d[1]}`;
  }
  return roh;
}
