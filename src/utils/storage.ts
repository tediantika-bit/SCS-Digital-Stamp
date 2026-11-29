import { Customer, Transaction, TransactionCategory, StampLedger, Reward, Redemption, StoreSettings, CashBookEntry, CustomerDebt, ProfitEntry } from '../types';

// ============================================================================
// URL GOOGLE APPS SCRIPT DEFAULT (OTOMATIS AKTIF DI SEMUA PERANGKAT / BROWSER)
// ============================================================================
export const HARDCODED_GOOGLE_SHEETS_URL = 'https://script.google.com/macros/s/AKfycbwj7BQ17Pqlfv06bc1WpiABr5yoKeyTPwvXFpkSslTZfnhl2ByaCpLRNCBeByi2wtfq/exec';

const DEFAULT_SHEETS_URL = HARDCODED_GOOGLE_SHEETS_URL || (import.meta as any).env?.VITE_GOOGLE_SHEETS_URL || '';

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'SCS Fotocopy',
  storeTagline: 'Pusat Fotocopy, PPOB & Pembayaran Digital',
  storeAddress: 'BCP 2 Blok K4/5 RT.042/06 Desa Ranjeng Kec. Ciruas',
  storePhone: '081906404851',
  stampThreshold: 20000, // Rp20.000 = 1 stamp
  rewardRequiredStamps: 25, // 25 stamps = 1 reward
  defaultRewardName: 'Minyak goreng 500 ml',
  adminPin: '1234',
  storeLogo: '/icon.svg',
  googleSheetsScriptUrl: DEFAULT_SHEETS_URL,
};

export const DEFAULT_CATEGORIES: TransactionCategory[] = [
  { id: 'cat-1', name: 'Pulsa', status: 'active' },
  { id: 'cat-2', name: 'Token listrik', status: 'active' },
  { id: 'cat-3', name: 'PLN Pascabayar', status: 'active' },
  { id: 'cat-4', name: 'Top Up E-Money', status: 'active' },
  { id: 'cat-5', name: 'Transfer', status: 'active' },
  { id: 'cat-6', name: 'Angsuran', status: 'active' },
  { id: 'cat-7', name: 'BTN', status: 'active' },
  { id: 'cat-8', name: 'Tarik tunai', status: 'active' },
  { id: 'cat-9', name: 'Top Up Game Online', status: 'active' },
  { id: 'cat-10', name: 'Lainnya', status: 'active' },
];

export const DEFAULT_REWARDS: Reward[] = [
  {
    id: 'rew-1',
    name: 'Minyak goreng 500 ml',
    description: 'Hadiah utama loyalitas kartu stempel SCS Fotocopy per 25 stempel.',
    requiredStamps: 25,
    stock: 50,
    status: 'active',
  },
];

export const DEFAULT_CUSTOMERS: Customer[] = [];

export const DEFAULT_TRANSACTIONS: Transaction[] = [];

export const DEFAULT_LEDGERS: StampLedger[] = [];

export const DEFAULT_REDEMPTIONS: Redemption[] = [];
export const DEFAULT_CASH_BOOK: CashBookEntry[] = [];
export const DEFAULT_DEBTS: CustomerDebt[] = [];
export const DEFAULT_PROFITS: ProfitEntry[] = [];

// Storage Keys
const STORAGE_PREFIX = 'scs_stamp_v2_';
const KEYS = {
  SETTINGS: `${STORAGE_PREFIX}settings`,
  CATEGORIES: `${STORAGE_PREFIX}categories`,
  CUSTOMERS: `${STORAGE_PREFIX}customers`,
  TRANSACTIONS: `${STORAGE_PREFIX}transactions`,
  LEDGERS: `${STORAGE_PREFIX}ledgers`,
  REWARDS: `${STORAGE_PREFIX}rewards`,
  REDEMPTIONS: `${STORAGE_PREFIX}redemptions`,
  CASH_BOOK: `${STORAGE_PREFIX}cash_book`,
  DEBTS: `${STORAGE_PREFIX}debts`,
  PROFITS: `${STORAGE_PREFIX}profits`,
};

export interface AppData {
  settings: StoreSettings;
  categories: TransactionCategory[];
  customers: Customer[];
  transactions: Transaction[];
  ledgers: StampLedger[];
  rewards: Reward[];
  redemptions: Redemption[];
  cashBook: CashBookEntry[];
  debts: CustomerDebt[];
  profits: ProfitEntry[];
}

export function loadAppData(): AppData {
  if (typeof window === 'undefined') {
    return {
      settings: DEFAULT_SETTINGS,
      categories: DEFAULT_CATEGORIES,
      customers: DEFAULT_CUSTOMERS,
      transactions: DEFAULT_TRANSACTIONS,
      ledgers: DEFAULT_LEDGERS,
      rewards: DEFAULT_REWARDS,
      redemptions: DEFAULT_REDEMPTIONS,
      cashBook: DEFAULT_CASH_BOOK,
      debts: DEFAULT_DEBTS,
      profits: DEFAULT_PROFITS,
    };
  }

  try {
    const rawSettings = localStorage.getItem(KEYS.SETTINGS);
    const rawCategories = localStorage.getItem(KEYS.CATEGORIES);
    const rawCustomers = localStorage.getItem(KEYS.CUSTOMERS);
    const rawTransactions = localStorage.getItem(KEYS.TRANSACTIONS);
    const rawLedgers = localStorage.getItem(KEYS.LEDGERS);
    const rawRewards = localStorage.getItem(KEYS.REWARDS);
    const rawRedemptions = localStorage.getItem(KEYS.REDEMPTIONS);
    const rawCashBook = localStorage.getItem(KEYS.CASH_BOOK);
    const rawDebts = localStorage.getItem(KEYS.DEBTS);
    const rawProfits = localStorage.getItem(KEYS.PROFITS);

    let settings: StoreSettings = rawSettings ? JSON.parse(rawSettings) : DEFAULT_SETTINGS;

    // Check query params (?sheetUrl=... or ?sheetsUrl=...) to auto-configure device
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const qUrl = params.get('sheetsUrl') || params.get('sheetUrl');
        if (qUrl && qUrl.startsWith('https://script.google.com/')) {
          settings = { ...settings, googleSheetsScriptUrl: qUrl };
          localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
        } else if (!settings.googleSheetsScriptUrl && DEFAULT_SHEETS_URL) {
          settings = { ...settings, googleSheetsScriptUrl: DEFAULT_SHEETS_URL };
        }
      } catch (e) {
        // ignore url parsing error
      }
    }

    const parsedCustomers: Customer[] = rawCustomers ? JSON.parse(rawCustomers) : DEFAULT_CUSTOMERS;
    const parsedTransactions: Transaction[] = rawTransactions ? JSON.parse(rawTransactions) : DEFAULT_TRANSACTIONS;
    const parsedLedgers: StampLedger[] = rawLedgers ? JSON.parse(rawLedgers) : DEFAULT_LEDGERS;
    const parsedRedemptions: Redemption[] = rawRedemptions ? JSON.parse(rawRedemptions) : DEFAULT_REDEMPTIONS;

    // Normalize customer IDs to customerCode so local storage & Google Sheets IDs always match
    const idMap: Record<string, string> = {};
    const nameMap: Record<string, string> = {};

    const normalizedCustomers = parsedCustomers.map(c => {
      const canonicalId = c.customerCode || c.id;
      idMap[c.id] = canonicalId;
      idMap[c.customerCode] = canonicalId;
      if (c.name) nameMap[c.name.toLowerCase().trim()] = canonicalId;
      const cleanedPhone = sanitizePhone(c.phone);
      return {
        ...c,
        id: canonicalId,
        customerCode: canonicalId,
        phone: cleanedPhone || undefined,
      };
    });

    const normalizedTransactions = parsedTransactions.map(t => {
      const mappedId = idMap[t.customerId] || (t.customerName ? nameMap[t.customerName.toLowerCase().trim()] : undefined) || t.customerId;
      return {
        ...t,
        customerId: mappedId,
      };
    });

    let normalizedLedgers = parsedLedgers.map(l => ({
      ...l,
      customerId: idMap[l.customerId] || l.customerId,
    }));

    // Ensure every confirmed transaction has a corresponding earn ledger entry
    normalizedTransactions.forEach(t => {
      if (t.status === 'confirmed' && t.stampEarned > 0) {
        const hasLedger = normalizedLedgers.some(
          l => l.transactionId === t.id || l.id === `ldg-${t.transactionCode}`
        );
        if (!hasLedger) {
          normalizedLedgers.push({
            id: `ldg-${t.transactionCode}`,
            customerId: t.customerId,
            transactionId: t.id,
            type: 'earn',
            amount: t.stampEarned,
            balanceAfter: 0,
            description: `Stempel transaksi ${t.transactionCode}`,
            createdBy: t.createdBy || 'Admin SCS',
            createdAt: t.createdAt,
          });
        }
      }
    });

    const normalizedRedemptions = parsedRedemptions.map(r => ({
      ...r,
      customerId: idMap[r.customerId] || (r.customerName ? nameMap[r.customerName.toLowerCase().trim()] : undefined) || r.customerId,
    }));

    const parsedCategories: TransactionCategory[] = rawCategories ? JSON.parse(rawCategories) : DEFAULT_CATEGORIES;
    // Ensure cat-10 (Lainnya) exists in categories
    if (!parsedCategories.some(c => c.name.toLowerCase().trim() === 'lainnya')) {
      parsedCategories.push({ id: 'cat-10', name: 'Lainnya', status: 'active' });
    }

    const parsedCashBook: CashBookEntry[] = rawCashBook ? JSON.parse(rawCashBook) : DEFAULT_CASH_BOOK;
    const parsedDebts: CustomerDebt[] = rawDebts ? JSON.parse(rawDebts) : DEFAULT_DEBTS;
    const parsedProfits: ProfitEntry[] = rawProfits ? JSON.parse(rawProfits) : DEFAULT_PROFITS;

    const normalizedDebts: CustomerDebt[] = parsedDebts.map(d => ({
      ...d,
      customerId:
        idMap[d.customerId] ||
        (d.customerName ? nameMap[d.customerName.toLowerCase().trim()] : undefined) ||
        d.customerId,
    }));

    // Migrate any legacy unpaid hutang transactions into normalizedDebts
    const finalTransactions: Transaction[] = [];
    normalizedTransactions.forEach(t => {
      const isLegacyUnpaid =
        t.status === 'confirmed' &&
        (t.paymentStatus === 'unpaid' || (t.paymentMethod === 'hutang' && t.paymentStatus !== 'paid'));
      if (isLegacyUnpaid) {
        const alreadyMigrated = normalizedDebts.some(
          d => d.id === `htg-mig-${t.transactionCode}` || d.debtCode === t.transactionCode
        );
        if (!alreadyMigrated) {
          normalizedDebts.push({
            id: `htg-mig-${t.transactionCode}`,
            debtCode: t.transactionCode,
            customerId: t.customerId,
            customerName: t.customerName,
            categoryId: t.categoryId || 'cat-10',
            categoryName: t.categoryName || 'Transaksi Toko',
            amount: t.amount,
            pendingStamps: 0,
            description: t.description || t.categoryName || 'Transaksi Toko',
            status: 'unpaid',
            createdBy: t.createdBy || 'Admin SCS',
            createdAt: t.createdAt,
          });
        }
      } else {
        finalTransactions.push(t);
      }
    });

    return {
      settings,
      categories: parsedCategories,
      customers: normalizedCustomers,
      transactions: finalTransactions,
      ledgers: normalizedLedgers,
      rewards: rawRewards ? JSON.parse(rawRewards) : DEFAULT_REWARDS,
      redemptions: normalizedRedemptions,
      cashBook: parsedCashBook,
      debts: normalizedDebts,
      profits: parsedProfits,
    };
  } catch (err) {
    console.error('Failed to parse stored app data:', err);
    return {
      settings: DEFAULT_SETTINGS,
      categories: DEFAULT_CATEGORIES,
      customers: DEFAULT_CUSTOMERS,
      transactions: DEFAULT_TRANSACTIONS,
      ledgers: DEFAULT_LEDGERS,
      rewards: DEFAULT_REWARDS,
      redemptions: DEFAULT_REDEMPTIONS,
      cashBook: DEFAULT_CASH_BOOK,
      debts: DEFAULT_DEBTS,
      profits: DEFAULT_PROFITS,
    };
  }
}

export function saveAppData(data: Partial<AppData>) {
  if (typeof window === 'undefined') return;
  try {
    if (data.settings) localStorage.setItem(KEYS.SETTINGS, JSON.stringify(data.settings));
    if (data.categories) localStorage.setItem(KEYS.CATEGORIES, JSON.stringify(data.categories));
    if (data.customers) localStorage.setItem(KEYS.CUSTOMERS, JSON.stringify(data.customers));
    if (data.transactions) localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(data.transactions));
    if (data.ledgers) localStorage.setItem(KEYS.LEDGERS, JSON.stringify(data.ledgers));
    if (data.rewards) localStorage.setItem(KEYS.REWARDS, JSON.stringify(data.rewards));
    if (data.redemptions) localStorage.setItem(KEYS.REDEMPTIONS, JSON.stringify(data.redemptions));
    if (data.cashBook) localStorage.setItem(KEYS.CASH_BOOK, JSON.stringify(data.cashBook));
    if (data.debts) localStorage.setItem(KEYS.DEBTS, JSON.stringify(data.debts));
    if (data.profits) localStorage.setItem(KEYS.PROFITS, JSON.stringify(data.profits));
  } catch (err) {
    console.error('Failed to persist app data:', err);
  }
}

export function resetAllData(): AppData {
  const initialData: AppData = {
    settings: DEFAULT_SETTINGS,
    categories: DEFAULT_CATEGORIES,
    customers: DEFAULT_CUSTOMERS,
    transactions: DEFAULT_TRANSACTIONS,
    ledgers: DEFAULT_LEDGERS,
    rewards: DEFAULT_REWARDS,
    redemptions: DEFAULT_REDEMPTIONS,
    cashBook: DEFAULT_CASH_BOOK,
    debts: DEFAULT_DEBTS,
    profits: DEFAULT_PROFITS,
  };
  saveAppData(initialData);
  return initialData;
}

// Business Rules & Calculations:
// 1. Kategori 'Lainnya': Berlaku kelipatan (misal Rp45.000 / Rp20.000 = 2 stempel)
// 2. Kategori lainnya (Pulsa, Token, Transfer, dll): Min Rp20.000 = 1 stempel (tidak berlaku kelipatan)
export function calculateStampsFromAmount(
  amount: number,
  threshold: number = 20000,
  categoryIdentifier?: string
): number {
  if (!amount || amount < threshold) return 0;
  
  const isLainnya = categoryIdentifier && (
    categoryIdentifier.toLowerCase().trim() === 'lainnya' ||
    categoryIdentifier.toLowerCase().trim() === 'cat-10'
  );

  if (isLainnya) {
    return Math.floor(amount / threshold);
  }

  // Kategori transaksi standar: 1 transaksi = 1 stempel jika >= threshold
  return 1;
}

export function getCustomerStampBalance(
  customerId: string,
  ledgers: StampLedger[],
  customerCode?: string,
  customerName?: string
): number {
  return ledgers
    .filter(l => {
      if (l.customerId === customerId) return true;
      if (customerCode && l.customerId === customerCode) return true;
      return false;
    })
    .reduce((sum, item) => sum + item.amount, 0);
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatDate(isoString: string): string {
  if (!isoString) return '-';
  try {
    const d = new Date(isoString);
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return isoString;
  }
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
}

export function generateQrToken(name: string): string {
  const clean = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  const rand = Math.random().toString(36).substring(2, 10);
  return `scs_${clean}_${rand}`;
}

/**
 * Cleans phone numbers and strips Google Sheets formula errors (#ERROR!, #VALUE!, "-", etc.)
 */
export function sanitizePhone(phone?: string | null): string {
  if (!phone) return '';
  let str = String(phone).trim();
  // Remove leading apostrophe if present from Google Sheets plain text prefix
  if (str.startsWith("'")) {
    str = str.substring(1).trim();
  }
  const upper = str.toUpperCase();
  if (
    !str ||
    str === '-' ||
    str === '=' ||
    str === '+' ||
    upper.startsWith('#') ||
    upper.includes('ERROR') ||
    upper === 'NAN' ||
    upper === 'UNDEFINED' ||
    upper === 'NULL'
  ) {
    return '';
  }
  // Convert +62 prefix to 0 so Google Sheets never interprets + as formula
  if (str.startsWith('+62')) {
    str = '0' + str.substring(3).trim();
  } else if (str.startsWith('628')) {
    str = '0' + str.substring(2).trim();
  } else if (str.startsWith('8') && /^\d+$/.test(str) && str.length >= 9) {
    // Restore leading 0 if Google Sheets stripped it from numeric cell
    str = '0' + str;
  }
  // Keep only digits (remove spaces/dashes so Sheets never parses subtraction)
  const digitsOnly = str.replace(/[^0-9]/g, '');
  return digitsOnly;
}

