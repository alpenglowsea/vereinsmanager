/**
 * Unterschriften der Vorstandsmitglieder (Wunsch Johannes, 30.12.2026). Jedes Vorstandsmitglied kann seine Unterschrift
 * hinterlegen (`signature` am Eintrag in `boardMembers`) und festlegen, in welche Dokumente sie kommt (`signatureFor`).
 *
 * Zuwendungsbestätigung, Einladung und Rechnung haben Platz für eine Unterschrift; dort gilt genau eine Person. Ein
 * Sitzungsprotokoll unterschreiben Leitung und Protokollführung; dort sind mehrere möglich, und eingesetzt wird die
 * Unterschrift erst, wenn jemand im Fenster „Digital unterschreiben“ darauf klickt.
 *
 * Bis 30.12.2026 gab es nur eine Unterschrift ohne Namen (`settings.signature`, für Zuwendungsbestätigungen). Das Feld
 * bleibt und enthält immer die Unterschrift für Zuwendungsbestätigungen: So arbeiten der Vordruck, ältere Sicherungen und
 * ältere Fassungen unverändert weiter. Gleiche Regeln am Handy: `core/settings/VorstandsUnterschriften.kt`.
 */
import type { BoardMember, ClubSettings } from '../types';
import { Unterschrift, leseUnterschrift } from './unterschrift';

export type UnterschriftDokument = 'donation' | 'protocol' | 'invitation' | 'invoice';

export const UNTERSCHRIFT_DOKUMENTE: readonly { id: UnterschriftDokument; name: string; mehrere?: boolean }[] = [
  { id: 'donation', name: 'Spendenbescheinigung' },
  { id: 'protocol', name: 'Sitzungsprotokoll', mehrere: true },
  { id: 'invitation', name: 'Einladung zur Sitzung' },
  { id: 'invoice', name: 'Rechnung' }
];

const gilt = (m: BoardMember, dok: UnterschriftDokument) => !!m.signatureFor?.includes(dok) && leseUnterschrift(m.signature) !== null;

/** Schaltet ein Dokument für eine Person ein oder aus. Wo nur eine Unterschrift Platz hat, verliert sie die bisherige Person. */
export function setzeDokument(liste: readonly BoardMember[], id: string, dok: UnterschriftDokument, an: boolean): BoardMember[] {
  const mehrere = UNTERSCHRIFT_DOKUMENTE.find(d => d.id === dok)?.mehrere;
  return liste.map(m => {
    const ohne = (m.signatureFor || []).filter(d => d !== dok);
    if (m.id === id) return { ...m, signatureFor: an ? [...ohne, dok] : ohne };
    return an && !mehrere && m.signatureFor?.includes(dok) ? { ...m, signatureFor: ohne } : m;
  });
}

/** Setzt oder entfernt die Unterschrift einer Person; ohne Unterschrift gibt es auch keine Dokumente mehr. */
export const setzeUnterschrift = (liste: readonly BoardMember[], id: string, u: Unterschrift | undefined): BoardMember[] =>
  liste.map(m => {
    if (m.id !== id) return m;
    const { signature: _s, signatureFor, ...rest } = m;
    return u ? { ...rest, signature: u, signatureFor: signatureFor ?? [] } : rest;
  });

export interface HinterlegteUnterschrift {
  name: string;
  funktion: string;
  u: Unterschrift;
}

/** Wessen Unterschrift kommt in dieses Dokument? null, wenn keine festgelegt ist. */
export function unterschriftFuer(liste: readonly BoardMember[] | undefined, dok: UnterschriftDokument): HinterlegteUnterschrift | null {
  const m = (liste || []).find(x => gilt(x, dok));
  return m ? { name: (m.name || '').trim(), funktion: (m.role || '').trim(), u: leseUnterschrift(m.signature)! } : null;
}

const TITEL = new Set(['dr', 'prof', 'med', 'dipl', 'ing', 'mag', 'herr', 'frau']);
/** Reihenfolge, Komma, Titel und Großschreibung zählen nicht: „Lang, Franz“ und „Dr. Franz Lang“ sind Franz Lang. */
const vergleichsname = (n: string) =>
  n.toLocaleLowerCase('de-DE').split(/[\s,.]+/).filter(w => w && !TITEL.has(w)).sort().join(' ');

/** Hinterlegte Unterschrift der Person, die ein Protokoll unterschreibt; nur bei gleichem Namen und wenn sie es erlaubt hat. */
export function protokollUnterschrift(liste: readonly BoardMember[] | undefined, name: string): Unterschrift | null {
  const n = vergleichsname(name);
  const m = n ? (liste || []).find(x => gilt(x, 'protocol') && vergleichsname(x.name || '') === n) : undefined;
  return m ? leseUnterschrift(m.signature) : null;
}

/**
 * Warum lässt sich im Protokoll keine hinterlegte Unterschrift einsetzen? null, wenn es geht oder gar keine hinterlegt ist
 * (dann braucht es keinen Hinweis).
 */
export function protokollHinweis(liste: readonly BoardMember[] | undefined, ohneNamen: boolean, name: string): string | null {
  const n = vergleichsname(name);
  if (!n || protokollUnterschrift(liste, name)) return null;
  const mit = (liste || []).filter(m => leseUnterschrift(m.signature) !== null);
  const wo = 'Einstellungen → Vereinsstammdaten → Unterschriften der Vorstandsmitglieder';
  if (mit.some(m => vergleichsname(m.name || '') === n)) {
    return `Für ${name.trim()} ist eine Unterschrift hinterlegt, aber nicht für Protokolle freigegeben. Bitte dort „Sitzungsprotokoll“ anhaken und speichern: ${wo}.`;
  }
  if (mit.length > 0) {
    return `Für „${name.trim()}“ ist keine Unterschrift hinterlegt, nur für ${mit.map(m => (m.name || '').trim() || 'eine Person ohne Namen').join(', ')}. Der Name in der Sitzung muss derselbe sein wie in den Einstellungen (${wo}).`;
  }
  return ohneNamen ? `Die hinterlegte Unterschrift gehört noch niemandem. Bitte zuerst einer Person zuordnen und „Sitzungsprotokoll“ anhaken: ${wo}.` : null;
}

/** Die frühere Unterschrift ohne Namen, solange sie niemandem zugeordnet ist. */
export function unterschriftOhneNamen(s: Pick<ClubSettings, 'signature' | 'boardMembers'> | undefined): Unterschrift | null {
  const alt = leseUnterschrift(s?.signature);
  if (!s || !alt) return null;
  // Aus einem Vorstandsmitglied abgeleitet? Dann ist sie nicht „ohne Namen“.
  return (s.boardMembers || []).some(m => gilt(m, 'donation')) ? null : alt;
}

/** Ordnet die frühere Unterschrift einer Person zu; sie gilt dort weiter für Spendenbescheinigungen. */
export const ordneZu = (liste: readonly BoardMember[], id: string, u: Unterschrift): BoardMember[] =>
  setzeDokument(setzeUnterschrift(liste, id, u), id, 'donation', true);

/** Wert für `settings.signature` beim Speichern: die der festgelegten Person, sonst die frühere ohne Namen. */
export const spendenUnterschrift = (liste: readonly BoardMember[], ohneNamen: Unterschrift | null): Unterschrift | undefined =>
  unterschriftFuer(liste, 'donation')?.u ?? ohneNamen ?? undefined;
