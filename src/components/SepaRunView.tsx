import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useGemerkt } from '../utils/gemerkteFilter';
import { FilterZuruecksetzen } from './FilterZuruecksetzen';
import { useSpaltenfilter, SpaltenfilterHinweis } from './SpaltenFilter';
import { textFeld, zahlFeld, type SpaltenFeld } from '../utils/spaltenfilter';
import {
  Member,
  ClubSettings,
  FinancialAccount,
  SepaPeriodFilter,
  SepaCollectionItem,
  SepaRunConfig,
  SepaFormat,
  SepaRunHistory
} from '../types';
import { SepaService, SEPA_FORMATS, DEFAULT_SEPA_FORMAT } from '../services/sepaService';
import { StorageService } from '../services/storage';
import {
  CreditCard,
  Download,
  FileDown,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock,
  Search,
  History,
  ShieldCheck,
  FileCode,
  Users,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  BookOpen,
  Eye,
  X
} from 'lucide-react';
import { LoadingState } from './LoadingState';
import { BestaetigungsDialog } from './BestaetigungsDialog';
import { erstlastschriftMitglieder, verbuchbarePosten } from '../services/beitragsBuchung';
import { melde, bestaetige } from '../utils/dialoge';

import VeraenderbaresFenster from './VeraenderbaresFenster';
import { plusTage } from '../utils/dashboardRegeln';
import { lokalesHeute } from '../utils/mitgliedRegeln';
interface SepaRunViewProps {
  members: Member[];
  settings: ClubSettings;
  accounts: FinancialAccount[];
  onOpenSettings: () => void;
  onRefreshData?: () => void;
}

export const SepaRunView: React.FC<SepaRunViewProps> = ({
  members,
  settings,
  accounts,
  onOpenSettings,
  onRefreshData,
}) => {
  const [activeTab, setActiveTab] = useState<'create' | 'history'>('create');

  // Config State
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-12

  const [periodFilter, setPeriodFilter] = useState<SepaPeriodFilter>('monthly_1');
  const [targetYear, setTargetYear] = useState<number>(currentYear);
  const [targetMonth, setTargetMonth] = useState<number>(currentMonth);
  const [targetQuarter, setTargetQuarter] = useState<1 | 2 | 3 | 4>(
    Math.ceil(currentMonth / 3) as 1 | 2 | 3 | 4
  );
  
  // Vorgeschlagenes Ausführungsdatum: heute (Ortszeit) plus 5 Kalendertage
  const defaultExecDate = useMemo(() => plusTage(lokalesHeute(), 5), []);

  const [executionDate, setExecutionDate] = useState<string>(defaultExecDate);
  // Rückfragen beim Verbuchen (statt window.confirm) und danach zur Mandatsfolge (D-22)
  const [verbuchenFrage, setVerbuchenFrage] = useState<SepaRunHistory | null>(null);
  const [folgeFrage, setFolgeFrage] = useState<string[] | null>(null);
  // Dateiformat der Lastschriftdatei. Standard ist das neue Format, das die
  // Banken seit November 2026 verlangen; das alte bleibt wählbar, falls eine
  // Bank es noch erwartet.
  const [sepaFormat, setSepaFormat] = useState<SepaFormat>(DEFAULT_SEPA_FORMAT);
  const [customTitle, setCustomTitle] = useState<string>('');
  const [remittanceTemplate, setRemittanceTemplate] = useState<string>(
    'Mitgliedsbeitrag {month}/{year} - {memberNumber}'
  );

  // Collection Items State
  const [items, setItems] = useState<SepaCollectionItem[]>([]);
  const [searchQuery, setSearchQuery] = useGemerkt('sepa', 'searchQuery', '');
  const [validityFilter, setValidityFilter] = useGemerkt<'all' | 'valid' | 'invalid'>('sepa', 'validityFilter', 'all');
  const [selectedDepartment, setSelectedDepartment] = useGemerkt<string>('sepa', 'selectedDepartment', 'all');

  // History State
  const [historyRuns, setHistoryRuns] = useState<SepaRunHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // XML Preview Modal State
  const [xmlModalOpen, setXmlModalOpen] = useState(false);
  const [generatedXmlContent, setGeneratedXmlContent] = useState<string>('');
  const [copiedXml, setCopiedXml] = useState(false);

  // Booking Modal State
  const [isBookingRunning, setIsBookingRunning] = useState(false);
  const [selectedTargetAccountId, setSelectedTargetAccountId] = useState<string>(
    accounts[0]?.id || ''
  );
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Calculate default run title
  const computedTitle = useMemo(() => {
    if (customTitle.trim()) return customTitle;
    const monthNames = [
      'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
      'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
    ];
    switch (periodFilter) {
      case 'monthly_1':
        return `Monatsbeitrag ${monthNames[targetMonth - 1]} ${targetYear} (1. d. M.)`;
      case 'monthly_15':
        return `Monatsbeitrag ${monthNames[targetMonth - 1]} ${targetYear} (15. d. M.)`;
      case 'monthly_all':
        return `Monatsbeitrag ${monthNames[targetMonth - 1]} ${targetYear} (Alle)`;
      case 'quarterly':
        return `Quartalsbeitrag Q${targetQuarter} ${targetYear}`;
      case 'half_yearly':
        return `Halbjahresbeitrag H${targetMonth <= 6 ? 1 : 2} ${targetYear}`;
      case 'yearly':
        return `Jahresbeitrag ${targetYear}`;
      case 'all':
      default:
        return `SEPA-Sammellastschrift ${monthNames[targetMonth - 1]} ${targetYear}`;
    }
  }, [customTitle, periodFilter, targetMonth, targetYear, targetQuarter]);

  // Re-generate collection items whenever criteria changes
  const refreshCollectionItems = useCallback(() => {
    const config: Partial<SepaRunConfig> = {
      periodFilter,
      targetYear,
      targetMonth: periodFilter.startsWith('monthly') ? targetMonth : undefined,
      targetQuarter: periodFilter === 'quarterly' ? targetQuarter : undefined,
      executionDate,
      remittanceTemplate
    };

    const built = SepaService.buildCollectionItems(members, config);
    setItems(built);
  }, [members, periodFilter, targetYear, targetMonth, targetQuarter, executionDate, remittanceTemplate]);

  useEffect(() => {
    refreshCollectionItems();
  }, [refreshCollectionItems]);

  // Load SEPA Runs history
  const loadHistory = async () => {
    try {
      setLoadingHistory(true);
      const runs = await StorageService.getSepaRuns();
      setHistoryRuns(runs);
    } catch (err) {
      console.error('Failed to load SEPA runs history:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  // Filtered Items in UI Table
  const vorgefilterteLastschriften = useMemo(() => {
    return items.filter(item => {
      // Search
      const matchSearch =
        item.memberName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.memberNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.iban.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.accountHolder.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.mandateReference.toLowerCase().includes(searchQuery.toLowerCase());

      // Department
      const matchDept = selectedDepartment === 'all' || item.department === selectedDepartment;

      // Validity
      const matchValidity =
        validityFilter === 'all' ||
        (validityFilter === 'valid' && item.isValid) ||
        (validityFilter === 'invalid' && !item.isValid);

      return matchSearch && matchDept && matchValidity;
    });
  }, [items, searchQuery, selectedDepartment, validityFilter]);

  // Spaltenfilter wie in Excel (Wunsch Johannes, 7.12.2026): je Spalte, was sie zeigt; gilt nach Suche und Filtern oben.
  const spaltenFelder = useMemo<SpaltenFeld<SepaCollectionItem>[]>(
    () => [
      textFeld<SepaCollectionItem>('mitglied', 'Mitglied', i => i.memberName),
      textFeld<SepaCollectionItem>('mitglied', 'Kontoinhaber', i => i.accountHolder, 'kontoinhaber'),
      textFeld<SepaCollectionItem>('sparte', 'Sparte', i => i.department),
      textFeld<SepaCollectionItem>('zahlweise', 'Zahlungsweise', i =>
        i.feePeriod === 'monthly' ? 'Monatlich' : i.feePeriod === 'quarterly' ? 'Quartal' : i.feePeriod === 'half_yearly' ? 'Halbjährlich' : 'Jährlich'
      ),
      textFeld<SepaCollectionItem>('iban', 'IBAN', i => i.iban),
      textFeld<SepaCollectionItem>('iban', 'Mandatsreferenz', i => i.mandateReference, 'mandat'),
      zahlFeld<SepaCollectionItem>('betrag', 'Betrag (€)', i => i.amount),
      textFeld<SepaCollectionItem>('status', 'Status', i => (i.isValid ? 'gültig' : 'ungültig'))
    ],
    []
  );
  const spaltenfilter = useSpaltenfilter('sepa', vorgefilterteLastschriften, spaltenFelder);
  const filteredItems = spaltenfilter.zeilen;

  // Aggregated Stats
  const stats = useMemo(() => {
    const totalCount = items.length;
    const selectedItems = items.filter(i => i.selected);
    const validSelected = selectedItems.filter(i => i.isValid);
    const invalidCount = items.filter(i => !i.isValid).length;

    const totalSelectedAmount = selectedItems.reduce((sum, i) => sum + i.amount, 0);
    // In ganzen Cent summieren (keine Gleitkomma-Reste in der Anzeige)
    const validSelectedAmount = validSelected.reduce((sum, i) => sum + Math.round(i.amount * 100), 0) / 100;

    return {
      totalCount,
      selectedCount: selectedItems.length,
      validSelectedCount: validSelected.length,
      invalidCount,
      totalSelectedAmount,
      validSelectedAmount
    };
  }, [items]);

  // Toggle selection
  const handleToggleSelectAll = (checked: boolean) => {
    setItems(prev => prev.map(item => ({ ...item, selected: checked })));
  };

  const handleToggleItem = (memberId: string) => {
    setItems(prev =>
      prev.map(item =>
        item.memberId === memberId ? { ...item, selected: !item.selected } : item
      )
    );
  };

  const handleUpdateItemAmount = (memberId: string, newAmount: number) => {
    setItems(prev =>
      prev.map(item =>
        item.memberId === memberId ? { ...item, amount: Math.max(0, newAmount) } : item
      )
    );
  };

  // Creditor check
  const isCreditorConfigured = Boolean(
    settings.creditorId &&
    settings.creditorIban &&
    settings.creditorIban.trim().length >= 15
  );

  // Helper to construct complete SepaRunConfig
  const getRunConfig = (): SepaRunConfig => ({
    runId: `sepa-run-${Date.now()}`,
    runTitle: computedTitle,
    periodFilter,
    targetYear,
    targetMonth,
    targetQuarter,
    executionDate,
    creditorId: settings.creditorId,
    creditorName: settings.clubName,
    creditorIban: settings.creditorIban || '',
    creditorBic: settings.creditorBic,
    remittanceTemplate,
    autoBook: false,
    format: sepaFormat
  });

  // Generate XML and trigger download
  const handleGenerateAndDownloadXml = async () => {
    const validItems = items.filter(i => i.selected && i.isValid);
    if (validItems.length === 0) {
      void melde('Keine gültigen Lastschriftposten ausgewählt.');
      return;
    }

    try {
      const runConfig = getRunConfig();
      const xml = SepaService.generateSepaXml(runConfig, validItems);
      const filename = `SEPA_${computedTitle.replace(/[^a-zA-Z0-9_-]/g, '_')}_${executionDate}.xml`;

      // Trigger file download in browser
      SepaService.downloadSepaXmlFile(xml, filename);

      // Save to History Store
      const runRecord: SepaRunHistory = {
        id: `sepa-${Date.now()}`,
        title: computedTitle,
        periodFilter,
        targetYear,
        targetMonth: periodFilter.startsWith('monthly') ? targetMonth : undefined,
        executionDate,
        createdAt: new Date().toISOString(),
        totalAmount: stats.validSelectedAmount,
        totalTransactions: validItems.length,
        items: items,
        xmlContent: xml,
        isBooked: false
      };

      await StorageService.saveSepaRun(runRecord);
      await loadHistory();

      setSuccessToast(`SEPA-XML "${filename}" erfolgreich generiert & heruntergeladen.`);
      setTimeout(() => setSuccessToast(null), 4500);
    } catch (err: any) {
      void melde(`Fehler bei der SEPA-XML-Erstellung: ${err.message}`);
    }
  };

  // Preview XML Modal
  const handleOpenXmlPreview = () => {
    const validItems = items.filter(i => i.selected && i.isValid);
    if (validItems.length === 0) {
      void melde('Bitte wählen Sie mindestens einen gültigen Posten aus.');
      return;
    }

    try {
      const runConfig = getRunConfig();
      const xml = SepaService.generateSepaXml(runConfig, validItems);
      setGeneratedXmlContent(xml);
      setXmlModalOpen(true);
    } catch (err: any) {
      void melde(`Fehler bei der XML-Generierung: ${err.message}`);
    }
  };

  // Generate & Download Audit PDF Report
  const handleDownloadPdfReport = () => {
    const validItems = items.filter(i => i.selected && i.isValid);
    if (validItems.length === 0) {
      void melde('Keine gültigen Lastschriften ausgewählt.');
      return;
    }

    try {
      const runConfig = getRunConfig();
      SepaService.exportSepaPdfReport(runConfig, validItems, settings);
    } catch (err: any) {
      void melde(`Fehler beim PDF-Export: ${err.message}`);
    }
  };

  // Book SEPA run to Accounting
  const handleBookToLedger = (run: SepaRunHistory) => {
    if (!selectedTargetAccountId) {
      void melde('Bitte wählen Sie ein Vereinskonto für die Gutschrift aus.');
      return;
    }
    setVerbuchenFrage(run);
  };

  const verbucheLauf = async (run: SepaRunHistory) => {
    setVerbuchenFrage(null);
    try {
      setIsBookingRunning(true);
      const createdTxs = await StorageService.bookSepaRunTransactions(
        run,
        selectedTargetAccountId
      );
      await loadHistory();
      if (onRefreshData) onRefreshData();

      setSuccessToast(
        `${createdTxs.length} Buchungen für den Beitragslauf "${run.title}" auf Konto 40000 verbucht.`
      );
      setTimeout(() => setSuccessToast(null), 5000);
      // Wer mit Erstlastschrift eingezogen wurde, bekommt künftig eine
      // Folgelastschrift; umgestellt wird nur auf Ja (D-22, wie Android)
      const erst = erstlastschriftMitglieder(run);
      if (erst.length > 0) setFolgeFrage(erst);
    } catch (err: any) {
      void melde(`Fehler beim automatischen Verbuchen: ${err.message}`);
    } finally {
      setIsBookingRunning(false);
    }
  };

  const handleDeleteHistoryRun = async (id: string) => {
    if (await bestaetige('Diesen archivierten Beitragslauf aus der Historie entfernen?')) {
      await StorageService.deleteSepaRun(id);
      await loadHistory();
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150 relative pb-16">

      {/* Toast Notification */}
      {successToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-900 text-white px-5 py-3.5 rounded-2xl shadow-2xl border border-emerald-700 flex items-center gap-3 animate-in slide-in-from-bottom-5">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold">{successToast}</span>
        </div>
      )}

      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 dark:bg-slate-900 dark:border-slate-800">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight dark:text-white">
                SEPA-Lastschrift & Beitragslauf
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200">
                {sepaFormat}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 dark:text-slate-400">
              Erstellen Sie standardkonforme SEPA-XML-Dateien für das Online-Banking Ihrer Bank (Sparkasse, Volksbank, etc.)
            </p>
          </div>
        </div>

        {/* View Tab Buttons */}
        <div className="flex items-center bg-slate-100 p-1 rounded-xl dark:bg-slate-700">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
              activeTab === 'create'
                ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>Neuer Beitragslauf</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
              activeTab === 'history'
                ? 'bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Historie & Protokolle ({historyRuns.length})</span>
          </button>
        </div>
      </div>

      {/* Warning banner if creditor settings are incomplete */}
      {!isCreditorConfigured && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start justify-between gap-4 dark:bg-amber-950/40 dark:border-amber-800/60">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 dark:text-amber-400" />
            <div>
              <h4 className="text-xs font-bold text-amber-900 dark:text-amber-100">
                Gläubigerdaten noch nicht vollständig hinterlegt
              </h4>
              <p className="text-xs text-amber-800 mt-0.5 dark:text-amber-200">
                Für die Generierung von bankfähigen SEPA-XML-Dateien benötigen Sie eine gültige <strong>Gläubiger-ID (CI)</strong> und die <strong>Vereins-IBAN</strong>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-colors shrink-0 flex items-center gap-1.5 shadow-2xs"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Jetzt eintragen</span>
          </button>
        </div>
      )}

      {/* TAB 1: CREATE RUN */}
      {activeTab === 'create' && (
        <div className="space-y-6">
          {/* Step 1: Interval & Configuration Matrix */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-5 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider dark:text-white">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px]">1</span>
                <span>Zahlungsrhythmus & Fälligkeit wählen</span>
              </div>
              <span className="text-xs text-slate-400 font-medium">
                Monatliche Mitglieder wählen zw. 1. und 15.
              </span>
            </div>

            {/* Interval Selection Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* 1. Monthly (1st) */}
              <button
                type="button"
                onClick={() => setPeriodFilter('monthly_1')}
                className={`p-4 rounded-xl border text-left transition-all relative ${
                  periodFilter === 'monthly_1'
                    ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20 shadow-xs dark:bg-blue-950/80'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-xs text-slate-900 dark:text-white">Monatlich (1. d. M.)</span>
                  <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Einzug zum Monatsanfang (1. Kalendertag)
                </p>
                {periodFilter === 'monthly_1' && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-blue-600" />
                )}
              </button>

              {/* 2. Monthly (15th) */}
              <button
                type="button"
                onClick={() => setPeriodFilter('monthly_15')}
                className={`p-4 rounded-xl border text-left transition-all relative ${
                  periodFilter === 'monthly_15'
                    ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20 shadow-xs dark:bg-blue-950/80'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-xs text-slate-900 dark:text-white">Monatlich (15. d. M.)</span>
                  <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Einzug zur Monatsmitte (15. Kalendertag)
                </p>
                {periodFilter === 'monthly_15' && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-blue-600" />
                )}
              </button>

              {/* 3. Quarterly */}
              <button
                type="button"
                onClick={() => setPeriodFilter('quarterly')}
                className={`p-4 rounded-xl border text-left transition-all relative ${
                  periodFilter === 'quarterly'
                    ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20 shadow-xs dark:bg-blue-950/80'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-xs text-slate-900 dark:text-white">Vierteljährlich (Quartal)</span>
                  <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Einzug für Q1, Q2, Q3 oder Q4
                </p>
                {periodFilter === 'quarterly' && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-blue-600" />
                )}
              </button>

              {/* 4. Yearly & others */}
              <button
                type="button"
                onClick={() => setPeriodFilter('yearly')}
                className={`p-4 rounded-xl border text-left transition-all relative ${
                  periodFilter === 'yearly'
                    ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20 shadow-xs dark:bg-blue-950/80'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-xs text-slate-900 dark:text-white">Jährlich (Hauptlauf)</span>
                  <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Jahresbeitrag für alle Vollzahler
                </p>
                {periodFilter === 'yearly' && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-blue-600" />
                )}
              </button>
            </div>

            {/* Additional Secondary Interval Options (Halbjährlich, Alle monatlichen, Alle) */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-slate-400 font-medium mr-1">Weitere Filter:</span>
              <button
                type="button"
                onClick={() => setPeriodFilter('half_yearly')}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                  periodFilter === 'half_yearly'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-800 dark:hover:bg-slate-800'
                }`}
              >
                Halbjährlich
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter('monthly_all')}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                  periodFilter === 'monthly_all'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-800 dark:hover:bg-slate-800'
                }`}
              >
                Alle monatlichen Zahler (1. & 15. kombiniert)
              </button>

              <button
                type="button"
                onClick={() => setPeriodFilter('all')}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                  periodFilter === 'all'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-800 dark:hover:bg-slate-800'
                }`}
              >
                Alle SEPA-Mitglieder
              </button>
            </div>

            {/* Detailed Parameters Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              {/* Year */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 dark:text-slate-200">
                  Beitragsjahr *
                </label>
                <select
                  value={targetYear}
                  onChange={e => setTargetYear(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                >
                  {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>

              {/* Month or Quarter depending on filter */}
              {periodFilter.startsWith('monthly') ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 dark:text-slate-200">
                    Beitragsmonat *
                  </label>
                  <select
                    value={targetMonth}
                    onChange={e => setTargetMonth(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                  >
                    {[
                      'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
                      'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'
                    ].map((m, idx) => (
                      <option key={idx + 1} value={idx + 1}>{idx + 1}. {m}</option>
                    ))}
                  </select>
                </div>
              ) : periodFilter === 'quarterly' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 dark:text-slate-200">
                    Quartal *
                  </label>
                  <select
                    value={targetQuarter}
                    onChange={e => setTargetQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                  >
                    <option value={1}>1. Quartal (Jan - Mär)</option>
                    <option value={2}>2. Quartal (Apr - Jun)</option>
                    <option value={3}>3. Quartal (Jul - Sep)</option>
                    <option value={4}>4. Quartal (Okt - Dez)</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 dark:text-slate-200">
                    Zeitraum
                  </label>
                  <input
                    type="text"
                    disabled
                    value={periodFilter === 'yearly' ? `Gesamtjahr ${targetYear}` : `Halbjahr ${targetMonth <= 6 ? '1' : '2'} / ${targetYear}`}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-xs text-slate-500 font-medium dark:bg-slate-700 dark:border-slate-800 dark:text-slate-400"
                  />
                </div>
              )}

              {/* Target Execution Date */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 dark:text-slate-200">
                  SEPA-Fälligkeitsdatum *
                </label>
                <input
                  type="date"
                  value={executionDate}
                  onChange={e => setExecutionDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                />
                {/* Banken buchen an Wochenenden nicht; der Einzug verschiebt sich dann */}
                {/^\d{4}-\d{2}-\d{2}$/.test(executionDate) && [0, 6].includes(new Date(`${executionDate}T12:00:00`).getDay()) && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    Das Datum fällt auf ein Wochenende. Banken führen Lastschriften nur an Bankarbeitstagen aus.
                  </p>
                )}
              </div>

              {/* Dateiformat */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 dark:text-slate-200">
                  Dateiformat
                </label>
                <select
                  value={sepaFormat}
                  onChange={e => setSepaFormat(e.target.value as SepaFormat)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                >
                  {(Object.keys(SEPA_FORMATS) as SepaFormat[]).map(f => (
                    <option key={f} value={f}>
                      {SEPA_FORMATS[f].label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1 dark:text-slate-400">
                  Banken verlangen seit November 2026 das neue Format. Das alte nur wählen, wenn Ihre Bank die neue Datei ablehnt.
                </p>
              </div>

              {/* Remittance Info Template */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 dark:text-slate-200">
                  Verwendungszweck-Vorlage
                </label>
                <input
                  type="text"
                  value={remittanceTemplate}
                  onChange={e => setRemittanceTemplate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700"
                  placeholder="z.B. Beitrag {month}/{year}"
                />
              </div>

              {/*
                Eigener Name für diesen Lauf. Bleibt das Feld leer, bildet
                die Anwendung den Namen aus Zeitraum und Jahr — das ist der
                Normalfall. Gebraucht wird das Feld für alles, was daneben
                liegt: eine Sonderumlage, ein Nachzahlungslauf, eine
                Korrektur. In der Historie stehen sonst drei Einträge
                "Monatsbeitrag Januar 2026" untereinander und niemand weiss
                mehr, welcher davon was war.
              */}
              <div className="sm:col-span-2">
                <label htmlFor="sepa-eigener-titel" className="block text-xs font-bold text-slate-700 mb-1 dark:text-slate-200">
                  Eigener Name für diesen Lauf (optional)
                </label>
                <input
                  id="sepa-eigener-titel"
                  type="text"
                  value={customTitle}
                  onChange={e => setCustomTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700"
                  placeholder={computedTitle}
                />
                <p className="text-2xs text-slate-500 mt-1 dark:text-slate-400">
                  Leer lassen für den automatischen Namen. Er erscheint in der
                  Historie und im Dateinamen der XML-Datei.
                </p>
              </div>
            </div>
          </div>

          {/* Step 2: Live Summary & Action Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs dark:bg-slate-900 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 dark:text-slate-400">
                Einzugssumme (Gültig)
              </p>
              <h3 className="text-3xl font-bold font-mono text-emerald-700 dark:text-emerald-300">
                €{stats.validSelectedAmount.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h3>
              <p className="text-slate-500 text-[11px] mt-2 font-medium dark:text-slate-400">
                Aus {stats.validSelectedCount} ausgewählten Lastschriften
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs dark:bg-slate-900 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 dark:text-slate-400">
                Fällige Mitglieder
              </p>
              <h3 className="text-3xl font-bold font-mono text-slate-900 dark:text-white">
                {items.length}
              </h3>
              <p className="text-blue-600 text-[11px] mt-2 font-medium dark:text-blue-400">
                {stats.selectedCount} von {items.length} markiert
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs dark:bg-slate-900 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 dark:text-slate-400">
                Mandats- & IBAN-Status
              </p>
              <div className="flex items-center gap-2 mt-2">
                {stats.invalidCount === 0 ? (
                  <div className="flex items-center gap-1.5 text-emerald-600 font-bold text-sm dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Alle {items.length} Posten fehlerfrei</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-amber-600 font-bold text-sm dark:text-amber-400">
                    <AlertCircle className="w-4 h-4" />
                    <span>{stats.invalidCount} fehlerhaft / unvollständig</span>
                  </div>
                )}
              </div>
              <p className="text-slate-400 text-[11px] mt-1">
                {stats.invalidCount > 0 ? 'Bitte IBANs korrigieren' : 'EPC / ISO 20022 validiert'}
              </p>
            </div>

            {/* Quick Actions Panel */}
            <div className="bg-gradient-to-br from-blue-700 to-indigo-800 p-5 rounded-2xl text-white shadow-md flex flex-col justify-between">
              <div>
                <p className="text-xs text-blue-200 uppercase tracking-wider font-semibold">
                  Beitragslauf ausführen
                </p>
                <div className="text-sm font-bold mt-1 truncate">
                  {computedTitle}
                </div>
              </div>

              <div className="flex items-center gap-2 mt-4">
                <button
                  type="button"
                  onClick={handleGenerateAndDownloadXml}
                  disabled={stats.validSelectedCount === 0 || !isCreditorConfigured}
                  className="flex-1 bg-white hover:bg-blue-50 text-blue-900 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed dark:text-blue-900"
                  title="SEPA-Lastschriftdatei erzeugen und herunterladen"
                >
                  <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>XML herunterladen</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPdfReport}
                  disabled={stats.validSelectedCount === 0}
                  className="bg-blue-800/80 hover:bg-blue-800 text-white p-2.5 rounded-xl text-xs font-bold transition-all border border-blue-600/50"
                  title="Prüfprotokoll (PDF) herunterladen"
                >
                  <FileDown className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleOpenXmlPreview}
                  disabled={stats.validSelectedCount === 0 || !isCreditorConfigured}
                  className="bg-blue-800/80 hover:bg-blue-800 text-white p-2.5 rounded-xl text-xs font-bold transition-all border border-blue-600/50"
                  title="XML-Vorschau anzeigen"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Step 3: Member List Table with Search & Filtering */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden dark:bg-slate-900 dark:border-slate-800">
            {/* Table Control Header */}
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col md:flex-row items-center justify-between gap-3 dark:border-slate-800 dark:bg-slate-800/70">
              <div className="flex items-center gap-3 w-full md:w-auto">
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Mitglied, Nr., IBAN suchen..."
                    className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700"
                  />
                </div>
                <FilterZuruecksetzen liste="sepa" />

                <select
                  value={selectedDepartment}
                  onChange={e => setSelectedDepartment(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
                >
                  <option value="all">Alle Sparten</option>
                  {settings.departments.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>

                <select
                  value={validityFilter}
                  onChange={e => setValidityFilter(e.target.value as any)}
                  className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
                >
                  <option value="all">Alle Posten ({items.length})</option>
                  <option value="valid">Nur Gültige</option>
                  <option value="invalid">Nur Fehlerhafte</option>
                </select>
              </div>

              <div className="flex items-center gap-2 self-end md:self-auto text-xs font-semibold text-slate-600 dark:text-slate-300">
                <button
                  type="button"
                  onClick={() => handleToggleSelectAll(true)}
                  className="hover:text-blue-600 px-2 py-1 hover:bg-slate-200/60 rounded dark:hover:text-blue-400 dark:hover:bg-slate-600/60"
                >
                  Alle markieren
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => handleToggleSelectAll(false)}
                  className="hover:text-blue-600 px-2 py-1 hover:bg-slate-200/60 rounded dark:hover:text-blue-400 dark:hover:bg-slate-600/60"
                >
                  Alle abwählen
                </button>
              </div>
            </div>

            {/* Spaltenfilter: auch sichtbar, wenn er alles ausblendet (sonst käme man nicht mehr an die Spaltenköpfe) */}
            {spaltenfilter.aktiv && (
              <div className="mb-2">
                <SpaltenfilterHinweis filter={spaltenfilter} anzahl={filteredItems.length} />
              </div>
            )}
            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100/70 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px] dark:bg-slate-700/70 dark:border-slate-800 dark:text-slate-300">
                    <th className="py-3 px-4 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={items.length > 0 && items.every(i => i.selected)}
                        onChange={e => handleToggleSelectAll(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:text-blue-400"
                      />
                    </th>
                    <th className="py-3 px-3">
<span className="inline-flex items-center gap-1">Mitglied{spaltenfilter.knopf('mitglied')}</span>
</th>
                    <th className="py-3 px-3">
<span className="inline-flex items-center gap-1">Sparte{spaltenfilter.knopf('sparte')}</span>
</th>
                    <th className="py-3 px-3">
<span className="inline-flex items-center gap-1">Zahlungsweise & Fälligkeit{spaltenfilter.knopf('zahlweise')}</span>
</th>
                    <th className="py-3 px-3">
<span className="inline-flex items-center gap-1">IBAN & Mandat{spaltenfilter.knopf('iban')}</span>
</th>
                    <th className="py-3 px-3 text-right">
<span className="inline-flex items-center gap-1 justify-end">Betrag (€){spaltenfilter.knopf('betrag')}</span>
</th>
                    <th className="py-3 px-4 text-center">
<span className="inline-flex items-center gap-1 justify-center">Status{spaltenfilter.knopf('status')}</span>
</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        <Users className="w-8 h-8 mx-auto mb-2 opacity-30" />
                        <p className="font-semibold text-slate-600 dark:text-slate-300">Keine Mitglieder für diesen Filter gefunden</p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Passen Sie den Zahlungsrhythmus oder die Suchfilter oben an.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map(item => (
                      <tr
                        key={item.memberId}
                        className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/80 ${
                          !item.selected ? 'opacity-50 bg-slate-50/40 dark:bg-slate-800/40' : ''
                        }`}
                      >
                        {/* Checkbox */}
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={() => handleToggleItem(item.memberId)}
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer dark:border-slate-700 dark:text-blue-400"
                          />
                        </td>

                        {/* Member Name & Number */}
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900 dark:text-white">{item.memberName}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {item.memberNumber}
                            {item.accountHolder !== item.memberName && (
                              <span className="text-slate-500 block dark:text-slate-400">
                                Inhaber: {item.accountHolder}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Department */}
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px] dark:bg-slate-700 dark:text-slate-200">
                            {item.department}
                          </span>
                        </td>

                        {/* Interval & Due Day */}
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">
                            {item.feePeriod === 'monthly' ? 'Monatlich' : item.feePeriod === 'quarterly' ? 'Quartal' : item.feePeriod === 'half_yearly' ? 'Halbjährlich' : 'Jährlich'}
                          </div>
                          {item.feePeriod === 'monthly' && (
                            <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded inline-block mt-0.5 dark:text-blue-300 dark:bg-blue-950/40">
                              Fällig am {item.monthlyDueDay}. des Monats
                            </span>
                          )}
                        </td>

                        {/* IBAN & Mandate */}
                        <td className="py-3 px-3 font-mono">
                          <div className="font-bold text-slate-800 text-[11px] dark:text-slate-100">
                            {item.iban ? item.iban : <span className="text-rose-600 italic dark:text-rose-400">Fehlt</span>}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Ref: {item.mandateReference} ({item.mandateDate ? new Date(item.mandateDate).toLocaleDateString('de-DE') : 'Kein Datum'})
                          </div>
                        </td>

                        {/* Amount */}
                        <td className="py-3 px-3 text-right">
                          <input
                            type="number"
                            step="0.50"
                            min="0"
                            value={item.amount}
                            onChange={e => handleUpdateItemAmount(item.memberId, parseFloat(e.target.value) || 0)}
                            className="w-24 px-2 py-1 text-right font-mono font-bold text-slate-900 border border-slate-200 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 bg-white dark:text-white dark:border-slate-800 dark:bg-slate-800"
                          />
                        </td>

                        {/* Validation Status */}
                        <td className="py-3 px-4 text-center">
                          {item.isValid ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              Gültig
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200"
                              title={item.validationErrors.join(', ')}
                            >
                              <AlertCircle className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                              {item.validationErrors[0] || 'Ungültig'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-slate-800 dark:bg-slate-800">
              <div className="text-slate-600 font-medium dark:text-slate-300">
                Zeigt <strong>{filteredItems.length}</strong> von <strong>{items.length}</strong> Posten ({stats.validSelectedCount} zur Abbuchung markiert)
              </div>

              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  Gesamtsumme ausgewählt: €{stats.validSelectedAmount.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HISTORY & ARCHIVE */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs dark:bg-slate-900 dark:border-slate-800">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-slate-900 text-sm dark:text-white">Archivierte SEPA-Beitragsläufe</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Historie aller exportierten Lastschriftdateien mit Wieder-Download und Buchhaltungs-Übernahme
                </p>
              </div>
              <button
                type="button"
                onClick={loadHistory}
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-700"
                title="Aktualisieren"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {loadingHistory ? (
              <LoadingState label="Archivierte Beitragsläufe werden geladen …" />
            ) : historyRuns.length === 0 ? (
              <div className="py-16 text-center text-slate-400">
                <History className="w-12 h-12 mx-auto mb-3 opacity-30 text-blue-600 dark:text-blue-400" />
                <h4 className="font-bold text-slate-700 text-sm dark:text-slate-200">Noch keine Beitragsläufe exportiert</h4>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto dark:text-slate-400">
                  Sobald Sie Ihren ersten SEPA-Beitragslauf generieren, wird dieser hier mit Prüfprotokoll und XML-Archiv hinterlegt.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('create')}
                  className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
                >
                  Ersten Beitragslauf starten
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {historyRuns.map(run => (
                  <div key={run.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h4 className="font-bold text-slate-900 text-sm dark:text-white">{run.title}</h4>
                        {run.isBooked ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            In Buchhaltung verbucht
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                            XML exportiert
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1.5 dark:text-slate-400">
                        <span>Erstellt: <strong>{new Date(run.createdAt).toLocaleString('de-DE')}</strong></span>
                        <span>•</span>
                        <span>Fälligkeit: <strong>{new Date(run.executionDate).toLocaleDateString('de-DE')}</strong></span>
                        <span>•</span>
                        <span>Posten: <strong>{run.totalTransactions} Lastschriften</strong></span>
                      </div>
                    </div>

                    {/* Right sum and actions */}
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
                          €{run.totalAmount.toFixed(2)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Download XML */}
                        {run.xmlContent && (
                          <button
                            type="button"
                            onClick={() => SepaService.downloadSepaXmlFile(run.xmlContent!, `SEPA_${run.title.replace(/\s+/g, '_')}.xml`)}
                            className="p-2 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors border border-slate-200 dark:text-slate-300 dark:hover:text-blue-400 dark:hover:bg-blue-950/40 dark:border-slate-800"
                            title="SEPA-XML erneut herunterladen"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}

                        {/* Download PDF */}
                        <button
                          type="button"
                          onClick={() => {
                            const validItems = run.items.filter(i => i.selected && i.isValid);
                            const histConfig: SepaRunConfig = {
                              runId: run.id,
                              runTitle: run.title,
                              periodFilter: run.periodFilter,
                              targetYear: run.targetYear,
                              targetMonth: run.targetMonth || 1,
                              executionDate: run.executionDate,
                              creditorId: settings.creditorId,
                              creditorName: settings.clubName,
                              creditorIban: settings.creditorIban || '',
                              creditorBic: settings.creditorBic,
                              remittanceTemplate: 'Mitgliedsbeitrag {PERIOD} {MEMBER_NO}',
                              autoBook: false
                            };
                            SepaService.exportSepaPdfReport(histConfig, validItems, settings);
                          }}
                          className="p-2 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors border border-slate-200 dark:text-slate-300 dark:hover:text-blue-400 dark:hover:bg-blue-950/40 dark:border-slate-800"
                          title="Protokoll (PDF) erneut herunterladen"
                        >
                          <FileDown className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        </button>

                        {/* Book into accounting if not booked yet */}
                        {!run.isBooked && (
                          <div className="flex items-center gap-2">
                            <select
                              value={selectedTargetAccountId}
                              onChange={e => setSelectedTargetAccountId(e.target.value)}
                              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                            >
                              {accounts.map(acc => (
                                <option key={acc.id} value={acc.id}>{acc.name}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleBookToLedger(run)}
                              disabled={isBookingRunning}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors shadow-2xs flex items-center gap-1.5"
                              title="Lastschriften als Einnahmen ins Kassenbuch übernehmen"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>Verbuchen</span>
                            </button>
                          </div>
                        )}

                        {/* Delete history record */}
                        <button
                          type="button"
                          onClick={() => handleDeleteHistoryRun(run.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors dark:hover:text-rose-400 dark:hover:bg-rose-950/40"
                          title="Aus Historie löschen"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* XML PREVIEW MODAL */}
      {xmlModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-150">
          <VeraenderbaresFenster kennung="sepa-datei" className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 dark:bg-slate-900 dark:border-slate-800">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 dark:border-slate-800 dark:bg-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-100 text-blue-700 rounded-lg dark:bg-blue-900/40 dark:text-blue-300">
                  <FileCode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm dark:text-white">
                    SEPA-XML Vorschau ({sepaFormat})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    ISO 20022 XML-Dokument für {stats.validSelectedCount} Lastschriftposten
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(generatedXmlContent);
                    setCopiedXml(true);
                    setTimeout(() => setCopiedXml(false), 2000);
                  }}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-200"
                >
                  {copiedXml ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedXml ? 'Kopiert!' : 'XML kopieren'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setXmlModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200 dark:hover:text-slate-200 dark:hover:bg-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* XML Code Body */}
            <div className="p-6 overflow-y-auto bg-slate-950 font-mono text-xs text-emerald-400 leading-relaxed max-h-[65vh] group-data-[hoehe=fest]/fenster:max-h-none flex-1 min-h-0 select-all">
              <pre>{generatedXmlContent}</pre>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between dark:border-slate-800 dark:bg-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Größe: <strong>{(new Blob([generatedXmlContent]).size / 1024).toFixed(1)} KB</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  SepaService.downloadSepaXmlFile(generatedXmlContent, `SEPA_${computedTitle.replace(/\s+/g, '_')}.xml`);
                  setXmlModalOpen(false);
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Herunterladen</span>
              </button>
            </div>
          </VeraenderbaresFenster>
        </div>
      )}
      {verbuchenFrage && (
        <BestaetigungsDialog
          titel="Beitragslauf verbuchen?"
          text={`${verbuchbarePosten(verbuchenFrage).length} Lastschriften über zusammen ${verbuchbarePosten(verbuchenFrage)
            .reduce((s, i) => s + i.amount, 0)
            .toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })} werden als Einnahmen auf Konto 40000 „Echte Mitgliedsbeiträge (laufend)“ gebucht (ideeller Bereich). Ein Lauf lässt sich nur einmal verbuchen.`}
          bestaetigenText="Verbuchen"
          onBestaetigen={() => verbucheLauf(verbuchenFrage)}
          onAbbrechen={() => setVerbuchenFrage(null)}
        />
      )}
      {folgeFrage && (
        <BestaetigungsDialog
          titel="Auf Folgelastschrift umstellen?"
          text={`${folgeFrage.length} ${folgeFrage.length === 1 ? 'Mitglied wurde' : 'Mitglieder wurden'} in diesem Lauf mit einer Erstlastschrift eingezogen. Für den nächsten Einzug sollte dort „Folgelastschrift“ stehen. Jetzt umstellen?`}
          bestaetigenText="Umstellen"
          abbrechenText="Nicht umstellen"
          onBestaetigen={async () => {
            const ids = folgeFrage;
            setFolgeFrage(null);
            const n = await StorageService.stelleAufFolgelastschriftUm(ids);
            if (onRefreshData) onRefreshData();
            setSuccessToast(`${n} ${n === 1 ? 'Mitglied' : 'Mitglieder'} auf Folgelastschrift umgestellt.`);
            setTimeout(() => setSuccessToast(null), 5000);
          }}
          onAbbrechen={() => setFolgeFrage(null)}
        />
      )}
    </div>
  );
};
