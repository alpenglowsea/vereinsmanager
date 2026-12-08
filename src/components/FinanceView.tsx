import { sammelHinweis, SammelBericht } from '../utils/buchungSammel';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useGemerkt } from '../utils/gemerkteFilter';
import { FilterZuruecksetzen } from './FilterZuruecksetzen';
import { useSpaltenfilter, SpaltenfilterHinweis, mitFilter } from './SpaltenFilter';
import { textFeld, zahlFeld, datumFeld, type SpaltenFeld } from '../utils/spaltenfilter';
import {
  Transaction,
  TransactionSplit,
  FinancialAccount,
  ClubSettings,
  TaxSphere,
  ReceiptAttachment,
  ClubContact,
  TransactionBulkUpdates
} from '../types';
import { TAX_SPHERES } from '../data/taxSpheres';
import { ExportService } from '../services/exportService';
import { StorageService } from '../services/storage';
import { TransactionDetailsModal } from './TransactionDetailsModal';
import { TransactionBulkEditModal } from './TransactionBulkEditModal';
import { TablePagination, PageSizeOption } from './TablePagination';
import { AuswahlLeiste } from './AuswahlLeiste';
import { ermittleSeitenStatus, wechsleSeite, waehleAlleGefilterten } from '../utils/tableSelection';
import { SortableResizableTh } from './SortableResizableTh';
import { ColumnVisibilityMenu } from './ColumnVisibilityMenu';
import { useResizableColumns, ColumnWidths } from '../hooks/useResizableColumns';
import { useColumnOrder } from '../hooks/useColumnOrder';
import { useColumnVisibility } from '../hooks/useColumnVisibility';
import {
  Plus,
  Search,
  Download,
  Building2,
  Coins,
  Paperclip,
  Upload,
  Trash2,
  Edit2,
  Wallet,
  FileSpreadsheet,
  Camera,
  UserPlus,
  GripVertical,
  SlidersHorizontal,
  FileDown,
  X,
  Split
} from 'lucide-react';
import { bestaetige } from '../utils/dialoge';

export type TransactionSortField =
  | 'date'
  | 'documentNumber'
  | 'partner'
  | 'sphere'
  | 'category'
  | 'receipt'
  | 'amount'
  | 'department'
  | 'notes'
  | 'txType'
  | 'skr42'
  | 'vatRate';

// Feste Breiten für Auswahl-Kästchen- und Aktionsspalte — die übrigen sind
// nur ein sinnvoller Startwert; nach dem ersten Ziehen bzw. Doppelklick
// merkt sich der Browser die eigene Wahl (siehe useResizableColumns).
/** Für den Spaltenfilter: aufgeteilte Buchungen liefern je Teil einen Wert, sonst die Buchung einen. */
const istGeteilt = (t: Transaction) => !!(t.isSplit && t.splits && t.splits.length > 0);
function jeTeil<R>(t: Transaction, f: (x: Transaction | TransactionSplit) => R): R[] {
  return istGeteilt(t) ? t.splits!.map(f) : [f(t)];
}

const CHECKBOX_COL_WIDTH = 40;
const ACTION_COL_WIDTH = 90;
const DEFAULT_TRANSACTION_COLUMN_WIDTHS: ColumnWidths = {
  date: 110,
  documentNumber: 110,
  partner: 260,
  sphere: 150,
  category: 190,
  receipt: 110,
  amount: 130,
  department: 140,
  notes: 200,
  txType: 110,
  skr42: 200,
  vatRate: 100
};
const FINANCE_COLUMN_KEYS = Object.keys(DEFAULT_TRANSACTION_COLUMN_WIDTHS);

// Spalten, die es erst seit dem Ein-/Ausblenden-Menü gibt und die beim
// allerersten Aufruf ausgeblendet starten (siehe useColumnVisibility).
// "Nummernkreis & SKR42-Konto" und "Steuersatz" bleiben sichtbar — Johannes
// hat sie ausdrücklich als eigene, sofort sichtbare Spalten gewünscht;
// Abteilung/Sparte, Notizen und Buchungsart sind Teil der allgemeinen
// Erweiterung und starten wie bei den Mitgliedern ausgeblendet.
const FINANCE_DEFAULT_HIDDEN_COLUMNS = ['department', 'notes', 'txType'];

// Beschriftungen für das Ein-/Ausblenden-Menü.
const FINANCE_COLUMN_LABELS: Record<string, string> = {
  date: 'Datum',
  documentNumber: 'Beleg-Nr.',
  partner: 'Zahlungspartner & Buchungstext',
  sphere: 'Steuer-Sphäre',
  category: 'Kategorie / Konto',
  receipt: 'Beleg',
  amount: 'Betrag (€)',
  department: 'Abteilung/Sparte',
  notes: 'Notizen',
  txType: 'Buchungsart',
  skr42: 'Nummernkreis & SKR42-Konto',
  vatRate: 'Steuersatz'
};

/**
 * Liest ein Feld, das sowohl auf der Buchung selbst als auch (bei einer
 * Splittbuchung) auf jeder einzelnen Teilbuchung getrennt vorkommen kann.
 * Ohne Splitt: einfach der Wert der Buchung. Mit Splitt: Sind sich alle
 * Teilbuchungen einig, gilt dieser gemeinsame Wert — sonst gilt das Feld als
 * "gemischt" (kein einzelner Wert mehr aussagekräftig).
 */
function splitAwareValue<T>(
  tx: Transaction,
  getValue: (source: Transaction | TransactionSplit) => T
): { value: T; mixed: boolean } {
  if (!tx.isSplit || !tx.splits || tx.splits.length === 0) {
    return { value: getValue(tx), mixed: false };
  }
  const values = tx.splits.map(getValue);
  const first = values[0];
  const allSame = values.every(v => v === first);
  return { value: first, mixed: !allSame };
}

interface FinanceViewProps {
  transactions: Transaction[];
  accounts: FinancialAccount[];
  settings: ClubSettings;
  contacts?: ClubContact[];
  onOpenCreateContactFromTx?: (partnerName: string, isIncome: boolean) => void;
  onOpenCreateTx: () => void;
  onOpenEditTx: (tx: Transaction) => void;
  onDeleteTx: (id: string) => void;
  onBulkUpdateTransactions?: (ids: string[], updates: TransactionBulkUpdates) => Promise<SammelBericht | void>;
  onBulkDeleteTransactions?: (ids: string[]) => Promise<void>;
  onOpenBankImport: () => void;
  onOpenTransactionImport?: () => void;
  onOpenReceiptScanner?: () => void;
  onQuickScanReceipt?: (tx: Transaction) => void;
  onOpenAccountManage: () => void;
  onOpenReceiptViewer: (receipt: ReceiptAttachment, docNum: string, text: string) => void;
  onReorderAccounts?: (accounts: FinancialAccount[]) => void;
  onOpenDetailsTx?: (tx: Transaction) => void;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  transactions,
  accounts,
  settings,
  contacts = [],
  onOpenCreateContactFromTx,
  onOpenCreateTx,
  onOpenEditTx,
  onDeleteTx,
  onBulkUpdateTransactions,
  onBulkDeleteTransactions,
  onOpenBankImport,
  onOpenTransactionImport,
  onOpenReceiptScanner,
  onQuickScanReceipt,
  onOpenAccountManage,
  onOpenReceiptViewer,
  onReorderAccounts,
  onOpenDetailsTx,
}) => {
  /**
   * Klick auf einen ändernden Knopf. Ohne Schreibrecht wird nicht die
   * Aktion ausgeführt, sondern der Hinweis gezeigt.
   */
  const [searchQuery, setSearchQuery] = useGemerkt('buchungen', 'searchQuery', '');
  const [selectedAccountId, setSelectedAccountId] = useGemerkt<string>('buchungen', 'selectedAccountId', 'all');
  const [selectedSphere, setSelectedSphere] = useGemerkt<string>('buchungen', 'selectedSphere', 'all');
  const [selectedType, setSelectedType] = useGemerkt<string>('buchungen', 'selectedType', 'all');
  const [receiptFilter, setReceiptFilter] = useGemerkt<string>('buchungen', 'receiptFilter', 'all');
  const [selectedYear, setSelectedYear] = useGemerkt<string>('buchungen', 'selectedYear', 'all');

  // Multi-selection state
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());
  const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] = useState(false);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  // Hinweis nach der Sammelbearbeitung, wenn Buchungen übersprungen wurden (D-30)
  const [sammelMeldung, setSammelMeldung] = useState<string | null>(null);

  // Accounts ordering state & Drag and Drop
  const [localAccounts, setLocalAccounts] = useState<FinancialAccount[]>(accounts);
  const [draggedAccountIndex, setDraggedAccountIndex] = useState<number | null>(null);
  const [dragOverAccountIndex, setDragOverAccountIndex] = useState<number | null>(null);

  useEffect(() => {
    setLocalAccounts(accounts);
  }, [accounts]);

  const handleAccountDragStart = (e: React.DragEvent, index: number) => {
    setDraggedAccountIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', `account_${index}`);
  };

  const handleAccountDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedAccountIndex !== null && draggedAccountIndex !== index) {
      setDragOverAccountIndex(index);
    }
  };

  const handleAccountDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedAccountIndex === null || draggedAccountIndex === targetIndex) {
      setDraggedAccountIndex(null);
      setDragOverAccountIndex(null);
      return;
    }
    const next = [...localAccounts];
    const [moved] = next.splice(draggedAccountIndex, 1);
    next.splice(targetIndex, 0, moved);
    setLocalAccounts(next);
    setDraggedAccountIndex(null);
    setDragOverAccountIndex(null);
    if (onReorderAccounts) {
      onReorderAccounts(next);
    }
  };

  const handleAccountDragEnd = () => {
    setDraggedAccountIndex(null);
    setDragOverAccountIndex(null);
  };

  // Sorting state
  const [sortField, setSortField] = useGemerkt<TransactionSortField>('buchungen', 'sortField', 'date', false);
  const [sortDirection, setSortDirection] = useGemerkt<'asc' | 'desc'>('buchungen', 'sortDirection', 'desc', false);

  const handleSort = (field: TransactionSortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'date' || field === 'amount' ? 'desc' : 'asc');
    }
  };

  // Ziehbare, gespeicherte Spaltenbreiten der Tabelle (siehe useResizableColumns).
  const tableRef = useRef<HTMLTableElement>(null);
  const { widths: colWidths, startResize, autoFit } = useResizableColumns(
    'vereinsmanager:colwidths:finance',
    DEFAULT_TRANSACTION_COLUMN_WIDTHS,
    tableRef
  );

  // Per Drag & Drop änderbare Spaltenreihenfolge (siehe useColumnOrder).
  const {
    order: columnOrder,
    draggedKey,
    dragOverKey,
    handleColDragStart,
    handleColDragOver,
    handleColDrop,
    handleColDragEnd
  } = useColumnOrder('vereinsmanager:colorder:finance', FINANCE_COLUMN_KEYS);

  // Ein-/Ausblenden einzelner Spalten (unabhängig von Reihenfolge & Breite),
  // bedienbar per Rechtsklick auf einen beliebigen Spaltenkopf.
  const { hidden: hiddenColumns, toggle: toggleColumn } = useColumnVisibility(
    'vereinsmanager:colhidden:finance',
    FINANCE_COLUMN_KEYS,
    FINANCE_DEFAULT_HIDDEN_COLUMNS
  );
  const visibleColumnOrder = columnOrder.filter(key => !hiddenColumns.has(key));
  const [columnMenuPos, setColumnMenuPos] = useState<{ x: number; y: number } | null>(null);
  const openColumnMenu = (e: React.MouseEvent<HTMLTableCellElement>) => {
    e.preventDefault();
    setColumnMenuPos({ x: e.clientX, y: e.clientY });
  };

  const dragProps = (key: string) => ({
    isDragging: draggedKey === key,
    isDragOver: dragOverKey === key,
    onColDragStart: handleColDragStart(key),
    onColDragOver: handleColDragOver(key),
    onColDrop: handleColDrop(key),
    onColDragEnd: handleColDragEnd,
    onContextMenu: openColumnMenu
  });

  // Spaltenkopf-Definitionen je Spaltenschlüssel — werden in der per Drag &
  // Drop gewählten Reihenfolge (columnOrder) gerendert statt in fester
  // Quelltext-Reihenfolge.
  const financeHeaderDefs: Record<string, React.ReactNode> = {
    date: (
      <SortableResizableTh
        key="date"
        label="Datum"
        active={sortField === 'date'}
        direction={sortDirection}
        onSort={() => handleSort('date')}
        sortTitle="Nach Datum sortieren"
        colKey="date"
        width={colWidths.date}
        onResizeStart={startResize('date')}
        onAutoFit={() => autoFit('date')}
        {...dragProps('date')}
      />
    ),
    documentNumber: (
      <SortableResizableTh
        key="documentNumber"
        label="Beleg-Nr."
        active={sortField === 'documentNumber'}
        direction={sortDirection}
        onSort={() => handleSort('documentNumber')}
        sortTitle="Nach Belegnummer sortieren"
        colKey="documentNumber"
        width={colWidths.documentNumber}
        onResizeStart={startResize('documentNumber')}
        onAutoFit={() => autoFit('documentNumber')}
        {...dragProps('documentNumber')}
      />
    ),
    partner: (
      <SortableResizableTh
        key="partner"
        label="Zahlungspartner & Buchungstext"
        active={sortField === 'partner'}
        direction={sortDirection}
        onSort={() => handleSort('partner')}
        sortTitle="Nach Zahlungspartner & Buchungstext sortieren"
        colKey="partner"
        width={colWidths.partner}
        onResizeStart={startResize('partner')}
        onAutoFit={() => autoFit('partner')}
        {...dragProps('partner')}
      />
    ),
    sphere: (
      <SortableResizableTh
        key="sphere"
        label="Steuer-Sphäre"
        active={sortField === 'sphere'}
        direction={sortDirection}
        onSort={() => handleSort('sphere')}
        sortTitle="Nach Steuer-Sphäre sortieren"
        colKey="sphere"
        width={colWidths.sphere}
        onResizeStart={startResize('sphere')}
        onAutoFit={() => autoFit('sphere')}
        {...dragProps('sphere')}
      />
    ),
    category: (
      <SortableResizableTh
        key="category"
        label="Kategorie / Konto"
        active={sortField === 'category'}
        direction={sortDirection}
        onSort={() => handleSort('category')}
        sortTitle="Nach Kategorie / Konto sortieren"
        colKey="category"
        width={colWidths.category}
        onResizeStart={startResize('category')}
        onAutoFit={() => autoFit('category')}
        {...dragProps('category')}
      />
    ),
    receipt: (
      <SortableResizableTh
        key="receipt"
        label="Beleg"
        align="center"
        active={sortField === 'receipt'}
        direction={sortDirection}
        onSort={() => handleSort('receipt')}
        sortTitle="Nach Beleg (vorhanden / fehlend) sortieren"
        colKey="receipt"
        width={colWidths.receipt}
        onResizeStart={startResize('receipt')}
        onAutoFit={() => autoFit('receipt')}
        {...dragProps('receipt')}
      />
    ),
    amount: (
      <SortableResizableTh
        key="amount"
        label="Betrag (€)"
        align="right"
        active={sortField === 'amount'}
        direction={sortDirection}
        onSort={() => handleSort('amount')}
        sortTitle="Nach Betrag sortieren"
        colKey="amount"
        width={colWidths.amount}
        onResizeStart={startResize('amount')}
        onAutoFit={() => autoFit('amount')}
        {...dragProps('amount')}
      />
    ),
    department: (
      <SortableResizableTh
        key="department"
        label="Abteilung/Sparte"
        active={sortField === 'department'}
        direction={sortDirection}
        onSort={() => handleSort('department')}
        sortTitle="Nach Abteilung/Sparte sortieren"
        colKey="department"
        width={colWidths.department}
        onResizeStart={startResize('department')}
        onAutoFit={() => autoFit('department')}
        {...dragProps('department')}
      />
    ),
    notes: (
      <SortableResizableTh
        key="notes"
        label="Notizen"
        active={sortField === 'notes'}
        direction={sortDirection}
        onSort={() => handleSort('notes')}
        sortTitle="Nach Notizen sortieren"
        colKey="notes"
        width={colWidths.notes}
        onResizeStart={startResize('notes')}
        onAutoFit={() => autoFit('notes')}
        {...dragProps('notes')}
      />
    ),
    txType: (
      <SortableResizableTh
        key="txType"
        label="Buchungsart"
        active={sortField === 'txType'}
        direction={sortDirection}
        onSort={() => handleSort('txType')}
        sortTitle="Nach Buchungsart sortieren"
        colKey="txType"
        width={colWidths.txType}
        onResizeStart={startResize('txType')}
        onAutoFit={() => autoFit('txType')}
        {...dragProps('txType')}
      />
    ),
    skr42: (
      <SortableResizableTh
        key="skr42"
        label="Nummernkreis & SKR42-Konto"
        active={sortField === 'skr42'}
        direction={sortDirection}
        onSort={() => handleSort('skr42')}
        sortTitle="Nach Nummernkreis & SKR42-Konto sortieren"
        colKey="skr42"
        width={colWidths.skr42}
        onResizeStart={startResize('skr42')}
        onAutoFit={() => autoFit('skr42')}
        {...dragProps('skr42')}
      />
    ),
    vatRate: (
      <SortableResizableTh
        key="vatRate"
        label="Steuersatz"
        align="right"
        active={sortField === 'vatRate'}
        direction={sortDirection}
        onSort={() => handleSort('vatRate')}
        sortTitle="Nach Steuersatz sortieren"
        colKey="vatRate"
        width={colWidths.vatRate}
        onResizeStart={startResize('vatRate')}
        onAutoFit={() => autoFit('vatRate')}
        {...dragProps('vatRate')}
      />
    )
  };

  // Pagination state (25, 50, 100, or 'all')
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(25);

  // Reset to page 1 when any filter or sorting changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedAccountId, selectedSphere, selectedType, receiptFilter, selectedYear, sortField, sortDirection]);

  // Transaction details modal state
  const [selectedDetailTx, setSelectedDetailTx] = useState<Transaction | null>(null);

  const handleRowClick = (tx: Transaction) => {
    if (onOpenDetailsTx) {
      onOpenDetailsTx(tx);
    }
    setSelectedDetailTx(tx);
  };

  // Compute live balance for each account
  const accountBalances = useMemo(() => {
    const balances: Record<string, number> = {};
    accounts.forEach(acc => {
      balances[acc.id] = acc.initialBalance || 0;
    });

    transactions.forEach(tx => {
      if (tx.type === 'transfer' && tx.targetAccountId) {
        // Internal transfer: subtract from source, add to target
        if (balances[tx.accountId] !== undefined) {
          balances[tx.accountId] -= Math.abs(tx.amount);
        }
        if (balances[tx.targetAccountId] !== undefined) {
          balances[tx.targetAccountId] += Math.abs(tx.amount);
        }
      } else {
        if (balances[tx.accountId] !== undefined) {
          balances[tx.accountId] += tx.amount;
        }
      }
    });

    return balances;
  }, [accounts, transactions]);

  const totalLiquidAssets = (Object.values(accountBalances) as number[]).reduce((sum: number, b: number) => sum + b, 0);

  // Available Years
  const years = Array.from(new Set(transactions.map(t => t.date.substring(0, 4)))).sort().reverse();

  // Filtered transactions
  const vorgefilterteBuchungen = useMemo(() => {
    return transactions.filter(t => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          t.documentNumber.toLowerCase().includes(q) ||
          t.bookingText.toLowerCase().includes(q) ||
          t.partner.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.notes && t.notes.toLowerCase().includes(q));
        if (!matches) return false;
      }

      if (selectedAccountId !== 'all' && t.accountId !== selectedAccountId && t.targetAccountId !== selectedAccountId) {
        return false;
      }

      if (selectedSphere !== 'all' && t.sphere !== selectedSphere) {
        return false;
      }

      if (selectedType !== 'all') {
        // Nach der Buchungsart filtern, nicht nach dem Vorzeichen: Eine
        // Umbuchung hat einen positiven Betrag und erschien deshalb vorher
        // unter „Nur Einnahmen“ (D-11). Nur sehr alte Einträge ohne Art
        // werden noch am Vorzeichen erkannt.
        const art = t.type || (t.amount < 0 ? 'expense' : 'income');
        if (art !== selectedType) return false;
      }

      if (receiptFilter === 'has_receipt' && !t.receipt) return false;
      if (receiptFilter === 'no_receipt' && t.receipt) return false;

      if (selectedYear !== 'all' && !t.date.startsWith(selectedYear)) return false;

      return true;
    });
  }, [transactions, searchQuery, selectedAccountId, selectedSphere, selectedType, receiptFilter, selectedYear]);

  // Spaltenfilter wie in Excel (Wunsch Johannes, 7.12.2026): je Spalte, was sie zeigt. Gilt nach Suche und
  // Auswahlfiltern oben; Sortierung, Seiten, Auswahl und Export arbeiten mit dem Ergebnis.
  const spaltenFelder = useMemo<SpaltenFeld<Transaction>[]>(
    () => [
      datumFeld<Transaction>('date', 'Datum', t => t.date),
      textFeld<Transaction>('documentNumber', 'Beleg-Nr.', t => t.documentNumber),
      textFeld<Transaction>('partner', 'Zahlungspartner', t => t.partner),
      textFeld<Transaction>('partner', 'Buchungstext', t => t.bookingText, 'bookingText'),
      textFeld<Transaction>('sphere', 'Steuer-Sphäre', t => jeTeil(t, x => TAX_SPHERES[(x.sphere || t.sphere) as TaxSphere]?.name ?? (x.sphere || t.sphere))),
      textFeld<Transaction>('category', 'Kategorie', t => (istGeteilt(t) ? t.splits!.map(s => s.subCategory || s.category) : [t.category])),
      textFeld<Transaction>('receipt', 'Beleg', t => (t.receipt ? 'mit Beleg' : 'ohne Beleg')),
      zahlFeld<Transaction>('amount', 'Betrag (€, Ausgaben negativ)', t => t.amount),
      textFeld<Transaction>('department', 'Sparte', t => jeTeil(t, x => x.department || 'Gesamtverein')),
      textFeld<Transaction>('notes', 'Notizen', t => t.notes),
      textFeld<Transaction>('txType', 'Buchungsart', t => {
        const art = t.type || (t.amount < 0 ? 'expense' : 'income');
        return art === 'income' ? 'Einnahme' : art === 'expense' ? 'Ausgabe' : 'Umbuchung';
      }),
      textFeld<Transaction>('skr42', 'Nummernkreis', t => jeTeil(t, x => x.mainCategory || t.mainCategory), 'nummernkreis'),
      textFeld<Transaction>('skr42', 'Konto', t => jeTeil(t, x => x.subCategory || x.skrAccount), 'konto'),
      textFeld<Transaction>('vatRate', 'Steuersatz', t => jeTeil(t, x => `${x.vatRate ?? 0} %`))
    ],
    []
  );
  const spaltenfilter = useSpaltenfilter('buchungen', vorgefilterteBuchungen, spaltenFelder);
  const filteredTransactions = spaltenfilter.zeilen;

  const accMap = useMemo(() => new Map<string, FinancialAccount>(accounts.map(a => [a.id, a])), [accounts]);

  const sortedTransactions = useMemo(() => {
    return [...filteredTransactions].sort((a, b) => {
      let comparison: number;
      switch (sortField) {
        case 'date':
          comparison = a.date.localeCompare(b.date);
          break;
        case 'documentNumber':
          comparison = (a.documentNumber || '').localeCompare(b.documentNumber || '', undefined, {
            numeric: true,
            sensitivity: 'base'
          });
          break;
        case 'partner': {
          const textA = `${a.partner || ''} ${a.bookingText || ''}`.toLowerCase();
          const textB = `${b.partner || ''} ${b.bookingText || ''}`.toLowerCase();
          comparison = textA.localeCompare(textB);
          break;
        }
        case 'sphere':
          comparison = (a.sphere || '').localeCompare(b.sphere || '');
          break;
        case 'category': {
          const catA = `${a.category || ''} ${accMap.get(a.accountId)?.name || ''}`.toLowerCase();
          const catB = `${b.category || ''} ${accMap.get(b.accountId)?.name || ''}`.toLowerCase();
          comparison = catA.localeCompare(catB);
          break;
        }
        case 'receipt':
          comparison = (a.receipt ? 1 : 0) - (b.receipt ? 1 : 0);
          break;
        case 'amount':
          comparison = a.amount - b.amount;
          break;
        case 'department':
          comparison = (a.department || '').localeCompare(b.department || '');
          break;
        case 'notes':
          comparison = (a.notes || '').localeCompare(b.notes || '');
          break;
        case 'txType':
          comparison = (a.type || '').localeCompare(b.type || '');
          break;
        case 'skr42':
          comparison = (a.mainCategory || a.subCategory || a.skrAccount || '').localeCompare(
            b.mainCategory || b.subCategory || b.skrAccount || ''
          );
          break;
        case 'vatRate':
          comparison = a.vatRate - b.vatRate;
          break;
        default:
          comparison = 0;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [filteredTransactions, sortField, sortDirection, accMap]);

  // Paginated slice
  const paginatedTransactions = useMemo(() => {
    if (pageSize === 'all') return sortedTransactions;
    const startIndex = (currentPage - 1) * pageSize;
    return sortedTransactions.slice(startIndex, startIndex + pageSize);
  }, [sortedTransactions, currentPage, pageSize]);

  // Selected transactions objects
  const selectedTransactions = useMemo(() => {
    return transactions.filter(t => selectedTxIds.has(t.id));
  }, [transactions, selectedTxIds]);

  // Kopfkästchen und Auswahlleiste beziehen sich auf die aktuelle SEITE;
  // „alle der Tabelle" gibt es als eigenen Knopf (siehe AuswahlLeiste).
  const { seiteKomplett, seiteTeilweise, allesKomplett } = ermittleSeitenStatus(selectedTxIds, paginatedTransactions, sortedTransactions);

  const handleToggleSelectTx = (id: string, e?: React.SyntheticEvent) => {
    if (e) e.stopPropagation();
    setSelectedTxIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    setSelectedTxIds(prev => wechsleSeite(prev, paginatedTransactions));
  };

  const handleSelectAllFiltered = () => {
    setSelectedTxIds(prev => waehleAlleGefilterten(prev, sortedTransactions));
  };

  const handleClearSelection = () => {
    setSelectedTxIds(new Set());
  };

  const handleBulkUpdate = async (updates: TransactionBulkUpdates) => {
    const ids = Array.from(selectedTxIds) as string[];
    if (ids.length === 0) return;
    setIsBulkProcessing(true);
    try {
      const ergebnis = onBulkUpdateTransactions
        ? await onBulkUpdateTransactions(ids, updates)
        : await StorageService.bulkUpdateTransactions(ids, updates);
      setIsBulkEditOpen(false);
      handleClearSelection();
      const hinweis = ergebnis ? sammelHinweis(ergebnis) : null;
      if (hinweis) setSammelMeldung(hinweis);
    } catch (err) {
      console.error('Failed to bulk update transactions:', err);
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedTxIds) as string[];
    if (ids.length === 0) return;
    setIsBulkProcessing(true);
    try {
      if (onBulkDeleteTransactions) {
        await onBulkDeleteTransactions(ids);
      } else {
        await StorageService.deleteMultipleTransactions(ids);
      }
      setIsBulkDeleteConfirmOpen(false);
      handleClearSelection();
    } catch (err) {
      console.error('Failed to bulk delete transactions:', err);
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleExportSelectedCSV = () => {
    const toExport = selectedTransactions.length > 0 ? selectedTransactions : sortedTransactions;
    ExportService.exportTransactionsCSV(toExport, accounts, `buchungen_${toExport.length}_ausgewaehlt.csv`);
  };

  const handleExportSelectedPDF = () => {
    const toExport = selectedTransactions.length > 0 ? selectedTransactions : sortedTransactions;
    ExportService.exportTransactionsPDF(
      toExport,
      accounts,
      settings,
      `Buchungsjournal (${toExport.length} ausgewählt)`
    );
  };

  const handleExportCSV = () => {
    ExportService.exportTransactionsCSV(sortedTransactions, accounts, `buchungen_${settings.clubName.replace(/\s/g, '_')}.csv`);
  };

  const getSphereBadge = (sphere: TaxSphere) => {
    const info = TAX_SPHERES[sphere];
    if (!info) return null;

    let badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60';
    if (sphere === 'vermoegen') badgeClass = 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60';
    if (sphere === 'zweckbetrieb') badgeClass = 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800/60';
    if (sphere === 'wirtschaftlich') badgeClass = 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60';

    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded text-3xs font-semibold border ${badgeClass}`}>
        {info.name.split('.')[1]}
      </span>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">

      {/* Account Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Total Assets Card */}
        <div className="bg-slate-900 text-white p-5 rounded-xl border border-slate-800 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="font-semibold uppercase tracking-wider text-[11px]">Gesamt-Liquidität</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="my-3">
            <div className="text-3xl font-bold font-mono text-emerald-400">
              {totalLiquidAssets.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
            </div>
            <span className="text-[11px] text-slate-400">Über {localAccounts.length} Konten & Barkassen (Drag & Drop sortierbar)</span>
          </div>
          <div className="pt-3 border-t border-slate-800 flex justify-between items-center text-xs">
            <span className="text-slate-400">Finanzstatus</span>
            <button
              type="button"
              onClick={onOpenAccountManage}
              className="text-blue-400 hover:underline font-semibold text-xs"
              title="Konten anlegen und bearbeiten"
            >
              Konten verwalten →
            </button>
          </div>
        </div>

        {/* Individual Account Cards with Drag & Drop */}
        {localAccounts.map((acc, index) => {
          const balance = accountBalances[acc.id] ?? acc.initialBalance;
          const isSelected = selectedAccountId === acc.id;
          const isDragging = draggedAccountIndex === index;
          const isDragOver = dragOverAccountIndex === index;

          return (
            <div
              key={acc.id}
              draggable
              onDragStart={e => handleAccountDragStart(e, index)}
              onDragOver={e => handleAccountDragOver(e, index)}
              onDragEnter={e => {
                e.preventDefault();
                if (draggedAccountIndex !== null && draggedAccountIndex !== index) {
                  setDragOverAccountIndex(index);
                }
              }}
              onDrop={e => handleAccountDrop(e, index)}
              onDragEnd={handleAccountDragEnd}
              onClick={() => {
                if (draggedAccountIndex === null) {
                  setSelectedAccountId(isSelected ? 'all' : acc.id);
                }
              }}
              className={`p-5 rounded-xl border transition-all cursor-pointer shadow-xs flex flex-col justify-between relative group select-none ${
                isDragging
                  ? 'opacity-40 border-dashed border-blue-500 bg-blue-50/50 scale-[0.98] dark:bg-blue-950/50'
                  : isDragOver
                  ? 'ring-2 ring-blue-500 border-blue-500 bg-blue-50/80 scale-[1.02] dark:bg-blue-950/80'
                  : isSelected
                  ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-500/20 dark:bg-blue-950/70'
                  : 'bg-white border-slate-200 hover:border-slate-300 dark:bg-slate-800 dark:border-slate-800 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="cursor-grab active:cursor-grabbing p-1 -ml-1 text-slate-300 group-hover:text-slate-500 hover:text-slate-700 transition-colors shrink-0 dark:hover:text-slate-200"
                    title="Konto per Drag & Drop verschieben"
                  >
                    <GripVertical className="w-4 h-4 pointer-events-none" />
                  </div>
                  <div className="p-1.5 bg-slate-100 rounded-lg text-slate-700 shrink-0 dark:bg-slate-700 dark:text-slate-200">
                    {acc.accountType === 'cash' ? <Coins className="w-4 h-4 text-amber-600 dark:text-amber-400" /> : <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
                  </div>
                  <span className="text-xs font-bold text-slate-900 truncate max-w-[120px] dark:text-white" title={acc.name}>{acc.name}</span>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 bg-slate-100 text-slate-600 rounded uppercase shrink-0 dark:bg-slate-700 dark:text-slate-300">
                  {acc.accountType === 'cash' ? 'Kasse' : 'Bank'}
                </span>
              </div>

              <div className="my-2">
                <div className={`text-2xl font-bold font-mono ${balance >= 0 ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'}`}>
                  {balance.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                </div>
                {acc.iban && (
                  <p className="text-[11px] font-mono text-slate-400 truncate">...{acc.iban.slice(-8)}</p>
                )}
              </div>

              <div className="text-[11px] text-slate-400 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>Start: {acc.initialBalance.toFixed(0)} €</span>
                <span className="font-semibold text-blue-600 dark:text-blue-400">{isSelected ? 'Aktiv gefiltert' : 'Klick: Filtern'}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Floating / Sticky Bulk Actions Bar */}
      {selectedTxIds.size > 0 && (
        <div className="sticky top-4 z-30 bg-slate-900 text-white rounded-2xl p-4 shadow-xl border border-slate-700 flex flex-wrap items-center justify-between gap-4 animate-in slide-in-from-top-3 duration-200">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
              {selectedTxIds.size}
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>{selectedTxIds.size} Buchung{selectedTxIds.size > 1 ? 'en' : ''} ausgewählt</span>
              </div>
              <p className="text-[11px] text-slate-300">
                Wählen Sie eine Sammelaktion für alle markierten Buchungen
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIsBulkEditOpen(true)}
              className="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
              title="Alle markierten Buchungen ändern"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Sammelbearbeitung</span>
            </button>

            <button
              type="button"
              onClick={() => setIsBulkDeleteConfirmOpen(true)}
              className="bg-rose-600/90 hover:bg-rose-600 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
              title="Alle markierten Buchungen löschen"
            >
              <Trash2 className="w-4 h-4" />
              <span>Ausgewählte löschen</span>
            </button>

            <button
              type="button"
              onClick={handleExportSelectedCSV}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer"
              title="Nur ausgewählte Buchungen als CSV exportieren"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportSelectedPDF}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer"
              title="Nur ausgewählte Buchungen als PDF exportieren"
            >
              <FileDown className="w-3.5 h-3.5 text-blue-400" />
              <span>PDF</span>
            </button>

            <div className="h-6 w-px bg-slate-700 mx-1 hidden sm:block" />

            <button
              type="button"
              onClick={handleClearSelection}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
              title="Auswahl aufheben"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Journal Container */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-xs flex flex-col dark:bg-slate-900 dark:border-slate-800">
        {/* Header toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <h4 className="font-bold text-slate-800 uppercase text-xs tracking-widest dark:text-slate-100">
              Buchungsjournal & Belege
            </h4>
            <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full font-semibold dark:bg-slate-700 dark:text-slate-300">
              {filteredTransactions.length}
            </span>
            {selectedTxIds.size > 0 && (
              <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full font-bold dark:bg-blue-900/40 dark:text-blue-200">
                {selectedTxIds.size} markiert
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
              className="text-xs border border-slate-200 hover:bg-slate-50 text-slate-700 px-3 py-1.5 rounded-lg transition-colors font-medium flex items-center gap-1.5 dark:border-slate-800 dark:hover:bg-slate-800 dark:text-slate-200"
              title="Buchungsjournal als CSV exportieren"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>CSV Journal</span>
            </button>

            {onOpenTransactionImport && (
              <button
                type="button"
                onClick={onOpenTransactionImport}
                className="text-xs bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 px-3 py-1.5 rounded-lg transition-colors font-semibold flex items-center gap-1.5 shadow-2xs dark:bg-emerald-950/40 dark:border-emerald-800/60 dark:hover:bg-emerald-900/40 dark:text-emerald-200"
                title="Buchungen direkt aus Excel oder Google Sheets importieren"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Excel / Sheets Import</span>
              </button>
            )}

            {onOpenReceiptScanner && (
              <button
                type="button"
                onClick={onOpenReceiptScanner}
                className="text-xs bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 text-emerald-800 px-3.5 py-1.5 rounded-lg transition-colors font-semibold flex items-center gap-1.5 shadow-2xs dark:bg-emerald-950/40 dark:border-emerald-700/60 dark:hover:bg-emerald-900/40 dark:text-emerald-200"
                title="Physische Belege & Rechnungen mit Kamera scannen & als PDF digitalisieren"
              >
                <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Beleg scannen</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenBankImport}
              className="text-xs bg-slate-800 hover:bg-slate-900 text-white px-3.5 py-1.5 rounded-lg transition-colors font-semibold flex items-center gap-1.5 shadow-xs"
              title="Kontoauszug direkt aus Bank-CSV importieren"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Bank-Umsätze</span>
            </button>

            <button
              type="button"
              onClick={onOpenCreateTx}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 rounded-lg transition-colors font-semibold flex items-center gap-1.5 shadow-xs"
              title="Neue Buchung erfassen"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Neue Buchung</span>
            </button>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3 text-xs dark:bg-slate-800 dark:border-slate-800">
          {/* Search */}
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Buchungstext, Beleg-Nr., Partner, Kategorie suchen..."
              className="w-full pl-9 pr-8 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:bg-slate-800 dark:border-slate-800 dark:text-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              >
                ✕
              </button>
            )}
          </div>
          <FilterZuruecksetzen liste="buchungen" />

          {/* Account Filter */}
          <select
            value={selectedAccountId}
            onChange={e => setSelectedAccountId(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 dark:bg-slate-800 dark:border-slate-800 dark:text-slate-200"
          >
            <option value="all">Alle Konten & Kassen</option>
            {accounts.map(a => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>

          {/* Sphere Filter */}
          <select
            value={selectedSphere}
            onChange={e => setSelectedSphere(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 dark:bg-slate-800 dark:border-slate-800 dark:text-slate-200"
          >
            <option value="all">Alle Steuer-Sphären</option>
            <option value="ideell">1. Ideeller Bereich</option>
            <option value="vermoegen">2. Vermögensverwaltung</option>
            <option value="zweckbetrieb">3. Zweckbetrieb</option>
            <option value="wirtschaftlich">4. Wirtschaftl. Geschäftsbetrieb</option>
          </select>

          {/* Type Filter */}
          <select
            value={selectedType}
            onChange={e => setSelectedType(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 dark:bg-slate-800 dark:border-slate-800 dark:text-slate-200"
          >
            <option value="all">Alle Buchungsarten</option>
            <option value="income">🟢 Nur Einnahmen</option>
            <option value="expense">🔴 Nur Ausgaben</option>
            <option value="transfer">🔄 Nur Umbuchungen</option>
          </select>

          {/* Year Filter */}
          <select
            value={selectedYear}
            onChange={e => setSelectedYear(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 dark:bg-slate-800 dark:border-slate-800 dark:text-slate-200"
          >
            <option value="all">Alle Jahre</option>
            {years.map(yr => (
              <option key={yr} value={yr}>Jahr {yr}</option>
            ))}
          </select>

          {/* Receipt Filter */}
          <select
            value={receiptFilter}
            onChange={e => setReceiptFilter(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-emerald-500 dark:bg-slate-800 dark:border-slate-800 dark:text-slate-200"
          >
            <option value="all">Alle Beleg-Status</option>
            <option value="has_receipt">📎 Nur mit Beleg</option>
            <option value="no_receipt">⚠️ Ohne Beleg</option>
          </select>

        </div>

        {/* Transactions Journal Table */}
        {/* Eigener, nach oben begrenzter Scroll-Bereich (Breite UND Höhe) —
            der seitliche Scrollbalken sitzt dadurch immer direkt unter den
            Zeilen, auch bei langen Seiten (siehe ausführlicher Kommentar in
            MembersView.tsx bzw. in App.tsx, warum der vorherige Versuch
            nicht funktioniert hat). */}
        <AuswahlLeiste
          anzahlAusgewaehlt={selectedTxIds.size}
          anzahlAufSeite={paginatedTransactions.length}
          anzahlGefiltert={sortedTransactions.length}
          seiteKomplett={seiteKomplett}
          allesKomplett={allesKomplett}
          einzahl="Buchung"
          mehrzahl="Buchungen"
          onAlleAuswaehlen={handleSelectAllFiltered}
          onAuswahlAufheben={handleClearSelection}
        />
        {spaltenfilter.aktiv && (
          <div className="px-3 pt-3">
            <SpaltenfilterHinweis filter={spaltenfilter} anzahl={filteredTransactions.length} />
          </div>
        )}
        <div className="overflow-auto max-h-[65vh]">
          <table
            ref={tableRef}
            className="text-left text-sm"
            style={{
              tableLayout: 'fixed',
              minWidth: '100%',
              width:
                CHECKBOX_COL_WIDTH +
                ACTION_COL_WIDTH +
                visibleColumnOrder.reduce((sum, key) => sum + (colWidths[key] || 0), 0)
            }}
          >
            {/* <colgroup> statt Breiten nur an den <th>-Elementen — macht
                die Spaltenbreite unabhängig vom Tabellenkopf, damit sie sich
                beim Ziehen auch in den Zeilen darunter ändert (siehe
                ausführlicher Kommentar in MembersView.tsx, wo dasselbe
                Problem in Firefox auftrat). */}
            <colgroup>
              <col style={{ width: CHECKBOX_COL_WIDTH }} />
              {visibleColumnOrder.map(key => (
                <col key={key} style={{ width: colWidths[key] || 0 }} />
              ))}
              <col style={{ width: ACTION_COL_WIDTH }} />
            </colgroup>
            <thead className="bg-slate-50 text-slate-500 font-semibold uppercase text-[11px] tracking-wider dark:bg-slate-800 dark:text-slate-400">
              <tr>
                <th
                  style={{ width: CHECKBOX_COL_WIDTH, minWidth: CHECKBOX_COL_WIDTH }}
                  className="px-3 py-3 text-center sticky top-0 z-10 bg-slate-50 border-b border-slate-200 dark:bg-slate-800 dark:border-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={seiteKomplett}
                    ref={input => {
                      if (input) input.indeterminate = seiteTeilweise;
                    }}
                    onChange={handleToggleSelectAll}
                    aria-label="Alle Einträge dieser Seite auswählen"
                    className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer dark:text-blue-400 dark:border-slate-700"
                  />
                </th>
                {visibleColumnOrder.map(key => mitFilter(financeHeaderDefs[key], spaltenfilter.knopf(key)))}
                <th
                  style={{ width: ACTION_COL_WIDTH, minWidth: ACTION_COL_WIDTH }}
                  className="px-4 py-3 text-right sticky top-0 z-10 bg-slate-50 border-b border-slate-200 dark:bg-slate-800 dark:border-slate-800"
                >
                  Aktionen
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedTransactions.map((tx) => {
                const acc = accMap.get(tx.accountId);
                const isIncome = tx.amount >= 0;

                return (
                  <tr
                    key={tx.id}
                    onClick={() => handleRowClick(tx)}
                    className={`transition-colors cursor-pointer group ${
                      selectedTxIds.has(tx.id) ? 'bg-blue-50/70 hover:bg-blue-50 dark:bg-blue-950/70 dark:hover:bg-blue-950/40' : 'hover:bg-blue-50/50 dark:hover:bg-blue-950/50'
                    }`}
                    title="Klicken für vollständige Beleg- & Buchungsdetails"
                  >
                    <td
                      className="w-10 px-3 py-3 text-center"
                      onClick={e => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={selectedTxIds.has(tx.id)}
                        onChange={(e) => handleToggleSelectTx(tx.id, e)}
                        aria-label={`Buchung ${tx.documentNumber || tx.id} auswählen`}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer dark:text-blue-400 dark:border-slate-700"
                      />
                    </td>
                    {(() => {
                      const financeCellDefs: Record<string, React.ReactNode> = {
                        date: (
                          <td key="date" data-col-content="date" className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap text-xs overflow-hidden dark:text-slate-400">
                            {new Date(tx.date).toLocaleDateString('de-DE')}
                          </td>
                        ),
                        documentNumber: (
                          <td key="documentNumber" data-col-content="documentNumber" className="px-4 py-3 font-mono font-bold text-slate-800 whitespace-nowrap text-xs overflow-hidden dark:text-slate-100">
                            {tx.documentNumber}
                          </td>
                        ),
                        partner: (
                          <td key="partner" data-col-content="partner" className="px-4 py-3 overflow-hidden">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900 text-xs truncate dark:text-white">
                                {tx.partner}
                              </span>
                              {tx.isSplit && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.2 text-3xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 rounded dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60"
                                  title={`Splittbuchung: ${tx.splits?.length || 0} Teilbuchungen`}
                                >
                                  <Split className="w-2.5 h-2.5 text-indigo-600 dark:text-indigo-400" />
                                  <span>Splitt ({tx.splits?.length || 0})</span>
                                </span>
                              )}
                              {(() => {
                                if (!tx.partner || tx.type === 'transfer') return null;
                                const trimmed = tx.partner.trim().toLowerCase();
                                const existingContact = contacts.find(
                                  c =>
                                    (c.displayName || '').trim().toLowerCase() === trimmed ||
                                    (c.companyName || '').trim().toLowerCase() === trimmed
                                );

                                if (existingContact) {
                                  return (
                                    <span
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.2 text-3xs font-medium bg-orange-50 text-orange-700 border border-orange-200/80 rounded dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/80"
                                      title={`Gespeicherter Kontakt: ${existingContact.displayName}`}
                                    >
                                      <Building2 className="w-2.5 h-2.5" />
                                      <span>Kontakt</span>
                                    </span>
                                  );
                                }

                                if (onOpenCreateContactFromTx) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={e => {
                                        e.stopPropagation();
                                        onOpenCreateContactFromTx(tx.partner, tx.type === 'income');
                                      }}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-3xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded transition-colors cursor-pointer dark:text-amber-300 dark:bg-amber-950/40 dark:hover:bg-amber-900/40 dark:border-amber-800/60"
                                      title={`»${tx.partner}« ist noch nicht als Kontakt erfasst. Klicken zum Anlegen.`}
                                    >
                                      <UserPlus className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                                      <span>+ Kontakt</span>
                                    </button>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                            <div className="text-2xs text-slate-500 truncate dark:text-slate-400">
                              {tx.bookingText}
                            </div>
                          </td>
                        ),
                        sphere: (
                          <td key="sphere" data-col-content="sphere" className="px-4 py-3 whitespace-nowrap overflow-hidden">
                            {getSphereBadge(tx.sphere)}
                          </td>
                        ),
                        category: (
                          // Bewusst KEIN max-w-[…] auf den Textelementen dieser Zelle
                          // (und ebenso in den anderen Tabellen entfernt): Eine solche
                          // feste Höchstbreite schneidet den Text unabhängig von der
                          // tatsächlichen, ziehbaren Spaltenbreite ab — der Text blieb
                          // dann auch bei einer sehr breit gezogenen Spalte bei z.B.
                          // "Sportgeräte & Trainingsmate…" stehen. Ohne max-w richtet
                          // sich truncate nach der wirklichen Breite der Zelle (siehe
                          // <colgroup> oben), wächst also beim Ziehen mit.
                          <td key="category" data-col-content="category" className="px-4 py-3 overflow-hidden">
                            {tx.isSplit && tx.splits && tx.splits.length > 0 ? (
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-950">
                                  <Split className="w-3 h-3 text-indigo-600 shrink-0 dark:text-indigo-400" />
                                  <span>{tx.splits.length} Teilbuchungen</span>
                                </div>
                                <div className="text-3xs text-slate-500 font-mono truncate dark:text-slate-400" title={tx.splits.map(s => `${s.amount.toFixed(2)} €: ${s.subCategory || s.category}`).join(' | ')}>
                                  {tx.splits.map(s => `${s.amount.toFixed(2)} €`).join(' + ')}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {acc?.name || tx.accountId}
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="text-xs font-semibold text-slate-800 truncate dark:text-slate-100">
                                  {tx.category}
                                </div>
                                <div className="text-[11px] text-slate-400 flex items-center gap-1">
                                  <span>{acc?.name || tx.accountId}</span>
                                  {tx.vatRate > 0 && <span className="text-slate-500 font-mono dark:text-slate-400">({tx.vatRate}% USt)</span>}
                                </div>
                              </>
                            )}
                          </td>
                        ),
                        receipt: (
                          <td key="receipt" data-col-content="receipt" className="px-4 py-3 text-center overflow-hidden">
                            {tx.receipt ? (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onOpenReceiptViewer(tx.receipt!, tx.documentNumber, tx.bookingText);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded font-semibold text-2xs transition-colors dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/40"
                                title="Beleg anzeigen (PDF/Bild)"
                              >
                                <Paperclip className="w-3 h-3" />
                                Beleg
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  if (onQuickScanReceipt) {
                                    onQuickScanReceipt(tx);
                                  } else {
                                    onOpenEditTx(tx);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded text-2xs transition-colors border border-dashed border-slate-200 hover:border-emerald-300 dark:hover:text-emerald-300 dark:hover:bg-emerald-950/40 dark:border-slate-800 dark:hover:border-emerald-700/60"
                                title="Beleg mit Kamera scannen & verknüpfen"
                              >
                                <Camera className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-[10px]">Scannen</span>
                              </button>
                            )}
                          </td>
                        ),
                        amount: (
                          <td key="amount" data-col-content="amount" className={`px-4 py-3 text-right font-mono font-bold text-xs whitespace-nowrap overflow-hidden ${isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {isIncome ? '+' : ''}{tx.amount.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                          </td>
                        ),
                        department: (
                          <td key="department" data-col-content="department" className="px-4 py-3 text-slate-600 text-xs truncate overflow-hidden dark:text-slate-300">
                            {(() => {
                              const { value, mixed } = splitAwareValue(tx, s => s.department || '');
                              if (mixed) {
                                const all = (tx.splits || []).map(s => s.department || '(Gesamtverein)');
                                return <span title={all.join(', ')}>Gemischt</span>;
                              }
                              return value || '–';
                            })()}
                          </td>
                        ),
                        notes: (
                          <td
                            key="notes"
                            data-col-content="notes"
                            className="px-4 py-3 text-slate-500 text-xs truncate overflow-hidden dark:text-slate-400"
                            title={tx.notes || undefined}
                          >
                            {tx.notes || '–'}
                          </td>
                        ),
                        txType: (
                          <td key="txType" data-col-content="txType" className="px-4 py-3 overflow-hidden">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-3xs font-semibold border ${
                                tx.type === 'income'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                                  : tx.type === 'expense'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60'
                                  : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-800'
                              }`}
                            >
                              {tx.type === 'income' ? 'Einnahme' : tx.type === 'expense' ? 'Ausgabe' : 'Umbuchung'}
                            </span>
                          </td>
                        ),
                        skr42: (
                          <td key="skr42" data-col-content="skr42" className="px-4 py-3 overflow-hidden">
                            {tx.isSplit && tx.splits && tx.splits.length > 0 ? (
                              <span className="text-2xs text-slate-400 italic">
                                {tx.splits.length} Teilbuchungen (siehe Kategorie)
                              </span>
                            ) : tx.mainCategory || tx.subCategory || tx.skrAccount ? (
                              <>
                                <div className="text-xs text-slate-700 truncate dark:text-slate-200">
                                  {tx.mainCategory || '–'}
                                </div>
                                {(tx.subCategory || tx.skrAccount) && (
                                  <div className="text-2xs text-slate-400 truncate">
                                    {tx.subCategory || tx.skrAccount}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400">–</span>
                            )}
                          </td>
                        ),
                        vatRate: (
                          <td key="vatRate" data-col-content="vatRate" className="px-4 py-3 text-right font-mono text-xs text-slate-600 overflow-hidden dark:text-slate-300">
                            {(() => {
                              const { value, mixed } = splitAwareValue(tx, s => s.vatRate);
                              if (mixed) {
                                const all = Array.from(new Set((tx.splits || []).map(s => `${s.vatRate}%`)));
                                return <span title={all.join(', ')}>gemischt</span>;
                              }
                              return `${value}%`;
                            })()}
                          </td>
                        )
                      };
                      return visibleColumnOrder.map(key => financeCellDefs[key]);
                    })()}
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onOpenEditTx(tx);
                          }}
                          className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors dark:hover:text-blue-400 dark:hover:bg-blue-950/40"
                          title="Buchung bearbeiten"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async e => {
                            e.stopPropagation();
                            const belegHinweis = tx.receipt
                              ? '\n\nDer angehängte Beleg wird dabei auch aus der Dokumentenverwaltung gelöscht.'
                              : '';
                            if (await bestaetige(`Buchung ${tx.documentNumber} (${tx.bookingText}) wirklich löschen?${belegHinweis}`)) {
                              onDeleteTx(tx.id);
                            }
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors dark:hover:text-rose-400 dark:hover:bg-rose-950/40"
                          title="Löschen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {sortedTransactions.length === 0 && (
                <tr>
                  <td colSpan={visibleColumnOrder.length + 2} className="p-8 text-center text-slate-400 text-xs">
                    Keine Buchungen für die aktuellen Filterkriterien vorhanden.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {columnMenuPos && (
          <ColumnVisibilityMenu
            position={columnMenuPos}
            columns={columnOrder.map(key => ({ key, label: FINANCE_COLUMN_LABELS[key] || key }))}
            hidden={hiddenColumns}
            onToggle={toggleColumn}
            onClose={() => setColumnMenuPos(null)}
          />
        )}

        {/* Table Bottom Footer & Pagination */}
        <div className="overflow-hidden rounded-b-xl">
          <TablePagination
            totalItems={sortedTransactions.length}
            currentPage={currentPage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemName="Buchungen"
          />
        </div>
      </section>

      {/* Transaction Details Modal */}
      {selectedDetailTx && (
        <TransactionDetailsModal
          isOpen={!!selectedDetailTx}
          transaction={selectedDetailTx}
          accounts={accounts}
          settings={settings}
          contacts={contacts}
          onClose={() => setSelectedDetailTx(null)}
          onEdit={tx => {
            setSelectedDetailTx(null);
            onOpenEditTx(tx);
          }}
          onDelete={id => {
            setSelectedDetailTx(null);
            onDeleteTx(id);
          }}
          onOpenReceiptViewer={onOpenReceiptViewer}
          onQuickScanReceipt={
            onQuickScanReceipt
              ? tx => {
                  setSelectedDetailTx(null);
                  onQuickScanReceipt(tx);
                }
              : undefined
          }
          onOpenCreateContactFromTx={onOpenCreateContactFromTx}
        />
      )}

      {/* Transaction Bulk Edit Modal */}
      {isBulkEditOpen && (
        <TransactionBulkEditModal
          selectedTransactions={selectedTransactions}
          accounts={accounts}
          onSave={handleBulkUpdate}
          onClose={() => setIsBulkEditOpen(false)}
          departments={settings.departments}
        />
      )}

      {/* Hinweis nach der Sammelbearbeitung: übersprungene Buchungen */}
      {sammelMeldung && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 dark:bg-slate-900 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 mb-2 dark:text-white">Nicht alles wurde geändert</h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-6 dark:text-slate-300">{sammelMeldung}</p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSammelMeldung(null)}
                className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl dark:bg-slate-700 dark:hover:bg-slate-600"
              >
                Verstanden
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Bulk Delete Confirmation Modal */}
      {isBulkDeleteConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 dark:bg-rose-900/40 dark:text-rose-400">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {selectedTxIds.size} Buchung{selectedTxIds.size > 1 ? 'en' : ''} wirklich löschen?
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 dark:text-slate-400">
                  Diese Aktion kann nicht rückgängig gemacht werden. Die Löschungen werden im Revisionsprotokoll archiviert.
                </p>
                {(() => {
                  const mitBeleg = selectedTransactions.filter(t => t.receipt).length;
                  return mitBeleg > 0 ? (
                    <p className="text-xs font-semibold text-rose-700 mt-1 dark:text-rose-300">
                      {mitBeleg === 1
                        ? 'Eine dieser Buchungen hat einen Beleg. Er wird auch aus der Dokumentenverwaltung gelöscht.'
                        : `${mitBeleg} dieser Buchungen haben einen Beleg. Diese Belege werden auch aus der Dokumentenverwaltung gelöscht.`}
                    </p>
                  ) : null;
                })()}
              </div>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 max-h-48 overflow-y-auto text-xs divide-y divide-rose-100 dark:bg-rose-950/40 dark:border-rose-800/60 dark:divide-rose-900/50">
              {selectedTransactions.map(tx => (
                <div key={tx.id} className="py-1.5 flex items-center justify-between text-rose-950 font-medium">
                  <div className="truncate max-w-[280px]">
                    <span className="font-mono text-rose-700 font-bold mr-2 dark:text-rose-300">{tx.documentNumber}</span>
                    <span>{tx.partner || tx.bookingText}</span>
                  </div>
                  <span className={`font-mono font-bold text-[11px] ${tx.amount >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {tx.amount.toFixed(2)} €
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsBulkDeleteConfirmOpen(false)}
                disabled={isBulkProcessing}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200"
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                disabled={isBulkProcessing}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isBulkProcessing ? 'Wird gelöscht...' : `${selectedTxIds.size} Buchung${selectedTxIds.size > 1 ? 'en' : ''} endgültig löschen`}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
