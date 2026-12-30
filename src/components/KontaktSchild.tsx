import React from 'react';
import { Building2, UserPlus } from 'lucide-react';
import type { ClubContact, Member } from '../types';
import { findeKontakt, istMitglied } from '../utils/kontaktRegeln';

interface KontaktSchildProps {
  name: string | undefined;
  /** Weiterer Name, unter dem der Kontakt bekannt sein kann (Firma des Rechnungsempfängers). */
  firma?: string;
  contacts: ClubContact[];
  /** Mitglieder brauchen keinen Kontakt; bei ihnen erscheint kein Knopf (Entscheidung Johannes, 30.12.2026). */
  members: Member[];
  onAnlegen?: (name: string) => void;
}

/**
 * Schildchen neben einem Namen in Buchungs-, Rechnungs- und Spendentabelle:
 * „Kontakt“, wenn er in der Kontaktkartei steht, sonst der Knopf „+ Kontakt“,
 * der das Kontaktfenster mit diesem Namen öffnet.
 */
export const KontaktSchild: React.FC<KontaktSchildProps> = ({ name, firma, contacts, members, onAnlegen }) => {
  if (!name?.trim()) return null;
  const vorhanden = findeKontakt(contacts, name) ?? findeKontakt(contacts, firma);

  if (vorhanden) {
    return (
      <span
        className="inline-flex items-center gap-0.5 px-1.5 py-0.2 text-3xs font-medium bg-orange-50 text-orange-700 border border-orange-200/80 rounded dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/80"
        title={`Gespeicherter Kontakt: ${vorhanden.displayName}`}
      >
        <Building2 className="w-2.5 h-2.5" />
        <span>Kontakt</span>
      </span>
    );
  }
  if (!onAnlegen || istMitglied(members, name)) return null;
  return (
    <button
      type="button"
      onClick={e => {
        e.stopPropagation();
        onAnlegen(name);
      }}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-3xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded transition-colors cursor-pointer dark:text-amber-300 dark:bg-amber-950/40 dark:hover:bg-amber-900/40 dark:border-amber-800/60"
      title={`»${name}« ist noch nicht als Kontakt erfasst. Klicken zum Anlegen.`}
    >
      <UserPlus className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
      <span>+ Kontakt</span>
    </button>
  );
};
