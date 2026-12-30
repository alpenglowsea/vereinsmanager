/**
 * Mitgliedschaftsstatus, vom Verein in den Einstellungen bearbeitbar (Wunsch Johannes, 30.12.2026). Gespeichert in den
 * Vereinsdaten unter `membershipStatuses`; fehlt das Feld, gelten die vier bisherigen Status.
 *
 * Jeder Status hat ein **Verhalten** (`basis`): Er zählt wie „Aktiv“, „Passiv“, „Ruhend“ oder „Gekündigt“. Danach richten
 * sich Beitragslauf, Statistik, Dashboard, Kalender und Einladungen.
 *
 * Am Mitglied steht im Feld `status` immer das Verhalten (active, passive, suspended, terminated), also dieselben Werte wie
 * bisher. Ein eigener Status kommt zusätzlich ins Feld `statusId`. So rechnen alle Stellen, auch ältere Fassungen der App,
 * ohne Änderung richtig; nur die Anzeige braucht die Liste. Passt `statusId` nicht (mehr) zu `status`, gilt `status`.
 *
 * Gleiche Regeln am Handy: `core/members/Mitgliedsstatus.kt`.
 */
import type { MembershipStatus } from '../types';

export interface MitgliedsStatus {
  id: string;
  name: string;
  basis: MembershipStatus;
  geloescht?: boolean;
}

export const STANDARD_STATUS: readonly MitgliedsStatus[] = [
  { id: 'active', name: 'Aktiv', basis: 'active' },
  { id: 'passive', name: 'Passiv', basis: 'passive' },
  { id: 'suspended', name: 'Ruhend', basis: 'suspended' },
  { id: 'terminated', name: 'Gekündigt', basis: 'terminated' }
];

/** Verhalten zur Auswahl, mit Erklärung. */
export const VERHALTEN: readonly { basis: MembershipStatus; name: string; erklaerung: string }[] = [
  { basis: 'active', name: 'wie Aktiv', erklaerung: 'zählt als aktives Mitglied, Beitrag wird eingezogen' },
  { basis: 'passive', name: 'wie Passiv', erklaerung: 'zählt als passives Mitglied, Beitrag wird eingezogen' },
  { basis: 'suspended', name: 'wie Ruhend', erklaerung: 'bleibt Mitglied, Beitrag wird nicht eingezogen' },
  { basis: 'terminated', name: 'wie Gekündigt', erklaerung: 'zählt als ausgetreten, kein Beitrag' }
];

const BASEN = new Set<string>(STANDARD_STATUS.map(s => s.id));
const MAX_NAME = 40;

export const istStandardStatus = (id: string) => BASEN.has(id);
/** „Aktiv“ und „Gekündigt“ setzt die App selbst (neues Mitglied, Austritt); sie lassen sich umbenennen, aber nicht löschen. */
export const istPflichtStatus = (id: string) => id === 'active' || id === 'terminated';

/** Liest die Liste; Unbrauchbares und doppelte Kennungen fallen weg, fehlende Standardstatus kommen hinten dazu. */
export function leseStatus(roh: unknown): MitgliedsStatus[] {
  const liste: MitgliedsStatus[] = [];
  const gesehen = new Set<string>();
  for (const e of Array.isArray(roh) ? roh : []) {
    if (typeof e !== 'object' || e === null) continue;
    const o = e as Record<string, unknown>;
    const id = typeof o.id === 'string' ? o.id.trim() : '';
    const basis = istStandardStatus(id) ? id : String(o.basis ?? '');
    if (!id || gesehen.has(id) || !BASEN.has(basis)) continue;
    gesehen.add(id);
    const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, MAX_NAME) : id;
    const s: MitgliedsStatus = { id, name, basis: basis as MembershipStatus };
    if (o.geloescht === true && !istPflichtStatus(id)) s.geloescht = true;
    liste.push(s);
  }
  for (const s of STANDARD_STATUS) if (!gesehen.has(s.id)) liste.push({ ...s });
  return liste;
}

type MitStatusFeldern = { status?: string; statusId?: string };

export const aktiveStatus = (liste: readonly MitgliedsStatus[]) => liste.filter(s => !s.geloescht);
export const findeStatus = (liste: readonly MitgliedsStatus[], id: string | undefined) => liste.find(s => s.id === id);

/** Kennung des Status, der am Mitglied gilt: der eigene, wenn es ihn gibt und er zum Verhalten passt, sonst das Verhalten. */
export function statusKennung(liste: readonly MitgliedsStatus[], m: MitStatusFeldern): string {
  const eigen = m.statusId ? findeStatus(liste, m.statusId) : undefined;
  return eigen && eigen.basis === m.status ? eigen.id : m.status || 'active';
}

/** Anzeigename zu einer Kennung; gelöschte mit „(gelöscht)“, unbekannte mit ihrer Kennung. */
export function statusNameVon(liste: readonly MitgliedsStatus[], kennung: string | undefined): string {
  if (!kennung) return '–';
  const s = findeStatus(liste, kennung);
  if (!s) return kennung;
  return s.geloescht ? `${s.name} (gelöscht)` : s.name;
}
export const statusName = (liste: readonly MitgliedsStatus[], m: MitStatusFeldern) => statusNameVon(liste, statusKennung(liste, m));

/** Felder am Mitglied für die gewählte Kennung. `statusId` steht nur bei eigenen Status. */
export function statusFelder(liste: readonly MitgliedsStatus[], kennung: string): { status: MembershipStatus; statusId?: string } {
  const s = findeStatus(liste, kennung);
  if (!s) return { status: 'active', statusId: undefined };
  return { status: s.basis, statusId: istStandardStatus(s.id) ? undefined : s.id };
}

/** Fehler vor dem Speichern, Schlüssel `name.<id>`. */
export function pruefeStatus(liste: readonly MitgliedsStatus[]): Record<string, string> {
  const f: Record<string, string> = {};
  const namen = new Set<string>();
  for (const s of aktiveStatus(liste)) {
    const n = s.name.trim();
    const k = n.toLocaleLowerCase('de-DE');
    if (!n) f[`name.${s.id}`] = 'Bitte einen Namen eingeben.';
    else if (n.length > MAX_NAME) f[`name.${s.id}`] = `Höchstens ${MAX_NAME} Zeichen.`;
    else if (namen.has(k)) f[`name.${s.id}`] = 'Diesen Namen gibt es schon.';
    namen.add(k);
  }
  return f;
}

export function neuerStatus(liste: readonly MitgliedsStatus[], name: string, basis: MembershipStatus, jetzt: number = Date.now()): MitgliedsStatus {
  const anfang = `status-${jetzt.toString(36)}`;
  let id = anfang;
  for (let i = 2; liste.some(s => s.id === id); i++) id = `${anfang}-${i}`;
  return { id, name: name.trim(), basis };
}

export const statusZumSpeichern = (liste: readonly MitgliedsStatus[]): MitgliedsStatus[] =>
  liste.map(s => ({ id: s.id, name: s.name.trim(), basis: s.basis, ...(s.geloescht ? { geloescht: true } : {}) }));

/** Löschen markiert nur, damit Mitglieder, die noch so eingetragen sind, ihren Namen behalten. Pflichtstatus bleiben. */
export const statusLoeschen = (liste: readonly MitgliedsStatus[], id: string): MitgliedsStatus[] =>
  liste.map(s => (s.id === id && !istPflichtStatus(id) ? { ...s, geloescht: true } : s));
export const statusWiederherstellen = (liste: readonly MitgliedsStatus[], id: string): MitgliedsStatus[] =>
  liste.map(s => (s.id === id ? { id: s.id, name: s.name, basis: s.basis } : s));

export const anzahlMitStatus = (liste: readonly MitgliedsStatus[], members: readonly MitStatusFeldern[], id: string) =>
  members.filter(m => statusKennung(liste, m) === id).length;

/** Auswahl fürs Formular: alle nicht gelöschten, dazu der aktuelle, auch wenn er gelöscht ist. */
export const statusAuswahl = (liste: readonly MitgliedsStatus[], aktuell?: string) =>
  liste.filter(s => !s.geloescht || s.id === aktuell).map(s => ({ id: s.id, name: statusNameVon(liste, s.id), basis: s.basis }));

/** Status aus einem Import-Text, wenn er genau so heißt wie einer der Liste (auch „… (gelöscht)“, so steht es im Export); sonst null (dann gelten die Stichwörter). */
export function statusAusText(liste: readonly MitgliedsStatus[], text: string | undefined): string | null {
  const l = (text || '').trim().toLocaleLowerCase('de-DE');
  return l ? (liste.find(s => statusNameVon(liste, s.id).toLocaleLowerCase('de-DE') === l)?.id ?? null) : null;
}

/** Historieneinträge beim Speichern: Status ohne Verschieben gelöscht oder wiederhergestellt (wie bei den Mitgliedsarten, T-402). */
export function statusHistorie(
  vorher: readonly MitgliedsStatus[],
  nachher: readonly MitgliedsStatus[],
  verschiebungen: Readonly<Record<string, string>>
): { id: string; summary: string; alt: string; neu: string }[] {
  const liste: { id: string; summary: string; alt: string; neu: string }[] = [];
  for (const s of nachher) {
    const v = findeStatus(vorher, s.id);
    if (!v) continue;
    const name = s.name.trim();
    if (s.geloescht && !v.geloescht && !verschiebungen[s.id]) {
      liste.push({ id: s.id, summary: `Mitgliedsstatus „${name}“ gelöscht (ohne Verschieben)`, alt: v.name, neu: `${name} (gelöscht)` });
    } else if (!s.geloescht && v.geloescht) {
      liste.push({ id: s.id, summary: `Mitgliedsstatus „${name}“ wiederhergestellt`, alt: `${v.name} (gelöscht)`, neu: name });
    }
  }
  return liste;
}

/** Ziel eines vorgemerkten Umzugs; Ketten werden aufgelöst (A → B, und B wurde danach selbst nach C verschoben: A → C). */
export function endziel(umzuege: Readonly<Record<string, string>>, nach: string): string {
  let ziel = nach;
  for (let i = 0; i < Object.keys(umzuege).length && umzuege[ziel]; i++) ziel = umzuege[ziel];
  return ziel;
}
