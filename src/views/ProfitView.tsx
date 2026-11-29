import React, { useMemo, useRef, useState } from 'react';
import {
  TrendingUp,
  Plus,
  Search,
  Download,
  Pencil,
  Trash2,
  X,
  Calendar,
  AlertTriangle,
  Wallet,
  Tag,
  Check,
} from 'lucide-react';
import { ProfitEntry, StoreSettings } from '../types';
import { formatRupiah } from '../utils/storage';
import { exportProfitToExcel } from '../utils/excelExport';

interface Props {
  entries: ProfitEntry[];
  settings: StoreSettings;
  onAddEntry: (input: {
    date: string;
    productName: string;
    costPrice: number;
    sellPrice: number;
  }) => void;
  onUpdateEntry: (entry: ProfitEntry) => void;
  onDeleteEntry: (entryId: string) => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function formatShortDate(dateStr: string): string {
  if (!dateStr) return '-';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (m) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const monthIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
    return `${parseInt(m[3], 10)} ${months[monthIdx]} ${m[1]}`;
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function parseNumericInput(val: string): number {
  return parseInt(val.replace(/\D/g, ''), 10) || 0;
}

function formatInputThousands(val: string): string {
  const digits = val.replace(/\D/g, '');
  return digits ? parseInt(digits, 10).toLocaleString('id-ID') : '';
}

export const ProfitView: React.FC<Props> = ({
  entries,
  settings,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
}) => {
  const todayStr = useMemo(() => getTodayDateString(), []);
  const monthPrefix = todayStr.slice(0, 7);

  // Filter & Sort State
  const [periodFilter, setPeriodFilter] = useState<'today' | 'month' | 'all' | 'custom'>('all');
  const [customDate, setCustomDate] = useState<string>(todayStr);
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Quick-Add Form State
  const [dateInput, setDateInput] = useState<string>(todayStr);
  const [productInput, setProductInput] = useState<string>('');
  const [costInput, setCostInput] = useState<string>('');
  const [sellInput, setSellInput] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const productInputRef = useRef<HTMLInputElement>(null);

  // Edit Modal State
  const [editingEntry, setEditingEntry] = useState<ProfitEntry | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editProduct, setEditProduct] = useState('');
  const [editCost, setEditCost] = useState('');
  const [editSell, setEditSell] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Delete Confirmation Modal State
  const [deletingEntry, setDeletingEntry] = useState<ProfitEntry | null>(null);

  const liveCost = parseNumericInput(costInput);
  const liveSell = parseNumericInput(sellInput);
  const hasPriceInput = costInput.trim() !== '' || sellInput.trim() !== '';
  const liveProfit = liveSell - liveCost;

  // Normalize date key YYYY-MM-DD
  const getDateKey = (dateStr: string): string => {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(dateStr || '');
    if (m) return m[1];
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  // 1. Chronological list + Period Filter
  const periodEntries = useMemo(() => {
    const filtered = entries.filter(e => {
      const key = getDateKey(e.date || e.createdAt);
      if (periodFilter === 'today') return key === todayStr;
      if (periodFilter === 'month') return key.startsWith(monthPrefix);
      if (periodFilter === 'custom') return key === customDate;
      return true;
    });

    return filtered.sort((a, b) => {
      const diff = getDateKey(a.date).localeCompare(getDateKey(b.date));
      if (diff !== 0) return diff;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }, [entries, periodFilter, customDate, todayStr, monthPrefix]);

  // 2. Search + Sort Order for Table
  const displayedEntries = useMemo(() => {
    const searched = periodEntries.filter(e => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        e.productName.toLowerCase().includes(q) ||
        e.entryCode.toLowerCase().includes(q) ||
        formatShortDate(e.date).toLowerCase().includes(q)
      );
    });

    return sortOrder === 'desc' ? [...searched].reverse() : searched;
  }, [periodEntries, search, sortOrder]);

  // 3. Summary KPIs (based on displayed/filtered entries so totals always match the table!)
  const totals = useMemo(() => {
    const totalCost = displayedEntries.reduce((s, e) => s + e.costPrice, 0);
    const totalSell = displayedEntries.reduce((s, e) => s + e.sellPrice, 0);
    const totalProfit = displayedEntries.reduce((s, e) => s + (e.sellPrice - e.costPrice), 0);
    const marginPct = totalSell > 0 ? (totalProfit / totalSell) * 100 : 0;
    return { totalCost, totalSell, totalProfit, marginPct };
  }, [displayedEntries]);

  // Distinct recent product suggestions for datalist autocomplete
  const productSuggestions = useMemo(() => {
    const set = new Set<string>();
    entries.forEach(e => {
      if (e.productName.trim()) set.add(e.productName.trim());
    });
    return Array.from(set).slice(0, 40);
  }, [entries]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const product = productInput.trim();
    const cost = parseNumericInput(costInput);
    const sell = parseNumericInput(sellInput);

    if (!product) {
      setFormError('Nama produk wajib diisi.');
      return;
    }
    if (sell <= 0 && cost <= 0) {
      setFormError('Isi Harga Modal atau Harga Jual terlebih dahulu.');
      return;
    }

    onAddEntry({
      date: dateInput || todayStr,
      productName: product,
      costPrice: cost,
      sellPrice: sell,
    });

    setProductInput('');
    setCostInput('');
    setSellInput('');
    setFormError(null);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1800);
    productInputRef.current?.focus();
  };

  const openEditModal = (entry: ProfitEntry) => {
    setEditingEntry(entry);
    setEditDate(getDateKey(entry.date) || todayStr);
    setEditProduct(entry.productName);
    setEditCost(entry.costPrice ? entry.costPrice.toLocaleString('id-ID') : '0');
    setEditSell(entry.sellPrice ? entry.sellPrice.toLocaleString('id-ID') : '0');
    setEditError(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const product = editProduct.trim();
    const cost = parseNumericInput(editCost);
    const sell = parseNumericInput(editSell);

    if (!product) {
      setEditError('Nama produk tidak boleh kosong.');
      return;
    }

    onUpdateEntry({
      ...editingEntry,
      date: editDate || editingEntry.date,
      productName: product,
      costPrice: cost,
      sellPrice: sell,
      profit: sell - cost,
    });
    setEditingEntry(null);
  };

  const periodLabel =
    periodFilter === 'today'
      ? 'Hari Ini'
      : periodFilter === 'month'
      ? 'Bulan Ini'
      : periodFilter === 'custom'
      ? customDate
      : 'Semua Waktu';

  const handleExportExcel = () => {
    exportProfitToExcel({
      entries: displayedEntries,
      settings,
      periodLabel,
      fileDatePrefix: todayStr,
    });
  };

  const editLiveProfit = parseNumericInput(editSell) - parseNumericInput(editCost);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <TrendingUp className="w-6 h-6 text-emerald-600 shrink-0" />
            <span>Catatan Laba Produk</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pencatatan harga modal, harga jual, dan laba otomatis per produk {settings.storeName}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportExcel}
          disabled={displayedEntries.length === 0}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-xs font-bold text-emerald-700 transition active:scale-95 whitespace-nowrap self-start sm:self-auto"
          title="Unduh tabel Catatan Laba dalam format Excel (.xlsx)"
        >
          <Download className="w-4 h-4" />
          <span>Unduh Excel (.xlsx)</span>
        </button>
      </div>

      {/* 3 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Total Modal (Hrg)
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
              <Tag className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-2 tabular-nums">
            {formatRupiah(totals.totalCost)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {displayedEntries.length} catatan · {periodLabel}
          </p>
        </div>

        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Total Harga Jual
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black text-slate-900 mt-2 tabular-nums">
            {formatRupiah(totals.totalSell)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Total omzet penjualan tercatat
          </p>
        </div>

        <div
          className={`rounded-3xl p-4 sm:p-5 border shadow-xs ${
            totals.totalProfit >= 0
              ? 'bg-emerald-600 text-white border-emerald-700'
              : 'bg-rose-600 text-white border-rose-700'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/85">
              Total Laba Bersih
            </span>
            <div className="w-8 h-8 rounded-xl bg-white/15 text-white flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-black mt-2 tabular-nums">
            {totals.totalProfit > 0 ? '+' : ''}
            {formatRupiah(totals.totalProfit)}
          </p>
          <p className="text-[11px] text-white/85 mt-1 tabular-nums">
            {totals.totalSell > 0
              ? `Margin rata-rata ${totals.marginPct.toFixed(1)}%`
              : 'Laba dihitung otomatis (Hrg Jual − Hrg)'}
          </p>
        </div>
      </div>

      {/* Quick-Add Notebook Entry Form */}
      <form
        onSubmit={handleQuickAdd}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Tambah Catatan Baru</h3>
              <p className="text-[11px] text-slate-500">
                Isi Tgl, Produk, Hrg (Modal), dan Hrg Jual — Laba langsung terhitung otomatis
              </p>
            </div>
          </div>

          {justSaved && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
              <Check className="w-3.5 h-3.5" />
              Tersimpan
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
          {/* Tgl. */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Tgl.</label>
            <input
              type="date"
              value={dateInput}
              onChange={e => setDateInput(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          {/* Produk */}
          <div className="lg:col-span-3">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Produk</label>
            <input
              ref={productInputRef}
              type="text"
              list="profit-product-suggestions"
              placeholder="Contoh: Kertas A4, Pulpen, Token 50rb..."
              value={productInput}
              onChange={e => {
                setProductInput(e.target.value);
                setFormError(null);
              }}
              className="w-full px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
            <datalist id="profit-product-suggestions">
              {productSuggestions.map(name => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>

          {/* Hrg (Modal) */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Hrg (Modal)
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={costInput}
                onChange={e => {
                  setCostInput(formatInputThousands(e.target.value));
                  setFormError(null);
                }}
                className="w-full pl-8 pr-3 py-2 text-xs font-bold tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Hrg Jual */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Hrg Jual
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={sellInput}
                onChange={e => {
                  setSellInput(formatInputThousands(e.target.value));
                  setFormError(null);
                }}
                className="w-full pl-8 pr-3 py-2 text-xs font-bold tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Laba Preview */}
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 mb-1">
              Laba (Otomatis)
            </label>
            <div
              className={`w-full px-3 py-2 text-xs font-black tabular-nums rounded-xl border ${
                !hasPriceInput
                  ? 'bg-slate-50 border-slate-200 text-slate-400'
                  : liveProfit >= 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {!hasPriceInput
                ? 'Rp0'
                : `${liveProfit > 0 ? '+' : ''}${formatRupiah(liveProfit)}`}
            </div>
          </div>

          {/* Submit */}
          <div className="lg:col-span-1">
            <button
              type="submit"
              className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm shadow-emerald-600/20 transition active:scale-95 flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Simpan</span>
            </button>
          </div>
        </div>

        {formError && (
          <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5 pt-0.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{formError}</span>
          </p>
        )}
      </form>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Period Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'today', label: 'Hari Ini' },
                { id: 'month', label: 'Bulan Ini' },
                { id: 'custom', label: 'Pilih Tgl' },
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodFilter(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  periodFilter === opt.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {periodFilter === 'custom' && (
              <div className="relative inline-flex items-center">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  type="date"
                  value={customDate}
                  onChange={e => setCustomDate(e.target.value)}
                  className="pl-8 pr-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-slate-50 focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}
          </div>

          {/* Search & Sort */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Cari nama produk..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <button
              type="button"
              onClick={() => setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'))}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition whitespace-nowrap shrink-0"
              title="Ubah urutan baris tabel"
            >
              {sortOrder === 'asc' ? 'Urutan: No 1 → Akhir' : 'Urutan: Terbaru'}
            </button>
          </div>
        </div>
      </div>

      {/* Main 6-Column Notebook Table: No | Tgl. | Produk | Hrg | Hrg Jual | Laba (+ Aksi) */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider font-extrabold text-[10px]">
              <tr>
                <th className="px-3.5 py-3 text-center w-12 border-r border-slate-200/60">No</th>
                <th className="px-3.5 py-3 whitespace-nowrap border-r border-slate-200/60">Tgl.</th>
                <th className="px-4 py-3 min-w-[160px] border-r border-slate-200/60">Produk</th>
                <th className="px-3.5 py-3 text-right whitespace-nowrap border-r border-slate-200/60">
                  Hrg
                </th>
                <th className="px-3.5 py-3 text-right whitespace-nowrap border-r border-slate-200/60">
                  Hrg Jual
                </th>
                <th className="px-3.5 py-3 text-right whitespace-nowrap border-r border-slate-200/60">
                  Laba
                </th>
                <th className="px-3 py-3 text-center w-20">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    <TrendingUp className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-slate-600">Belum ada catatan laba</p>
                    <p className="text-[11px] mt-0.5">
                      Isi form di atas untuk mulai mencatat produk, harga modal, harga jual, dan laba.
                    </p>
                  </td>
                </tr>
              ) : (
                displayedEntries.map((entry, idx) => {
                  const rowNo = sortOrder === 'asc' ? idx + 1 : displayedEntries.length - idx;
                  const profit = entry.sellPrice - entry.costPrice;
                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/80 transition-colors group"
                    >
                      <td className="px-3.5 py-3 text-center font-bold text-slate-400 tabular-nums border-r border-slate-100">
                        {rowNo}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap font-semibold text-slate-600 border-r border-slate-100">
                        {formatShortDate(entry.date)}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800 border-r border-slate-100">
                        {entry.productName}
                      </td>
                      <td className="px-3.5 py-3 text-right font-semibold text-slate-600 tabular-nums whitespace-nowrap border-r border-slate-100">
                        {formatRupiah(entry.costPrice)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap border-r border-slate-100">
                        {formatRupiah(entry.sellPrice)}
                      </td>
                      <td
                        className={`px-3.5 py-3 text-right font-black tabular-nums whitespace-nowrap border-r border-slate-100 ${
                          profit > 0
                            ? 'text-emerald-700 bg-emerald-50/40'
                            : profit < 0
                            ? 'text-rose-700 bg-rose-50/40'
                            : 'text-slate-500'
                        }`}
                      >
                        {profit > 0 ? '+' : ''}
                        {formatRupiah(profit)}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition"
                            title="Edit baris ini"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingEntry(entry)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                            title="Hapus baris ini"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {displayedEntries.length > 0 && (
              <tfoot className="bg-slate-900 text-white font-extrabold text-xs">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-right uppercase tracking-wider text-[11px] text-slate-300">
                    Total ({displayedEntries.length} Produk)
                  </td>
                  <td className="px-3.5 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatRupiah(totals.totalCost)}
                  </td>
                  <td className="px-3.5 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatRupiah(totals.totalSell)}
                  </td>
                  <td
                    className={`px-3.5 py-3 text-right tabular-nums whitespace-nowrap ${
                      totals.totalProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {totals.totalProfit > 0 ? '+' : ''}
                    {formatRupiah(totals.totalProfit)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-slate-900">Edit Catatan Laba</h3>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tgl.</label>
                <input
                  type="date"
                  value={editDate}
                  onChange={e => setEditDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs font-semibold border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Produk</label>
                <input
                  type="text"
                  value={editProduct}
                  onChange={e => {
                    setEditProduct(e.target.value);
                    setEditError(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-semibold border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Hrg (Modal)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editCost}
                      onChange={e => setEditCost(formatInputThousands(e.target.value))}
                      className="w-full pl-8 pr-3 py-2.5 text-xs font-bold tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Hrg Jual</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editSell}
                      onChange={e => setEditSell(formatInputThousands(e.target.value))}
                      className="w-full pl-8 pr-3 py-2.5 text-xs font-bold tabular-nums border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">Laba Otomatis</span>
                <span
                  className={`text-sm font-black tabular-nums ${
                    editLiveProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {editLiveProfit > 0 ? '+' : ''}
                  {formatRupiah(editLiveProfit)}
                </span>
              </div>

              {editError && <p className="text-xs font-semibold text-rose-600">{editError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingEntry && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-200">
            <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-3">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">Hapus Catatan Laba?</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Catatan produk <span className="font-bold text-slate-900">{deletingEntry.productName}</span>{' '}
              ({formatShortDate(deletingEntry.date)}) dengan laba{' '}
              <span className="font-bold text-emerald-700">
                {formatRupiah(deletingEntry.sellPrice - deletingEntry.costPrice)}
              </span>{' '}
              akan dihapus permanen.
            </p>
            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setDeletingEntry(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteEntry(deletingEntry.id);
                  setDeletingEntry(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
