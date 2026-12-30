import React, { useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { Member, MembershipStatus } from '../types';
import {
  MitgliedsStatus, VERHALTEN, aktiveStatus, anzahlMitStatus, istPflichtStatus, neuerStatus, statusLoeschen, statusWiederherstellen
} from '../utils/mitgliedsstatus';

interface Props {
  liste: MitgliedsStatus[];
  onListe: (l: MitgliedsStatus[]) => void;
  /** `name.<id>` */
  fehler: Record<string, string>;
  members: Member[];
  /** Vorgemerkte Umzüge beim Löschen: von Kennung → nach Kennung; ausgeführt beim Speichern. */
  verschiebungen: Record<string, string>;
  onVerschiebungen: (v: Record<string, string>) => void;
}

const eingabe = 'px-3 py-2 bg-white dark:bg-slate-800 border rounded-xl text-xs text-slate-900 dark:text-white';
const rand = 'border-slate-300 dark:border-slate-700';
const verhalten = (b: MembershipStatus) => VERHALTEN.find(v => v.basis === b)!;
const mitglieder = (n: number) => (n === 1 ? '1 Mitglied' : `${n} Mitglieder`);

/** Mitgliedschaftsstatus bearbeiten (Wunsch Johannes, 30.12.2026). Gilt erst mit „Speichern“ oben in der Kopfzeile. */
export const MitgliedsstatusKarte: React.FC<Props> = ({ liste, onListe, fehler, members, verschiebungen, onVerschiebungen }) => {
  const [neuName, setNeuName] = useState('');
  const [neuBasis, setNeuBasis] = useState<MembershipStatus>('active');
  const [frage, setFrage] = useState<{ id: string; ziel: string } | null>(null);
  const aktiv = aktiveStatus(liste);
  const geloeschte = liste.filter(s => s.geloescht);

  const anzahl = (id: string) => {
    let n = verschiebungen[id] ? 0 : anzahlMitStatus(liste, members, id);
    for (const [von, nach] of Object.entries(verschiebungen)) if (nach === id) n += anzahlMitStatus(liste, members, von);
    return n;
  };
  const hinzufuegen = () => {
    if (!neuName.trim()) return;
    onListe([...liste, neuerStatus(liste, neuName, neuBasis)]);
    setNeuName('');
  };
  const loeschen = (id: string, ziel: string | null) => {
    onListe(statusLoeschen(liste, id));
    if (ziel) onVerschiebungen({ ...verschiebungen, [id]: ziel });
    setFrage(null);
  };

  return (
    <div data-karte="mitgliedsstatus" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 shadow-xs space-y-4">
      <div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white">Mitgliedschaftsstatus</h3>
        <p className="text-2xs text-slate-500 dark:text-slate-400 mt-0.5">
          Legen Sie eigene Status an, z. B. „Probemitglied“ oder „Elternzeit“. Das Verhalten bestimmt, wie die App damit rechnet, etwa ob der Beitrag
          eingezogen wird. Die vier vorhandenen Status können Sie umbenennen; „Aktiv“ und „Gekündigt“ braucht die App selbst, sie lassen sich nicht löschen.
        </p>
      </div>

      <div className="space-y-2">
        {aktiv.map(s => {
          const n = anzahl(s.id);
          return (
            <div key={s.id} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-2">
              <div className="flex flex-wrap items-start gap-2">
                <div className="flex-1 min-w-[12rem]">
                  <input
                    type="text"
                    value={s.name}
                    maxLength={40}
                    aria-label="Name des Status"
                    onChange={e => onListe(liste.map(x => (x.id === s.id ? { ...x, name: e.target.value } : x)))}
                    className={`w-full ${eingabe} ${fehler[`name.${s.id}`] ? 'border-rose-500' : rand}`}
                  />
                  {fehler[`name.${s.id}`] && <p className="text-2xs text-rose-600 dark:text-rose-400 mt-0.5">{fehler[`name.${s.id}`]}</p>}
                </div>
                <div className="flex-[2] min-w-[14rem] text-2xs text-slate-500 dark:text-slate-400 pt-1">
                  <p className="font-semibold text-slate-700 dark:text-slate-300">{verhalten(s.basis).name} · {mitglieder(n)}</p>
                  <p>{verhalten(s.basis).erklaerung}</p>
                </div>
                <button
                  type="button"
                  disabled={istPflichtStatus(s.id)}
                  title={istPflichtStatus(s.id) ? 'Diesen Status braucht die App selbst; er lässt sich nur umbenennen' : 'Status löschen'}
                  aria-label={`${s.name} löschen`}
                  onClick={() => (n === 0 ? loeschen(s.id, null) : setFrage({ id: s.id, ziel: aktiv.find(x => x.id !== s.id && x.basis === s.basis)?.id ?? 'active' }))}
                  className="p-1.5 mt-0.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {frage?.id === s.id && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-2 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200">
                  <p>
                    {n === 1 ? 'Ein Mitglied hat' : `${n} Mitglieder haben`} den Status „{s.name}“. Welchen Status sollen sie bekommen? Ohne Verschieben
                    behalten sie ihn; er heißt dann „{s.name} (gelöscht)“.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select value={frage.ziel} onChange={e => setFrage({ id: s.id, ziel: e.target.value })} aria-label="Verschieben nach" className={`${eingabe} border-amber-300 dark:border-amber-800`}>
                      {aktiv.filter(x => x.id !== s.id).map(x => (
                        <option key={x.id} value={x.id}>{x.name}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => loeschen(s.id, frage.ziel)} className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg">
                      Verschieben und löschen
                    </button>
                    <button type="button" onClick={() => loeschen(s.id, null)} className="px-3 py-1.5 bg-white border border-amber-300 font-bold rounded-lg dark:bg-slate-900 dark:border-amber-800">
                      Ohne Verschieben löschen
                    </button>
                    <button type="button" onClick={() => setFrage(null)} className="px-3 py-1.5 font-bold">Abbrechen</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={neuName}
          maxLength={40}
          placeholder="Neuer Status, z. B. Probemitglied"
          onChange={e => setNeuName(e.target.value)}
          onKeyDown={e => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            hinzufuegen();
          }}
          className={`flex-1 min-w-[12rem] ${eingabe} ${rand}`}
        />
        <select value={neuBasis} onChange={e => setNeuBasis(e.target.value as MembershipStatus)} aria-label="Verhalten des neuen Status" className={`${eingabe} ${rand}`}>
          {VERHALTEN.map(v => (
            <option key={v.basis} value={v.basis}>{v.name}: {v.erklaerung}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={hinzufuegen}
          disabled={!neuName.trim()}
          className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold rounded-xl"
        >
          <Plus className="w-3.5 h-3.5" />
          Status hinzufügen
        </button>
      </div>

      {geloeschte.length > 0 && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
          <p className="text-2xs font-semibold text-slate-500 dark:text-slate-400">Gelöschte Status</p>
          {geloeschte.map(s => {
            const ziel = verschiebungen[s.id];
            const n = anzahlMitStatus(liste, members, s.id);
            return (
              <div key={s.id} className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>
                  {s.name}
                  {ziel ? ` – ${mitglieder(n)}: beim Speichern nach „${liste.find(x => x.id === ziel)?.name ?? ziel}“` : n > 0 ? ` – ${mitglieder(n)} noch so eingetragen` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onListe(statusWiederherstellen(liste, s.id));
                    const { [s.id]: _weg, ...rest } = verschiebungen;
                    onVerschiebungen(rest);
                  }}
                  className="inline-flex items-center gap-1 text-2xs font-bold text-blue-600 dark:text-blue-400"
                >
                  <RotateCcw className="w-3 h-3" />
                  Wiederherstellen
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
