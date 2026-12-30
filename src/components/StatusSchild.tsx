import React from 'react';
import type { MembershipStatus } from '../types';
import { statusName, type MitgliedsStatus } from '../utils/mitgliedsstatus';

/** Farbpunkt je Verhalten, für Auswahllisten (dort sind keine Farben möglich). */
export const STATUS_PUNKT: Record<MembershipStatus, string> = { active: '🟢', passive: '⚪', suspended: '🟡', terminated: '🔴' };

const FARBE: Record<MembershipStatus, string> = {
  active: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  passive: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  suspended: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  terminated: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'
};

/** Status eines Mitglieds: Name aus den Einstellungen, Farbe nach dem Verhalten. */
export const StatusSchild: React.FC<{ mitglied: { status: MembershipStatus; statusId?: string }; liste: readonly MitgliedsStatus[]; gross?: boolean }> = ({
  mitglied,
  liste,
  gross
}) => {
  const name = statusName(liste, mitglied);
  return (
    <span
      title={name}
      className={`inline-flex items-center max-w-full rounded-full font-bold ${gross ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[10px] uppercase'} ${FARBE[mitglied.status] ?? FARBE.passive}`}
    >
      <span className="truncate">{gross ? `${STATUS_PUNKT[mitglied.status] ?? ''} ${name}` : name}</span>
    </span>
  );
};
