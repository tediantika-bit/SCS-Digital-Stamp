/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Stamp,
  Users,
  ShoppingBag,
  Gift,
  BarChart3,
  Settings,
  PlusCircle,
  Plus,
  Lock,
  LogOut,
  ExternalLink,
  Smartphone,
  Store,
  RefreshCw,
  BookOpen,
  Clock,
  TrendingUp,
} from 'lucide-react';

import {
  Customer,
  Transaction,
  StampLedger,
  Reward,
  Redemption,
  TransactionCategory,
  StoreSettings,
  CashBookEntry,
  CashBookEntryType,
  CustomerDebt,
  ProfitEntry,
} from './types';
import {
  loadAppData,
  saveAppData,
  resetAllData,
  getCustomerStampBalance,
  generateId,
  sanitizePhone,
} from './utils/storage';
import { sound } from './utils/audio';
import {
  sendTransactionToGoogleSheets,
  sendCustomerToGoogleSheets,
  deleteCustomerFromGoogleSheets,
  sendRedemptionToGoogleSheets,
  sendSettingsToGoogleSheets,
  sendCashEntryToGoogleSheets,
  deleteCashEntryFromGoogleSheets,
  sendDebtToGoogleSheets,
  sendDebtSettlementToGoogleSheets,
  sendDebtCancellationToGoogleSheets,
  sendProfitEntryToGoogleSheets,
  updateProfitEntryInGoogleSheets,
  deleteProfitEntryFromGoogleSheets,
  fetchDataFromGoogleSheets,
} from './utils/googleSheets';

const DELETED_CUSTOMERS_KEY = 'scs_deleted_customer_codes_v1';

function getDeletedCustomerCodes(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(DELETED_CUSTOMERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map((x: unknown) => String(x))) : new Set();
  } catch {
    return new Set();
  }
}

function addDeletedCustomerCode(code: string): void {
  if (typeof window === 'undefined' || !code) return;
  const set = getDeletedCustomerCodes();
  set.add(code);
  try {
    localStorage.setItem(DELETED_CUSTOMERS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

function removeDeletedCustomerCode(code: string): void {
  if (typeof window === 'undefined' || !code) return;
  const set = getDeletedCustomerCodes();
  if (set.delete(code)) {
    try {
      localStorage.setItem(DELETED_CUSTOMERS_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // ignore storage errors
    }
  }
}

// Views
import { DashboardView } from './views/DashboardView';
import { CustomersView } from './views/CustomersView';
import { TransactionInputView } from './views/TransactionInputView';
import { TransactionsView } from './views/TransactionsView';
import { RewardsView } from './views/RewardsView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { BukuKasView } from './views/BukuKasView';
import { HutangView } from './views/HutangView';
import { ProfitView } from './views/ProfitView';
import { PublicCardView } from './views/PublicCardView';
import { LoginModal } from './views/LoginModal';

// Components
import { TransactionModal } from './components/TransactionModal';
import { CustomerModal } from './components/CustomerModal';
import { RedemptionModal } from './components/RedemptionModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

type AdminTab =
  | 'dashboard'
  | 'cashier'
  | 'customers'
  | 'debts'
  | 'transactions'
  | 'cashbook'
  | 'profit'
  | 'rewards'
  | 'reports'
  | 'settings';

export default function App() {
  // App data state
  const [data, setData] = useState(() => loadAppData());
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');

  // Authentication
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('scs_admin_auth') === 'true';
    }
    return true;
  });

  // Public card view routing
  const [publicQrToken, setPublicQrToken] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash;
      if (hash.startsWith('#card=')) {
        return hash.replace('#card=', '');
      }
    }
    return null;
  });

  // Selected customer for modal or inspection
  const [inspectCustomer, setInspectCustomer] = useState<Customer | null>(null);

  // Modals state
  const [isTrxModalOpen, setIsTrxModalOpen] = useState(false);
  const [trxCustomer, setTrxCustomer] = useState<Customer | null>(null);

  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [isRedemptionModalOpen, setIsRedemptionModalOpen] = useState(false);
  const [redemptionCustomer, setRedemptionCustomer] = useState<Customer | null>(null);

  // Listen to hash changes for public card links
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      if (hash.startsWith('#card=')) {
        setPublicQrToken(hash.replace('#card=', ''));
      } else {
        setPublicQrToken(null);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Sync auth state to localStorage
  const handleLoginSuccess = () => {
    setIsAuthenticated(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('scs_admin_auth', 'true');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('scs_admin_auth');
    }
  };

  // Google Sheets Auto-Pull on Mount & Manual Pull for Cross-Device Sync
  const [isPullingSheets, setIsPullingSheets] = useState(false);
  const [pullMessage, setPullMessage] = useState<string | null>(null);

  const handlePullFromSheets = async (showNotification = true): Promise<boolean> => {
    const url = data.settings.googleSheetsScriptUrl;
    if (!url) {
      if (showNotification) {
        setPullMessage('URL Google Apps Script belum diisi di Pengaturan.');
        setTimeout(() => setPullMessage(null), 4000);
      }
      return false;
    }

    setIsPullingSheets(true);
    try {
      const res = await fetchDataFromGoogleSheets(url);
      if (res.success && res.data) {
        const pulled = res.data;
        setData(prev => {
          // If remote sheets returned completely empty while local has data, keep local data safe
          if (
            pulled.customers.length === 0 &&
            pulled.transactions.length === 0 &&
            (pulled.debts || []).length === 0 &&
            (prev.customers.length > 0 || prev.transactions.length > 0 || prev.debts.length > 0)
          ) {
            return prev;
          }

          // Merge customers by customerCode / id (remote + local unsynced, excluding deleted tombstones)
          const deletedCodes = getDeletedCustomerCodes();
          const customerMap = new Map<string, Customer>();
          prev.customers.forEach(c => {
            const key = c.customerCode || c.id;
            if (deletedCodes.has(key) || deletedCodes.has(c.id)) return;
            const cleanP = sanitizePhone(c.phone);
            customerMap.set(key, { ...c, id: key, customerCode: key, phone: cleanP || undefined });
          });
          pulled.customers.forEach(c => {
            const key = c.customerCode || c.id;
            if (deletedCodes.has(key) || deletedCodes.has(c.id)) return;
            const existing = customerMap.get(key);
            const cleanRemoteP = sanitizePhone(c.phone);
            const cleanExistingP = sanitizePhone(existing?.phone);
            customerMap.set(key, {
              ...existing,
              ...c,
              id: key,
              customerCode: key,
              phone: cleanRemoteP || cleanExistingP || undefined,
              qrToken: c.qrToken && c.qrToken !== key ? c.qrToken : existing?.qrToken || c.qrToken,
            });
          });
          const mergedCustomers = Array.from(customerMap.values());

          // Helper to map any customerId to canonical customerCode
          const resolveCustId = (rawId: string, rawName?: string): string => {
            const foundById = mergedCustomers.find(
              c => c.id === rawId || c.customerCode === rawId
            );
            if (foundById) return foundById.id;
            if (rawName) {
              const foundByName = mergedCustomers.find(
                c => c.name.toLowerCase().trim() === rawName.toLowerCase().trim()
              );
              if (foundByName) return foundByName.id;
            }
            return rawId;
          };

          // Merge debts by debtCode
          const debtMap = new Map<string, CustomerDebt>();
          prev.debts.forEach(d => {
            const cid = resolveCustId(d.customerId, d.customerName);
            debtMap.set(d.debtCode, { ...d, customerId: cid });
          });
          (pulled.debts || []).forEach(d => {
            const cid = resolveCustId(d.customerId, d.customerName);
            const existing = debtMap.get(d.debtCode);
            debtMap.set(d.debtCode, {
              ...existing,
              ...d,
              id: existing?.id || d.id,
              customerId: cid,
            });
          });

          // Merge transactions by transactionCode & migrate any legacy unpaid hutang rows into debts
          const trxMap = new Map<string, Transaction>();
          const handleLegacyOrTrx = (t: Transaction, isRemote: boolean) => {
            const cid = resolveCustId(t.customerId, t.customerName);
            const isLegacyUnpaid =
              t.status === 'confirmed' &&
              (t.paymentStatus === 'unpaid' || (t.paymentMethod === 'hutang' && t.paymentStatus !== 'paid'));
            if (isLegacyUnpaid) {
              if (!debtMap.has(t.transactionCode)) {
                debtMap.set(t.transactionCode, {
                  id: `htg-mig-${t.transactionCode}`,
                  debtCode: t.transactionCode,
                  customerId: cid,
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
              return;
            }
            const existing = isRemote ? trxMap.get(t.transactionCode) : undefined;
            trxMap.set(t.transactionCode, {
              ...existing,
              ...t,
              id: existing?.id || t.id,
              customerId: cid,
            });
          };

          prev.transactions.forEach(t => handleLegacyOrTrx(t, false));
          pulled.transactions.forEach(t => handleLegacyOrTrx(t, true));

          const mergedTransactions = Array.from(trxMap.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          const mergedDebts = Array.from(debtMap.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );

          // Merge redemptions by redemptionCode
          const rdmMap = new Map<string, Redemption>();
          prev.redemptions.forEach(r => {
            const cid = resolveCustId(r.customerId, r.customerName);
            rdmMap.set(r.redemptionCode, { ...r, customerId: cid });
          });
          pulled.redemptions.forEach(r => {
            const cid = resolveCustId(r.customerId, r.customerName);
            const existing = rdmMap.get(r.redemptionCode);
            rdmMap.set(r.redemptionCode, {
              ...existing,
              ...r,
              id: existing?.id || r.id,
              customerId: cid,
            });
          });
          const mergedRedemptions = Array.from(rdmMap.values()).sort(
            (a, b) => new Date(b.redeemedAt).getTime() - new Date(a.redeemedAt).getTime()
          );

          // Rebuild complete & accurate ledgers from all confirmed transactions & redemptions
          const rebuiltLedgers: StampLedger[] = [];
          mergedTransactions
            .filter(t => t.status !== 'cancelled' && t.stampEarned > 0)
            .forEach(t => {
              rebuiltLedgers.push({
                id: `ldg-${t.transactionCode}`,
                customerId: t.customerId,
                transactionId: t.id,
                type: 'earn',
                amount: t.stampEarned,
                balanceAfter: 0,
                description: `Stempel transaksi ${t.transactionCode}`,
                createdBy: t.createdBy || 'Admin SCS',
                createdAt: t.settledAt || t.createdAt,
              });
            });

          mergedRedemptions
            .filter(r => r.status === 'completed')
            .forEach(r => {
              rebuiltLedgers.push({
                id: `ldg-rdm-${r.redemptionCode}`,
                customerId: r.customerId,
                redemptionId: r.id,
                type: 'redeem',
                amount: -r.stampsUsed,
                balanceAfter: 0,
                description: `Penukaran hadiah ${r.rewardName}`,
                createdBy: r.redeemedBy || 'Admin SCS',
                createdAt: r.redeemedAt,
              });
            });

          // Preserve any sync adjustment ledgers from Sheets if Sheet Pelanggan had extra balance
          pulled.ledgers
            .filter(l => l.id.startsWith('ldg-sync-'))
            .forEach(syncL => {
              const cid = resolveCustId(syncL.customerId);
              const currentCalc = rebuiltLedgers
                .filter(l => l.customerId === cid)
                .reduce((s, i) => s + i.amount, 0);
              if (syncL.balanceAfter > currentCalc) {
                rebuiltLedgers.push({
                  ...syncL,
                  customerId: cid,
                  amount: syncL.balanceAfter - currentCalc,
                });
              }
            });

          // Compute chronological balanceAfter per customer
          mergedCustomers.forEach(c => {
            let running = 0;
            rebuiltLedgers
              .filter(l => l.customerId === c.id)
              .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
              .forEach(l => {
                running += l.amount;
                l.balanceAfter = running;
              });
          });

          const mergedSettings: StoreSettings = {
            ...prev.settings,
            ...(pulled.settings || {}),
            googleSheetsLastSync: new Date().toISOString(),
          };

          const updatedRewards = prev.rewards.map((rew, idx) =>
            idx === 0
              ? {
                  ...rew,
                  name: mergedSettings.defaultRewardName || rew.name,
                  requiredStamps: mergedSettings.rewardRequiredStamps || rew.requiredStamps,
                }
              : rew
          );

          // Merge cashBook entries by entryCode (keep local unsynced entries)
          const cashMap = new Map<string, CashBookEntry>();
          prev.cashBook.forEach(b => {
            cashMap.set(b.entryCode, b);
          });
          (pulled.cashBook || []).forEach(b => {
            const existing = cashMap.get(b.entryCode);
            cashMap.set(b.entryCode, {
              ...existing,
              ...b,
              id: existing?.id || b.id,
            });
          });
          const mergedCashBook = Array.from(cashMap.values()).sort(
            (a, b) => new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime()
          );

          // Merge profit entries by entryCode (keep local unsynced entries)
          const profitMap = new Map<string, ProfitEntry>();
          (prev.profits || []).forEach(p => {
            profitMap.set(p.entryCode, p);
          });
          (pulled.profits || []).forEach(p => {
            const existing = profitMap.get(p.entryCode);
            profitMap.set(p.entryCode, {
              ...existing,
              ...p,
              id: existing?.id || p.id,
            });
          });
          const mergedProfits = Array.from(profitMap.values()).sort((a, b) => {
            const diff = a.date.localeCompare(b.date);
            if (diff !== 0) return diff;
            return a.createdAt.localeCompare(b.createdAt);
          });

          const next = {
            ...prev,
            customers: mergedCustomers,
            transactions: mergedTransactions,
            ledgers: rebuiltLedgers,
            redemptions: mergedRedemptions,
            cashBook: mergedCashBook,
            debts: mergedDebts,
            profits: mergedProfits,
            rewards: updatedRewards,
            settings: mergedSettings,
          };
          saveAppData(next);
          return next;
        });
        if (showNotification) {
          setPullMessage(res.message);
          setTimeout(() => setPullMessage(null), 4000);
        }
        return true;
      } else {
        if (showNotification) {
          setPullMessage(res.message);
          setTimeout(() => setPullMessage(null), 5000);
        }
        return false;
      }
    } catch (e: any) {
      if (showNotification) {
        setPullMessage('Gagal mengambil data dari Google Spreadsheet');
        setTimeout(() => setPullMessage(null), 4000);
      }
      return false;
    } finally {
      setIsPullingSheets(false);
    }
  };

  // Auto-pull on app load if script url is present
  useEffect(() => {
    if (data.settings.googleSheetsScriptUrl) {
      handlePullFromSheets(false);
    }
  }, []);

  // Transaction Handler (Cash & QRIS only — Hutang managed separately in HutangView)
  const handleAddTransaction = (trxInput: {
    customerId: string;
    customerName: string;
    categoryId: string;
    categoryName: string;
    amount: number;
    stampEarned: number;
    paymentMethod?: 'cash' | 'qris';
    description: string;
  }) => {
    const nowIso = new Date().toISOString();
    const dateCode = nowIso.slice(0, 10).replace(/-/g, '');
    const trxPrefix = `TRX-${dateCode}-`;
    const maxTrxSeq = data.transactions
      .filter(t => t.transactionCode.startsWith(trxPrefix))
      .reduce((max, t) => Math.max(max, parseInt(t.transactionCode.replace(trxPrefix, ''), 10) || 0), 0);
    const countSeq = String(Math.max(data.transactions.length, maxTrxSeq) + 1).padStart(3, '0');
    const payMethod: 'cash' | 'qris' = trxInput.paymentMethod === 'qris' ? 'qris' : 'cash';

    const newTransaction: Transaction = {
      id: generateId('trx'),
      transactionCode: `${trxPrefix}${countSeq}`,
      customerId: trxInput.customerId,
      customerName: trxInput.customerName,
      categoryId: trxInput.categoryId,
      categoryName: trxInput.categoryName,
      amount: trxInput.amount,
      stampEarned: trxInput.stampEarned,
      paymentMethod: payMethod,
      paymentStatus: 'paid',
      status: 'confirmed',
      description: trxInput.description,
      createdBy: 'Admin SCS',
      createdAt: nowIso,
    };

    const curBal = getCustomerStampBalance(trxInput.customerId, data.ledgers);
    const newBal = curBal + trxInput.stampEarned;

    const newLedger: StampLedger | null =
      trxInput.stampEarned > 0
        ? {
            id: generateId('ldg'),
            customerId: trxInput.customerId,
            transactionId: newTransaction.id,
            type: 'earn',
            amount: trxInput.stampEarned,
            balanceAfter: newBal,
            description: `Stempel transaksi ${trxInput.categoryName} (${new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(trxInput.amount)})`,
            createdBy: 'Admin SCS',
            createdAt: nowIso,
          }
        : null;

    const nextTransactions = [newTransaction, ...data.transactions];
    const nextLedgers = newLedger ? [newLedger, ...data.ledgers] : data.ledgers;

    setData(prev => {
      const next = {
        ...prev,
        transactions: nextTransactions,
        ledgers: nextLedgers,
      };
      saveAppData(next);
      return next;
    });

    // Background sync to Google Spreadsheet if configured
    if (data.settings.googleSheetsScriptUrl) {
      sendTransactionToGoogleSheets(data.settings.googleSheetsScriptUrl, newTransaction, newBal);
    }

    return newTransaction;
  };

  // Dedicated Member Debt Handlers (Catat Hutang, Pelunasan Lunas, Batal — tanpa stempel)
  const handleAddDebt = (input: {
    customerId: string;
    customerName: string;
    categoryId: string;
    categoryName: string;
    amount: number;
    description: string;
  }): CustomerDebt => {
    const nowIso = new Date().toISOString();
    const dateCode = nowIso.slice(0, 10).replace(/-/g, '');
    const htgPrefix = `HTG-${dateCode}-`;
    const maxSeq = data.debts
      .filter(d => d.debtCode.startsWith(htgPrefix))
      .reduce((max, d) => Math.max(max, parseInt(d.debtCode.replace(htgPrefix, ''), 10) || 0), 0);
    const seq = String(maxSeq + 1).padStart(3, '0');

    const newDebt: CustomerDebt = {
      id: generateId('htg'),
      debtCode: `${htgPrefix}${seq}`,
      customerId: input.customerId,
      customerName: input.customerName,
      categoryId: input.categoryId,
      categoryName: input.categoryName,
      amount: input.amount,
      pendingStamps: 0,
      description: input.description,
      status: 'unpaid',
      createdBy: 'Admin SCS',
      createdAt: nowIso,
    };

    const nextDebts = [newDebt, ...data.debts];
    setData(prev => {
      const next = { ...prev, debts: nextDebts };
      saveAppData(next);
      return next;
    });

    if (data.settings.googleSheetsScriptUrl) {
      sendDebtToGoogleSheets(data.settings.googleSheetsScriptUrl, newDebt);
    }

    return newDebt;
  };

  const handleSettleDebt = (
    debtId: string,
    settledMethod: 'cash' | 'qris'
  ): CustomerDebt | undefined => {
    const target = data.debts.find(d => d.id === debtId && d.status === 'unpaid');
    if (!target) return undefined;

    const nowIso = new Date().toISOString();

    const updatedDebt: CustomerDebt = {
      ...target,
      pendingStamps: 0,
      status: 'paid',
      settledAt: nowIso,
      settledMethod,
    };

    const nextDebts = data.debts.map(d => (d.id === debtId ? updatedDebt : d));

    setData(prev => {
      const next = {
        ...prev,
        debts: nextDebts,
      };
      saveAppData(next);
      return next;
    });

    if (data.settings.googleSheetsScriptUrl) {
      sendDebtSettlementToGoogleSheets(
        data.settings.googleSheetsScriptUrl,
        target.debtCode,
        nowIso,
        settledMethod
      );
    }

    return updatedDebt;
  };

  const handleCancelDebt = (debtId: string) => {
    const target = data.debts.find(d => d.id === debtId && d.status === 'unpaid');
    if (!target) return;

    const nextDebts = data.debts.map(d =>
      d.id === debtId ? { ...d, status: 'cancelled' as const } : d
    );

    setData(prev => {
      const next = { ...prev, debts: nextDebts };
      saveAppData(next);
      return next;
    });

    if (data.settings.googleSheetsScriptUrl) {
      sendDebtCancellationToGoogleSheets(data.settings.googleSheetsScriptUrl, target.debtCode);
    }
  };

  // Manual Buku Kas Umum Entry Handlers
  const handleAddCashEntry = (input: {
    type: CashBookEntryType;
    category: string;
    description: string;
    amount: number;
    date: string;
  }) => {
    const nowIso = new Date().toISOString();
    const datePart = (input.date || nowIso).slice(0, 10).replace(/-/g, '');
    const bkuPrefix = `BKU-${datePart}-`;
    const maxSeq = data.cashBook
      .filter(e => e.entryCode.startsWith(bkuPrefix))
      .reduce((max, e) => Math.max(max, parseInt(e.entryCode.replace(bkuPrefix, ''), 10) || 0), 0);
    const seq = String(maxSeq + 1).padStart(3, '0');

    const newEntry: CashBookEntry = {
      id: generateId('bku'),
      entryCode: `${bkuPrefix}${seq}`,
      date: input.date || nowIso,
      type: input.type,
      category: input.category,
      description: input.description,
      amount: input.amount,
      createdBy: 'Admin SCS',
      createdAt: nowIso,
    };

    setData(prev => {
      const next = { ...prev, cashBook: [newEntry, ...prev.cashBook] };
      saveAppData(next);
      return next;
    });

    if (data.settings.googleSheetsScriptUrl) {
      sendCashEntryToGoogleSheets(data.settings.googleSheetsScriptUrl, newEntry);
    }
  };

  const handleDeleteCashEntry = (entryId: string) => {
    const target = data.cashBook.find(e => e.id === entryId);
    if (!target) return;

    setData(prev => {
      const next = { ...prev, cashBook: prev.cashBook.filter(e => e.id !== entryId) };
      saveAppData(next);
      return next;
    });

    if (data.settings.googleSheetsScriptUrl) {
      deleteCashEntryFromGoogleSheets(data.settings.googleSheetsScriptUrl, target.entryCode);
    }
  };

  // Catatan Laba Produk Handlers
  const handleAddProfitEntry = (input: {
    date: string;
    productName: string;
    costPrice: number;
    sellPrice: number;
  }) => {
    const nowIso = new Date().toISOString();
    const dateKey = (input.date || nowIso.slice(0, 10)).slice(0, 10);
    const datePart = dateKey.replace(/-/g, '');
    const lbaPrefix = `LBA-${datePart}-`;
    const maxSeq = (data.profits || [])
      .filter(p => p.entryCode.startsWith(lbaPrefix))
      .reduce((max, p) => Math.max(max, parseInt(p.entryCode.replace(lbaPrefix, ''), 10) || 0), 0);
    const seq = String(maxSeq + 1).padStart(3, '0');

    const newEntry: ProfitEntry = {
      id: generateId('lba'),
      entryCode: `${lbaPrefix}${seq}`,
      date: dateKey,
      productName: input.productName,
      costPrice: input.costPrice,
      sellPrice: input.sellPrice,
      profit: input.sellPrice - input.costPrice,
      createdBy: 'Admin SCS',
      createdAt: nowIso,
    };

    setData(prev => {
      const next = { ...prev, profits: [...(prev.profits || []), newEntry] };
      saveAppData(next);
      return next;
    });

    if (data.settings.googleSheetsScriptUrl) {
      sendProfitEntryToGoogleSheets(data.settings.googleSheetsScriptUrl, newEntry);
    }
  };

  const handleUpdateProfitEntry = (updatedEntry: ProfitEntry) => {
    const normalized: ProfitEntry = {
      ...updatedEntry,
      profit: updatedEntry.sellPrice - updatedEntry.costPrice,
    };

    setData(prev => {
      const next = {
        ...prev,
        profits: (prev.profits || []).map(p => (p.id === normalized.id ? normalized : p)),
      };
      saveAppData(next);
      return next;
    });

    if (data.settings.googleSheetsScriptUrl) {
      updateProfitEntryInGoogleSheets(data.settings.googleSheetsScriptUrl, normalized);
    }
  };

  const handleDeleteProfitEntry = (entryId: string) => {
    const target = (data.profits || []).find(p => p.id === entryId);
    if (!target) return;

    setData(prev => {
      const next = {
        ...prev,
        profits: (prev.profits || []).filter(p => p.id !== entryId),
      };
      saveAppData(next);
      return next;
    });

    if (data.settings.googleSheetsScriptUrl) {
      deleteProfitEntryFromGoogleSheets(data.settings.googleSheetsScriptUrl, target.entryCode);
    }
  };

  // Transaction Cancellation (with stamp reversal — Buku Kas is independent)
  const handleCancelTransaction = (transactionId: string, reason: string) => {
    const target = data.transactions.find(t => t.id === transactionId);
    if (!target || target.status === 'cancelled') return;

    const nowIso = new Date().toISOString();
    const curBal = getCustomerStampBalance(target.customerId, data.ledgers);
    const newBal = Math.max(0, curBal - target.stampEarned);

    const reversalLedger: StampLedger | null =
      target.stampEarned > 0
        ? {
            id: generateId('ldg-rev'),
            customerId: target.customerId,
            transactionId: target.id,
            type: 'reversal',
            amount: -target.stampEarned,
            balanceAfter: newBal,
            description: `Pembalikan stempel transaksi ${target.transactionCode} (${reason})`,
            createdBy: 'Admin SCS',
            createdAt: nowIso,
          }
        : null;

    const updatedTransactions = data.transactions.map(t =>
      t.id === transactionId ? ({ ...t, status: 'cancelled' as const } as Transaction) : t
    );
    const updatedLedgers = reversalLedger ? [reversalLedger, ...data.ledgers] : data.ledgers;

    setData(prev => {
      const next = {
        ...prev,
        transactions: updatedTransactions,
        ledgers: updatedLedgers,
      };
      saveAppData(next);
      return next;
    });
  };

  // Redemption Handler (deducts 25 stamps, keeps surplus)
  const handleRedeemReward = (input: {
    customerId: string;
    customerName: string;
    rewardId: string;
    rewardName: string;
    stampsUsed: number;
    notes?: string;
  }) => {
    const nowIso = new Date().toISOString();
    const dateCode = nowIso.slice(0, 10).replace(/-/g, '');
    const countSeq = String(data.redemptions.length + 1).padStart(3, '0');

    const newRedemption: Redemption = {
      id: generateId('rdm'),
      redemptionCode: `RDM-${dateCode}-${countSeq}`,
      customerId: input.customerId,
      customerName: input.customerName,
      rewardId: input.rewardId,
      rewardName: input.rewardName,
      stampsUsed: input.stampsUsed,
      status: 'completed',
      redeemedBy: 'Admin SCS',
      redeemedAt: nowIso,
      notes: input.notes,
    };

    const curBal = getCustomerStampBalance(input.customerId, data.ledgers);
    const newBal = curBal - input.stampsUsed;

    const newLedger: StampLedger = {
      id: generateId('ldg-rdm'),
      customerId: input.customerId,
      redemptionId: newRedemption.id,
      type: 'redeem',
      amount: -input.stampsUsed,
      balanceAfter: newBal,
      description: `Penukaran hadiah ${input.rewardName}`,
      createdBy: 'Admin SCS',
      createdAt: nowIso,
    };

    const nextRedemptions = [newRedemption, ...data.redemptions];
    const nextLedgers = [newLedger, ...data.ledgers];

    setData(prev => {
      const next = { ...prev, redemptions: nextRedemptions, ledgers: nextLedgers };
      saveAppData(next);
      return next;
    });

    // Background sync to Google Spreadsheet if configured
    if (data.settings.googleSheetsScriptUrl) {
      sendRedemptionToGoogleSheets(data.settings.googleSheetsScriptUrl, newRedemption, newBal);
    }

    return newRedemption;
  };

  // Customer Management
  const handleSaveCustomer = (cust: Customer) => {
    removeDeletedCustomerCode(cust.customerCode || cust.id);
    const exists = data.customers.some(c => c.id === cust.id);
    let nextCustomers: Customer[];
    if (exists) {
      nextCustomers = data.customers.map(c => (c.id === cust.id ? cust : c));
    } else {
      nextCustomers = [cust, ...data.customers];
    }

    setData(prev => {
      const next = { ...prev, customers: nextCustomers };
      saveAppData(next);
      return next;
    });

    // Background sync to Google Spreadsheet if configured
    if (data.settings.googleSheetsScriptUrl) {
      const bal = getCustomerStampBalance(cust.id, data.ledgers);
      sendCustomerToGoogleSheets(data.settings.googleSheetsScriptUrl, cust, bal);
    }
  };

  const handleDeleteCustomer = (customer: Customer) => {
    const codeKey = customer.customerCode || customer.id;
    addDeletedCustomerCode(codeKey);
    if (customer.id && customer.id !== codeKey) {
      addDeletedCustomerCode(customer.id);
    }

    setData(prev => {
      const next = {
        ...prev,
        customers: prev.customers.filter(
          c => c.id !== customer.id && c.customerCode !== codeKey
        ),
      };
      saveAppData(next);
      return next;
    });

    if (inspectCustomer && (inspectCustomer.id === customer.id || inspectCustomer.customerCode === codeKey)) {
      setInspectCustomer(null);
    }

    if (data.settings.googleSheetsScriptUrl) {
      deleteCustomerFromGoogleSheets(data.settings.googleSheetsScriptUrl, codeKey);
    }
  };

  // Settings & Categories
  const handleSaveSettings = (newSettings: StoreSettings) => {
    setData(prev => {
      const updatedRewards = prev.rewards.map((rew, idx) =>
        idx === 0
          ? {
              ...rew,
              name: newSettings.defaultRewardName || rew.name,
              requiredStamps: newSettings.rewardRequiredStamps || rew.requiredStamps,
            }
          : rew
      );
      const next = { ...prev, settings: newSettings, rewards: updatedRewards };
      saveAppData(next);
      return next;
    });

    if (newSettings.googleSheetsScriptUrl) {
      sendSettingsToGoogleSheets(newSettings.googleSheetsScriptUrl, newSettings);
    }
  };

  const handleSaveCategories = (newCategories: TransactionCategory[]) => {
    setData(prev => {
      const next = { ...prev, categories: newCategories };
      saveAppData(next);
      return next;
    });
  };

  const handleResetData = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(DELETED_CUSTOMERS_KEY);
    }
    const reset = resetAllData();
    setData(reset);
  };

  // If public card link is accessed via QR Code or URL Hash
  if (publicQrToken) {
    const matchedCustomer = data.customers.find(c => c.qrToken === publicQrToken);

    if (matchedCustomer) {
      return (
        <>
          <PublicCardView
            customer={matchedCustomer}
            currentBalance={getCustomerStampBalance(matchedCustomer.id, data.ledgers)}
            ledgers={data.ledgers}
            settings={data.settings}
            rewards={data.rewards}
            isAdmin={isAuthenticated}
            onBackToAdmin={() => {
              window.location.hash = '';
              setPublicQrToken(null);
            }}
          />
          <OfflineIndicator />
        </>
      );
    } else {
      // Invalid QR Token fallback
      return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-slate-100">
          <div className="max-w-md w-full bg-white rounded-3xl p-6 text-center shadow-lg">
            <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mx-auto mb-3 font-bold">
              SCS
            </div>
            <h2 className="text-lg font-bold text-slate-800">Kartu Tidak Ditemukan</h2>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Kode QR atau tautan kartu stempel tidak valid atau telah diperbarui.
            </p>
            <button
              onClick={() => {
                window.location.hash = '';
                setPublicQrToken(null);
              }}
              className="px-4 py-2 bg-orange-600 text-white rounded-xl text-xs font-bold"
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      );
    }
  }

  // Admin Login Screen if not authenticated
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col justify-between p-4">
        <LoginModal
          isOpen={true}
          onLoginSuccess={handleLoginSuccess}
          settings={data.settings}
        />
      </div>
    );
  }

  // Active view rendering
  const renderActiveView = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <DashboardView
            customers={data.customers}
            transactions={data.transactions}
            ledgers={data.ledgers}
            redemptions={data.redemptions}
            settings={data.settings}
            onNavigate={tab => setActiveTab(tab as AdminTab)}
            onQuickTransaction={cust => {
              if (cust) {
                setTrxCustomer(cust);
                setIsTrxModalOpen(true);
              } else {
                setActiveTab('cashier');
              }
            }}
            onQuickRedeem={cust => {
              setRedemptionCustomer(cust);
              setIsRedemptionModalOpen(true);
            }}
            onSelectCustomer={cust => setInspectCustomer(cust)}
          />
        );

      case 'cashier':
        return (
          <TransactionInputView
            customers={data.customers}
            categories={data.categories.filter(c => c.status === 'active')}
            settings={data.settings}
            ledgers={data.ledgers}
            onSubmitTransaction={handleAddTransaction}
            onViewCustomerCard={cust => setInspectCustomer(cust)}
            preSelectedCustomer={trxCustomer}
          />
        );

      case 'customers':
        return (
          <CustomersView
            customers={data.customers}
            ledgers={data.ledgers}
            debts={data.debts}
            settings={data.settings}
            onAddCustomer={() => {
              setEditingCustomer(null);
              setIsCustomerModalOpen(true);
            }}
            onEditCustomer={cust => {
              setEditingCustomer(cust);
              setIsCustomerModalOpen(true);
            }}
            onDeleteCustomer={handleDeleteCustomer}
            onNewTransaction={cust => {
              setTrxCustomer(cust);
              setIsTrxModalOpen(true);
            }}
            onRedeemReward={cust => {
              setRedemptionCustomer(cust);
              setIsRedemptionModalOpen(true);
            }}
            selectedCustomer={inspectCustomer}
            onSelectCustomer={cust => setInspectCustomer(cust)}
            onViewPublicCard={qrToken => {
              window.location.hash = `#card=${qrToken}`;
              setPublicQrToken(qrToken);
            }}
          />
        );

      case 'debts':
        return (
          <HutangView
            debts={data.debts}
            customers={data.customers}
            categories={data.categories}
            settings={data.settings}
            onAddDebt={handleAddDebt}
            onSettleDebt={handleSettleDebt}
            onCancelDebt={handleCancelDebt}
          />
        );

      case 'transactions':
        return (
          <TransactionsView
            transactions={data.transactions}
            categories={data.categories}
            customers={data.customers}
            ledgers={data.ledgers}
            settings={data.settings}
            onCancelTransaction={handleCancelTransaction}
            onNewTransaction={() => setActiveTab('cashier')}
          />
        );

      case 'cashbook':
        return (
          <BukuKasView
            entries={data.cashBook}
            settings={data.settings}
            onAddEntry={handleAddCashEntry}
            onDeleteEntry={handleDeleteCashEntry}
          />
        );

      case 'profit':
        return (
          <ProfitView
            entries={data.profits || []}
            settings={data.settings}
            onAddEntry={handleAddProfitEntry}
            onUpdateEntry={handleUpdateProfitEntry}
            onDeleteEntry={handleDeleteProfitEntry}
          />
        );

      case 'rewards':
        return (
          <RewardsView
            customers={data.customers}
            rewards={data.rewards}
            redemptions={data.redemptions}
            ledgers={data.ledgers}
            settings={data.settings}
            onRedeemReward={cust => {
              setRedemptionCustomer(cust);
              setIsRedemptionModalOpen(true);
            }}
          />
        );

      case 'reports':
        return (
          <ReportsView
            customers={data.customers}
            transactions={data.transactions}
            ledgers={data.ledgers}
            redemptions={data.redemptions}
            categories={data.categories}
            settings={data.settings}
          />
        );

      case 'settings':
        return (
          <SettingsView
            settings={data.settings}
            categories={data.categories}
            rewards={data.rewards}
            customers={data.customers}
            transactions={data.transactions}
            redemptions={data.redemptions}
            ledgers={data.ledgers}
            cashBook={data.cashBook}
            debts={data.debts}
            profits={data.profits || []}
            onSaveSettings={handleSaveSettings}
            onSaveCategories={handleSaveCategories}
            onResetData={handleResetData}
            onPullData={async () => {
              await handlePullFromSheets(true);
            }}
            isPulling={isPullingSheets}
          />
        );

      default:
        return null;
    }
  };

  const unpaidDebtCount = data.debts.filter(d => d.status === 'unpaid').length;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans pb-24 md:pb-8 selection:bg-orange-500 selection:text-white w-full max-w-full overflow-x-hidden">
      {/* Top Bar (Follows Top Bar Contract) */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 py-2.5 sm:py-3.5 w-full overflow-hidden">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-6 w-full">
          {/* Zone 1: Brand Wordmark */}
          <div
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-3 sm:gap-3.5 cursor-pointer shrink min-w-0"
          >
            {data.settings.storeLogo ? (
              <img
                src={data.settings.storeLogo}
                alt={data.settings.storeName}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-contain bg-white border border-slate-200/80 p-1 shadow-sm shrink-0"
              />
            ) : (
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-orange-600 text-white flex items-center justify-center font-black text-base sm:text-lg shadow-md shadow-orange-600/20 shrink-0">
                SCS
              </div>
            )}
            <div className="min-w-0">
              <span className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight block leading-tight truncate">
                SCS Digital Stamp
              </span>
              <span className="hidden sm:block text-[11px] text-slate-500 font-semibold tracking-wide truncate">
                {data.settings.storeName}
              </span>
            </div>
          </div>

          {/* Zone 2: Navigation Links (Clean single line links) */}
          <nav className="hidden lg:flex items-center gap-4 xl:gap-5 text-xs font-semibold text-slate-600">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`hover:text-orange-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'dashboard' ? 'text-orange-600 font-bold' : ''
              }`}
            >
              Dashboard
            </button>
            <button
              onClick={() => setActiveTab('cashier')}
              className={`hover:text-orange-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'cashier' ? 'text-orange-600 font-bold' : ''
              }`}
            >
              Kasir Transaksi
            </button>
            <button
              onClick={() => setActiveTab('customers')}
              className={`hover:text-orange-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'customers' ? 'text-orange-600 font-bold' : ''
              }`}
            >
              Pelanggan
            </button>
            <button
              onClick={() => setActiveTab('debts')}
              className={`hover:text-amber-700 transition whitespace-nowrap shrink-0 flex items-center gap-1 ${
                activeTab === 'debts' ? 'text-amber-700 font-bold' : ''
              }`}
            >
              <span>Kasbon</span>
              {unpaidDebtCount > 0 && (
                <span className="font-mono text-[10px] font-black text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded-md tabular-nums">
                  {unpaidDebtCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('transactions')}
              className={`hover:text-orange-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'transactions' ? 'text-orange-600 font-bold' : ''
              }`}
            >
              Riwayat
            </button>
            <button
              onClick={() => setActiveTab('cashbook')}
              className={`hover:text-orange-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'cashbook' ? 'text-orange-600 font-bold' : ''
              }`}
            >
              Buku Kas
            </button>
            <button
              onClick={() => setActiveTab('profit')}
              className={`hover:text-emerald-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'profit' ? 'text-emerald-600 font-bold' : ''
              }`}
            >
              Laba
            </button>
            <button
              onClick={() => setActiveTab('rewards')}
              className={`hover:text-orange-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'rewards' ? 'text-orange-600 font-bold' : ''
              }`}
            >
              Hadiah
            </button>
            <button
              onClick={() => setActiveTab('reports')}
              className={`hover:text-orange-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'reports' ? 'text-orange-600 font-bold' : ''
              }`}
            >
              Laporan
            </button>
            <button
              onClick={() => setActiveTab('settings')}
              className={`hover:text-orange-600 transition whitespace-nowrap shrink-0 ${
                activeTab === 'settings' ? 'text-orange-600 font-bold' : ''
              }`}
            >
              Pengaturan
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action + Quick Utilities */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Quick Pull Data from Google Sheets button */}
            {data.settings.googleSheetsScriptUrl && (
              <button
                type="button"
                onClick={() => handlePullFromSheets(true)}
                disabled={isPullingSheets}
                className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold transition active:scale-95 shrink-0"
                title="Tarik data terbaru dari Google Spreadsheet"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-600 ${isPullingSheets ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">{isPullingSheets ? 'Menarik...' : 'Tarik Data'}</span>
              </button>
            )}

            {/* PWA Install Button */}
            <PWAInstallButton className="hidden sm:inline-flex" />

            {/* Primary Action Button: + Input Transaksi */}
            <button
              onClick={() => setActiveTab('cashier')}
              className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition shadow-md shadow-orange-600/20 active:scale-95 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">+ Input Transaksi</span>
              <span className="sm:hidden">+ Transaksi</span>
            </button>

            {/* Settings Button (Desktop only, mobile has it in bottom bar) */}
            <button
              onClick={() => setActiveTab('settings')}
              className={`hidden lg:flex p-2 rounded-xl transition ${
                activeTab === 'settings'
                  ? 'bg-orange-50 text-orange-600 font-bold'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
              }`}
              title="Pengaturan Toko"
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Logout/Lock Button */}
            <button
              onClick={handleLogout}
              className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
              title="Kunci Dashboard Admin"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification Banner for Sheets Sync / Pull */}
      {pullMessage && (
        <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 animate-in fade-in duration-200">
          <div className="bg-emerald-700 text-white px-4 py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>{pullMessage}</span>
            </div>
            <button
              onClick={() => setPullMessage(null)}
              className="text-emerald-200 hover:text-white text-xs font-bold px-2 py-0.5 ml-2"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-24 lg:pb-8 flex-1 w-full max-w-full">
        {renderActiveView()}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-1 py-1 shadow-lg w-full">
        <div className="grid grid-cols-8 items-center w-full max-w-lg mx-auto">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center justify-center py-1 transition min-w-0 ${
              activeTab === 'dashboard' ? 'text-orange-600 font-bold' : 'text-slate-500'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] sm:text-[10px] mt-0.5 truncate max-w-full px-0.5 leading-tight">Beranda</span>
          </button>

          <button
            onClick={() => setActiveTab('customers')}
            className={`flex flex-col items-center justify-center py-1 transition min-w-0 ${
              activeTab === 'customers' ? 'text-orange-600 font-bold' : 'text-slate-500'
            }`}
          >
            <Users className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] sm:text-[10px] mt-0.5 truncate max-w-full px-0.5 leading-tight">Member</span>
          </button>

          <button
            onClick={() => setActiveTab('debts')}
            className={`relative flex flex-col items-center justify-center py-1 transition min-w-0 ${
              activeTab === 'debts' ? 'text-amber-700 font-bold' : 'text-slate-500'
            }`}
          >
            <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
            {unpaidDebtCount > 0 && (
              <span className="absolute top-0.5 right-1.5 w-2 h-2 rounded-full bg-amber-600" />
            )}
            <span className="text-[9px] sm:text-[10px] mt-0.5 truncate max-w-full px-0.5 leading-tight">Kasbon</span>
          </button>

          <button
            onClick={() => setActiveTab('cashbook')}
            className={`flex flex-col items-center justify-center py-1 transition min-w-0 ${
              activeTab === 'cashbook' ? 'text-teal-600 font-bold' : 'text-slate-500'
            }`}
          >
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] sm:text-[10px] mt-0.5 truncate max-w-full px-0.5 leading-tight">Kas</span>
          </button>

          <button
            onClick={() => setActiveTab('profit')}
            className={`flex flex-col items-center justify-center py-1 transition min-w-0 ${
              activeTab === 'profit' ? 'text-emerald-600 font-bold' : 'text-slate-500'
            }`}
          >
            <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] sm:text-[10px] mt-0.5 truncate max-w-full px-0.5 leading-tight">Laba</span>
          </button>

          <button
            onClick={() => setActiveTab('rewards')}
            className={`flex flex-col items-center justify-center py-1 transition min-w-0 ${
              activeTab === 'rewards' ? 'text-orange-600 font-bold' : 'text-slate-500'
            }`}
          >
            <Gift className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] sm:text-[10px] mt-0.5 truncate max-w-full px-0.5 leading-tight">Hadiah</span>
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            className={`flex flex-col items-center justify-center py-1 transition min-w-0 ${
              activeTab === 'reports' ? 'text-orange-600 font-bold' : 'text-slate-500'
            }`}
          >
            <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] sm:text-[10px] mt-0.5 truncate max-w-full px-0.5 leading-tight">Laporan</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`flex flex-col items-center justify-center py-1 transition min-w-0 ${
              activeTab === 'settings' ? 'text-orange-600 font-bold' : 'text-slate-500'
            }`}
          >
            <Settings className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] sm:text-[10px] mt-0.5 truncate max-w-full px-0.5 leading-tight">Atur</span>
          </button>
        </div>
      </nav>

      {/* Global Modals */}

      {/* 1. Transaction Modal */}
      {isTrxModalOpen && trxCustomer && (
        <TransactionModal
          isOpen={isTrxModalOpen}
          onClose={() => {
            setIsTrxModalOpen(false);
            setTrxCustomer(null);
          }}
          customer={trxCustomer}
          currentBalance={getCustomerStampBalance(trxCustomer.id, data.ledgers)}
          categories={data.categories.filter(c => c.status === 'active')}
          settings={data.settings}
          onSubmit={handleAddTransaction}
        />
      )}

      {/* 2. Customer Modal (Add/Edit) */}
      {isCustomerModalOpen && (
        <CustomerModal
          isOpen={isCustomerModalOpen}
          onClose={() => {
            setIsCustomerModalOpen(false);
            setEditingCustomer(null);
          }}
          customer={editingCustomer}
          existingCount={(() => {
            const deletedCodes = Array.from(getDeletedCustomerCodes());
            const allCodes = [
              ...data.customers.map(c => c.customerCode || c.id),
              ...data.transactions.map(t => t.customerId),
              ...data.debts.map(d => d.customerId),
              ...deletedCodes,
            ];
            const maxNum = allCodes.reduce((max, code) => {
              const m = /^SCS-(\d+)$/i.exec(String(code || '').trim());
              return m ? Math.max(max, parseInt(m[1], 10)) : max;
            }, 0);
            return Math.max(data.customers.length, maxNum);
          })()}
          settings={data.settings}
          onSave={handleSaveCustomer}
        />
      )}

      {/* 3. Redemption Modal */}
      {isRedemptionModalOpen && redemptionCustomer && (
        <RedemptionModal
          isOpen={isRedemptionModalOpen}
          onClose={() => {
            setIsRedemptionModalOpen(false);
            setRedemptionCustomer(null);
          }}
          customer={redemptionCustomer}
          currentBalance={getCustomerStampBalance(redemptionCustomer.id, data.ledgers)}
          rewards={data.rewards.filter(r => r.status === 'active')}
          settings={data.settings}
          onConfirmRedeem={handleRedeemReward}
        />
      )}

      {/* Offline Toast Indicator */}
      <OfflineIndicator />
    </div>
  );
}
