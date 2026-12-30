/**
 * Einen Austritt zurücknehmen (30.12.2026). Beim Austritt setzt die App Beitrag 0, „beitragsfrei“ und ein Austrittsdatum.
 * Wird das Mitglied wieder aktiv, blieb das bisher alles stehen: Es zählte als Mitglied, wurde aber nie eingezogen.
 *
 * Jetzt fällt das Austrittsdatum weg, und Art, Beitrag, Zahlweise und Zahlungsart kommen zurück, in dieser Reihenfolge:
 * aus dem noch offenen Formular, aus dem Änderungsprotokoll, sonst aus der Beitragsvorgabe der Mitgliedsart.
 * Gleiche Regeln am Handy: `core/members/Austritt.kt`.
 */
import type { FeePeriod, Member, MemberAuditLog, PaymentMethod } from '../types';
import { BeitragsVorgaben, vorgabeFuer } from './beitragsVorgaben';
import { MitgliedsArt, aktiveArten, istAustritt, istBeitragsfrei, standardArt } from './mitgliedsarten';
import { ZAHLART_TEXT, ZAHLWEISE_TEXT } from './protokollWerte';

export interface StandVorAustritt {
  /** Fehlt, wenn sie nicht mehr zuzuordnen ist (umbenannt, gelöscht) */
  membershipType?: string;
  feeAmount: number;
  feePeriod: FeePeriod;
  paymentMethod: PaymentMethod;
  /** Nur aus dem offenen Formular: Ein vorher schon eingetragenes Datum bleibt */
  exitDate?: string;
}

export type BeitragHerkunft = 'vorher' | 'vorgabe';

export const istAusgetreten = (m: Pick<Member, 'status' | 'membershipType'>) => m.status === 'terminated' || istAustritt(m.membershipType);

const kennungAus = (texte: Record<string, string>, wert: unknown): string | undefined => {
  const w = String(wert ?? '').trim().toLocaleLowerCase('de-DE');
  return Object.keys(texte).find(k => k === w || texte[k].toLocaleLowerCase('de-DE') === w);
};

/** „1.234,50 €“ (neue Einträge) oder „120.5“ (ältere Einträge). */
const betragAus = (wert: unknown): number | undefined => {
  const roh = String(wert ?? '').trim();
  const zahl = Number(roh.includes(',') ? roh.replace(/[^\d,]/g, '').replace(',', '.') : roh || NaN);
  return Number.isFinite(zahl) ? zahl : undefined;
};

/** Stand vor dem letzten Austritt laut Änderungsprotokoll; null, wenn dort nichts Brauchbares steht. */
export function standVorAustritt(logs: readonly MemberAuditLog[], memberId: string, arten: readonly MitgliedsArt[]): StandVorAustritt | null {
  const eintrag = logs
    .filter(l => l.memberId === memberId)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .find(l => l.changes?.some(c => c.field === 'membershipType' && /^(ausgetreten|terminated)$/i.test(String(c.newValue ?? ''))));
  if (!eintrag) return null;
  const alt = (feld: string) => eintrag.changes.find(c => c.field === feld)?.oldValue;
  const artText = String(alt('membershipType') ?? '').trim();
  const art = aktiveArten(arten).find(a => a.id === artText || a.name === artText)?.id;
  const feePeriod = kennungAus(ZAHLWEISE_TEXT, alt('feePeriod')) as FeePeriod | undefined;
  // Zahlweise unverändert: Das Mitglied war schon vor dem Austritt beitragsfrei
  if (!feePeriod) return alt('feePeriod') === undefined ? { membershipType: art, feeAmount: 0, feePeriod: 'none', paymentMethod: 'exempt' } : null;
  return {
    membershipType: art,
    feeAmount: betragAus(alt('feeAmount')) ?? 0,
    feePeriod,
    paymentMethod: (kennungAus(ZAHLART_TEXT, alt('paymentMethod')) as PaymentMethod | undefined) ?? 'sepa'
  };
}

/** Felder nach der Rücknahme. `neueArt`: die Art, wenn der Austritt durch die Wahl einer Mitgliedsart zurückgenommen wird. */
export function austrittZuruecknehmen(
  m: Pick<Member, 'bankDetails'>,
  vorher: StandVorAustritt | null,
  neueArt: string | undefined,
  arten: readonly MitgliedsArt[],
  vorgaben: BeitragsVorgaben
): { felder: Pick<Member, 'membershipType' | 'feeAmount' | 'feePeriod' | 'paymentMethod' | 'exitDate'>; herkunft: BeitragHerkunft } {
  const bekannt = aktiveArten(arten).some(a => a.id === vorher?.membershipType) ? vorher?.membershipType : undefined;
  const membershipType = neueArt ?? bekannt ?? standardArt(arten);
  const exitDate = vorher?.exitDate || undefined;
  const frei = { membershipType, feeAmount: 0, feePeriod: 'none' as const, paymentMethod: 'exempt' as const, exitDate };
  if (istBeitragsfrei(arten, membershipType)) return { felder: frei, herkunft: 'vorher' };
  if (vorher && vorher.feePeriod !== 'none') {
    const { feeAmount, feePeriod, paymentMethod } = vorher;
    return { felder: { membershipType, feeAmount, feePeriod, paymentMethod, exitDate }, herkunft: 'vorher' };
  }
  // Einzeln beitragsfrei gestellt und dieselbe Art: bleibt beitragsfrei
  if (vorher && membershipType === vorher.membershipType) return { felder: frei, herkunft: 'vorher' };
  const v = vorgabeFuer(vorgaben, membershipType);
  if (!v) return { felder: frei, herkunft: 'vorgabe' };
  return {
    felder: { membershipType, feeAmount: v.amount, feePeriod: v.period, paymentMethod: m.bankDetails?.iban ? 'sepa' : 'transfer', exitDate },
    herkunft: 'vorgabe'
  };
}
