import * as XLSX from 'xlsx';
import { CashBookEntry, ProfitEntry, StoreSettings } from '../types';

export interface CashBookEntryWithBalance extends CashBookEntry {
  runningBalance: number;
}

function formatDateOnly(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatTimeOnly(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '00:00';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function exportBukuKasToExcel(params: {
  entries: CashBookEntryWithBalance[];
  settings: StoreSettings;
  periodLabel: string;
  fileDatePrefix: string;
}): void {
  const { entries, settings, periodLabel, fileDatePrefix } = params;
  if (entries.length === 0) return;

  // Always sort chronologically (oldest -> newest) so running balance flows naturally top-to-bottom
  const chronological = [...entries].sort((a, b) => {
    const diff =
      new Date(a.date || a.createdAt).getTime() - new Date(b.date || b.createdAt).getTime();
    if (diff !== 0) return diff;
    return a.createdAt.localeCompare(b.createdAt);
  });

  const totalIn = chronological
    .filter(e => e.type === 'in')
    .reduce((sum, e) => sum + e.amount, 0);
  const totalOut = chronological
    .filter(e => e.type === 'out')
    .reduce((sum, e) => sum + e.amount, 0);
  const netCash = totalIn - totalOut;
  const endingBalance = chronological[chronological.length - 1]?.runningBalance ?? 0;

  const now = new Date();
  const downloadedAt = `${formatDateOnly(now.toISOString())} ${formatTimeOnly(now.toISOString())}`;

  const headerRowIndex = 4; // 1-indexed row 4
  const firstDataRow = headerRowIndex + 1; // row 5
  const lastDataRow = firstDataRow + chronological.length - 1;
  const totalRow = lastDataRow + 1;

  const sheetData: (string | number)[][] = [
    [`BUKU KAS UMUM - ${(settings.storeName || 'TOKO').toUpperCase()}`],
    [`Periode: ${periodLabel}  |  Diunduh: ${downloadedAt}`],
    [],
    [
      'No',
      'Kode Kas',
      'Tanggal',
      'Jam',
      'Jenis',
      'Kategori',
      'Keterangan',
      'Masuk (Rp)',
      'Keluar (Rp)',
      'Saldo (Rp)',
    ],
    ...chronological.map((e, idx) => {
      const iso = e.date || e.createdAt;
      return [
        idx + 1,
        e.entryCode,
        formatDateOnly(iso),
        formatTimeOnly(iso),
        e.type === 'in' ? 'Masuk' : 'Keluar',
        e.category,
        e.description || '-',
        e.type === 'in' ? e.amount : 0,
        e.type === 'out' ? e.amount : 0,
        e.runningBalance,
      ];
    }),
    ['', '', '', '', '', '', `TOTAL (${chronological.length} catatan)`, totalIn, totalOut, endingBalance],
    ['', '', '', '', '', '', 'SELISIH KAS (MASUK - KELUAR)', netCash, '', ''],
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetData);

  // Merge title and subtitle rows across all 10 columns (A..J)
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
  ];

  // Auto-fitted readable column widths
  ws['!cols'] = [
    { wch: 5 },  // No
    { wch: 20 }, // Kode Kas
    { wch: 13 }, // Tanggal
    { wch: 8 },  // Jam
    { wch: 10 }, // Jenis
    { wch: 28 }, // Kategori
    { wch: 40 }, // Keterangan
    { wch: 16 }, // Masuk (Rp)
    { wch: 16 }, // Keluar (Rp)
    { wch: 16 }, // Saldo (Rp)
  ];

  // Attach Excel formulas on Total & Selisih rows + apply clean number formatting (#,##0)
  const moneyCols = ['H', 'I', 'J'];
  for (let r = firstDataRow; r <= lastDataRow; r++) {
    for (const col of moneyCols) {
      const cell = ws[`${col}${r}`];
      if (cell && typeof cell.v === 'number') {
        cell.z = '#,##0';
      }
    }
  }

  ws[`H${totalRow}`] = {
    t: 'n',
    v: totalIn,
    f: `SUM(H${firstDataRow}:H${lastDataRow})`,
    z: '#,##0',
  };
  ws[`I${totalRow}`] = {
    t: 'n',
    v: totalOut,
    f: `SUM(I${firstDataRow}:I${lastDataRow})`,
    z: '#,##0',
  };
  ws[`J${totalRow}`] = {
    t: 'n',
    v: endingBalance,
    z: '#,##0',
  };

  const netRow = totalRow + 1;
  ws[`H${netRow}`] = {
    t: 'n',
    v: netCash,
    f: `H${totalRow}-I${totalRow}`,
    z: '#,##0',
  };

  // Enable AutoFilter on the header row for easy filtering in Excel
  ws['!autofilter'] = { ref: `A${headerRowIndex}:J${lastDataRow}` };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Buku Kas Umum');

  const safePeriod = periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `Buku_Kas_Umum_${safePeriod}_${fileDatePrefix}.xlsx`;
  XLSX.writeFile(wb, filename);
}

export function exportProfitToExcel(params: {
  entries: ProfitEntry[];
  settings: StoreSettings;
  periodLabel: string;
  fileDatePrefix: string;
}): void {
  const { entries, settings, periodLabel, fileDatePrefix } = params;
  if (entries.length === 0) return;

  // Chronological order (oldest -> newest)
  const chronological = [...entries].sort((a, b) => {
    const diff = a.date.localeCompare(b.date);
    if (diff !== 0) return diff;
    return a.createdAt.localeCompare(b.createdAt);
  });

  const totalCost = chronological.reduce((sum, e) => sum + e.costPrice, 0);
  const totalSell = chronological.reduce((sum, e) => sum + e.sellPrice, 0);
  const totalProfit = chronological.reduce((sum, e) => sum + (e.sellPrice - e.costPrice), 0);

  const now = new Date();
  const downloadedAt = `${formatDateOnly(now.toISOString())} ${formatTimeOnly(now.toISOString())}`;

  const headerRowIndex = 4;
  const firstDataRow = headerRowIndex + 1;
  const lastDataRow = firstDataRow + chronological.length - 1;
  const totalRow = lastDataRow + 1;

  const formatEntryDate = (rawDate: string): string => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(rawDate);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return formatDateOnly(rawDate);
  };

  const sheetData: (string | number)[][] = [
    [`CATATAN LABA PRODUK - ${(settings.storeName || 'TOKO').toUpperCase()}`],
    [`Periode: ${periodLabel}  |  Diunduh: ${downloadedAt}`],
    [],
    ['No', 'Tgl.', 'Produk', 'Hrg (Rp)', 'Hrg Jual (Rp)', 'Laba (Rp)'],
    ...chronological.map((e, idx) => [
      idx + 1,
      formatEntryDate(e.date),
      e.productName,
      e.costPrice,
      e.sellPrice,
      e.sellPrice - e.costPrice,
    ]),
    ['', '', `TOTAL (${chronological.length} produk)`, totalCost, totalSell, totalProfit],
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetData);

  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } },
  ];

  ws['!cols'] = [
    { wch: 6 },  // No
    { wch: 13 }, // Tgl.
    { wch: 36 }, // Produk
    { wch: 16 }, // Hrg (Rp)
    { wch: 16 }, // Hrg Jual (Rp)
    { wch: 16 }, // Laba (Rp)
  ];

  for (let r = firstDataRow; r <= lastDataRow; r++) {
    const cellD = ws[`D${r}`];
    const cellE = ws[`E${r}`];
    const cellF = ws[`F${r}`];
    if (cellD && typeof cellD.v === 'number') cellD.z = '#,##0';
    if (cellE && typeof cellE.v === 'number') cellE.z = '#,##0';
    if (cellF && typeof cellF.v === 'number') {
      cellF.f = `E${r}-D${r}`;
      cellF.z = '#,##0';
    }
  }

  ws[`D${totalRow}`] = {
    t: 'n',
    v: totalCost,
    f: `SUM(D${firstDataRow}:D${lastDataRow})`,
    z: '#,##0',
  };
  ws[`E${totalRow}`] = {
    t: 'n',
    v: totalSell,
    f: `SUM(E${firstDataRow}:E${lastDataRow})`,
    z: '#,##0',
  };
  ws[`F${totalRow}`] = {
    t: 'n',
    v: totalProfit,
    f: `SUM(F${firstDataRow}:F${lastDataRow})`,
    z: '#,##0',
  };

  ws['!autofilter'] = { ref: `A${headerRowIndex}:F${lastDataRow}` };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Catatan Laba');

  const safePeriod = periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `Catatan_Laba_${safePeriod}_${fileDatePrefix}.xlsx`;
  XLSX.writeFile(wb, filename);
}
