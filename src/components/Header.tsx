import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ActiveTab } from '../types';
import {
  Flame,
  LayoutDashboard,
  Layers,
  ShoppingBag,
  Package,
  Users,
  Calculator,
  Plus,
  Download,
  Upload,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Smartphone,
  Receipt,
  Cloud,
  CloudOff,
  LogOut,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  LineChart,
  FileSpreadsheet,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { AndroidInstallModal } from './AndroidInstallModal';
import { ConfirmationModal } from './ConfirmationModal';
import { formatMonthShort } from '../utils/accountingPeriod';

export const Header: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    setIsNewOrderModalOpen,
    setPreselectedCustomerId,
    setEditingOrder,
    pendingCollation,
    orders,
    selectedPeriod,
    totalStats,
    resetToDefaultData,
    exportDataJSON,
    importDataJSON,
    user,
    authLoading,
    syncStatus,
    syncError,
    signInWithGoogle,
    signOutUser,
    uploadLocalToCloud,
  } = useApp();

  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showAndroidGuideModal, setShowAndroidGuideModal] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const totalPendingBottles = pendingCollation.reduce((acc, item) => acc + item.totalBottlesOrdered, 0);
  const liveActiveOrdersCount = orders.filter(
    (o) => o.status === 'pending' || o.status === 'in_production' || o.status === 'ready'
  ).length;
  const periodLabelShort =
    selectedPeriod === 'all' ? 'All-Time' : formatMonthShort(selectedPeriod);

  const showToast = (text: string, isError = false) => {
    setToastMessage({ text, isError });
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const ok = importDataJSON(content);
        if (ok) {
          showToast('Backup JSON imported successfully.');
        } else {
          showToast('Failed to parse import file. Ensure it is valid JSON.', true);
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  type NavItem = {
    tab: ActiveTab;
    label: string;
    icon: React.ReactNode;
    badge?: number | string;
    group: 'operations' | 'finance';
  };

  const navItems: NavItem[] = [
    {
      tab: 'overview',
      label: 'Overview',
      icon: <LayoutDashboard className="w-4 h-4" />,
      group: 'operations',
    },
    {
      tab: 'collate',
      label: 'Collate Orders',
      icon: <Layers className="w-4 h-4" />,
      badge: totalPendingBottles > 0 ? `${totalPendingBottles} btls` : undefined,
      group: 'operations',
    },
    {
      tab: 'orders',
      label: 'Orders',
      icon: <ShoppingBag className="w-4 h-4" />,
      badge: liveActiveOrdersCount > 0 ? liveActiveOrdersCount : undefined,
      group: 'operations',
    },
    {
      tab: 'products',
      label: 'Catalog & Supplies',
      icon: <Package className="w-4 h-4" />,
      group: 'operations',
    },
    {
      tab: 'customers',
      label: 'Customers',
      icon: <Users className="w-4 h-4" />,
      group: 'operations',
    },
    {
      tab: 'expenses',
      label: 'Expenses',
      icon: <Receipt className="w-4 h-4" />,
      group: 'operations',
    },
    {
      tab: 'pricing_calc',
      label: 'Cost Simulator',
      icon: <Calculator className="w-4 h-4" />,
      group: 'finance',
    },
    {
      tab: 'forecast',
      label: 'Income Forecast',
      icon: <LineChart className="w-4 h-4" />,
      group: 'finance',
    },
    {
      tab: 'cashflow',
      label: 'Cash Flow (3-Yr)',
      icon: <FileSpreadsheet className="w-4 h-4" />,
      group: 'finance',
    },
  ];

  const opsNavItems = navItems.filter((n) => n.group === 'operations');
  const financeNavItems = navItems.filter((n) => n.group === 'finance');

  return (
    <header className="bg-amber-950 text-stone-100 border-b border-amber-900/60 sticky top-0 z-30 shadow-md">
      {/* Top Banner with Brand Identity and Quick Stats */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-red-500 via-amber-600 to-amber-700 flex items-center justify-center shadow-inner shadow-amber-900 border border-amber-500/40 text-amber-100 flex-shrink-0">
            <Flame className="w-6 h-6 text-amber-200 fill-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-serif-brand text-2xl font-bold tracking-tight text-amber-50">
                Renee's Artisanal
              </h1>
              <span className="text-xs uppercase tracking-widest font-bold bg-red-950 text-amber-400 px-2 py-0.5 rounded border border-red-800/80">
                Pepper Sauce Co.
              </span>
            </div>
            <p className="text-xs text-amber-300/80 font-medium hidden sm:block">
              Order Collation, Production Batching &amp; Net Profit Intelligence
            </p>
          </div>
        </div>

        {/* Quick Highlights & Cloud Sync & Actions */}
        <div className="flex items-center gap-2 sm:gap-3 text-xs">
          <div className="hidden md:flex items-center gap-2 bg-amber-900/50 border border-amber-700/50 px-3 py-1.5 rounded-lg text-amber-200">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <div>
              <span className="text-[10px] text-amber-400 uppercase tracking-wider block font-semibold">
                {periodLabelShort} Net Profit
              </span>
              <span
                className={`font-bold text-sm font-mono-numbers ${
                  totalStats.netProfit >= 0 ? 'text-emerald-300' : 'text-red-300'
                }`}
              >
                ${totalStats.netProfit.toFixed(2)}
              </span>
              <span className="text-[10px] text-emerald-400/90 ml-1">
                ({totalStats.netMarginPercent.toFixed(1)}%)
              </span>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-2 bg-amber-900/50 border border-amber-700/50 px-3 py-1.5 rounded-lg text-amber-200">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <div>
              <span className="text-[10px] text-amber-400 uppercase tracking-wider block font-semibold">
                Pending Value
              </span>
              <span className="font-bold text-sm text-amber-200 font-mono-numbers">
                ${totalStats.pendingRevenue.toFixed(2)}
              </span>
              <span className="text-[10px] text-amber-300/70 ml-1">
                ({totalStats.pendingOrdersCount} orders)
              </span>
            </div>
          </div>

          {/* Cloud Sync / Google Auth Button */}
          {!authLoading &&
            (user ? (
              <div
                className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-700/60 text-emerald-200 px-2.5 py-1.5 rounded-lg"
                title={
                  syncError
                    ? syncError
                    : `Cloud Sync Active (${user.email || user.displayName || 'Signed in'})`
                }
              >
                {syncStatus === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 text-amber-300 animate-spin" />
                ) : syncStatus === 'error' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                ) : (
                  <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                )}
                <span className="hidden sm:inline font-semibold max-w-[110px] truncate">
                  {syncStatus === 'syncing'
                    ? 'Syncing...'
                    : syncStatus === 'error'
                    ? 'Sync Issue'
                    : user.displayName?.split(' ')[0] || 'Cloud Synced'}
                </span>
              </div>
            ) : (
              <button
                onClick={signInWithGoogle}
                className="flex items-center gap-1.5 bg-amber-900/70 hover:bg-amber-800 text-amber-100 border border-amber-700/60 px-2.5 py-2 rounded-lg font-semibold cursor-pointer transition"
                title="Sign in with Google to sync orders & inventory across all devices"
              >
                <CloudOff className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden sm:inline">Cloud Sync</span>
              </button>
            ))}

          {/* PWA / Android Install Button */}
          <PWAInstallButton />

          {/* Quick Add Button */}
          <button
            onClick={() => {
              setEditingOrder(null);
              setPreselectedCustomerId(null);
              setIsNewOrderModalOpen(true);
            }}
            className="flex items-center gap-1.5 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white text-xs sm:text-sm font-semibold px-3 sm:px-4 py-2 rounded-lg shadow-sm border border-red-400/30 transition-all transform active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Order</span>
          </button>

          {/* Backup & Settings Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowSettingsMenu(!showSettingsMenu)}
              className="px-2.5 py-2 bg-amber-900/60 hover:bg-amber-800/80 text-amber-200 rounded-lg border border-amber-700/50 text-xs font-medium cursor-pointer"
              title="Data & Cloud tools"
            >
              Data ▾
            </button>
            {showSettingsMenu && (
              <div
                className="absolute right-0 mt-2 w-60 bg-stone-900 border border-amber-900/80 rounded-xl shadow-xl py-2 z-50 text-stone-200 text-xs"
                onMouseLeave={() => setShowSettingsMenu(false)}
              >
                {user ? (
                  <>
                    <div className="px-4 py-2 border-b border-stone-800">
                      <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold">
                        Cloud Sync Connected
                      </div>
                      <div className="text-stone-300 truncate mt-0.5">{user.email}</div>
                    </div>
                    <button
                      onClick={() => {
                        uploadLocalToCloud();
                        setShowSettingsMenu(false);
                        showToast('Workspace synced to Firebase Cloud.');
                      }}
                      className="w-full text-left px-4 py-2 hover:bg-amber-950/60 flex items-center gap-2 text-emerald-300 font-medium cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Force Push to Cloud
                    </button>
                    <button
                      onClick={() => {
                        signOutUser();
                        setShowSettingsMenu(false);
                      }}
                      className="w-full text-left px-4 py-2 hover:bg-amber-950/60 flex items-center gap-2 text-stone-300 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 text-amber-400" />
                      Sign Out (Switch to Local)
                    </button>
                    <div className="border-t border-stone-800 my-1"></div>
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => {
                        signInWithGoogle();
                        setShowSettingsMenu(false);
                      }}
                      className="w-full text-left px-4 py-2 hover:bg-amber-950/60 flex items-center gap-2 text-emerald-300 font-semibold cursor-pointer"
                    >
                      <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                      Sign In with Google (Sync)
                    </button>
                    <div className="border-t border-stone-800 my-1"></div>
                  </>
                )}

                <button
                  onClick={() => {
                    setShowAndroidGuideModal(true);
                    setShowSettingsMenu(false);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-amber-950/60 flex items-center gap-2 text-amber-300 font-semibold cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                  Android App &amp; APK Guide
                </button>
                <div className="border-t border-stone-800 my-1"></div>
                <button
                  onClick={() => {
                    exportDataJSON();
                    setShowSettingsMenu(false);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-amber-950/60 flex items-center gap-2 text-stone-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  Export Data (JSON)
                </button>
                <label className="w-full text-left px-4 py-2 hover:bg-amber-950/60 flex items-center gap-2 cursor-pointer text-stone-200">
                  <Upload className="w-3.5 h-3.5 text-blue-400" />
                  Import Data (JSON)
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
                <div className="border-t border-stone-800 my-1"></div>
                <button
                  onClick={() => {
                    setShowResetConfirm(true);
                    setShowSettingsMenu(false);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-red-950/40 text-red-400 flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-red-400" />
                  Reset Demo Data
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <AndroidInstallModal
        isOpen={showAndroidGuideModal}
        onClose={() => setShowAndroidGuideModal(false)}
      />

      <ConfirmationModal
        isOpen={showResetConfirm}
        title="Reset Workspace to Default Trio?"
        message="This will restore the 3 core sauces (Ginger Fire, Pineapple Blaze, Coconut Blaze) and initial sample orders, clearing logged batches and expenses."
        confirmText="Yes, Reset Workspace"
        cancelText="Cancel"
        isDestructive={true}
        onConfirm={() => {
          resetToDefaultData();
          setShowResetConfirm(false);
          showToast('Workspace reset to default Tropical Trio.');
        }}
        onCancel={() => setShowResetConfirm(false)}
      />

      {/* Toast Feedback */}
      {toastMessage && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl border text-xs font-semibold flex items-center gap-2 ${
            toastMessage.isError
              ? 'bg-red-950 text-red-100 border-red-700'
              : 'bg-stone-900 text-amber-100 border-amber-700'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Grouped Navigation Bar: Operations | Planning & Finance */}
      <div className="bg-amber-950/90 border-t border-amber-900/50 overflow-x-auto scrollbar-none">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1.5 py-1.5">
          <div className="flex items-center gap-1 shrink-0">
            <span className="hidden lg:inline text-[10px] font-semibold uppercase tracking-wider text-amber-400/70 pr-1.5 whitespace-nowrap">
              Operations
            </span>
            {opsNavItems.map((item) => {
              const isActive = activeTab === item.tab;
              return (
                <button
                  key={item.tab}
                  onClick={() => setActiveTab(item.tab)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-amber-800 text-amber-100 shadow-sm border border-amber-600/40 font-semibold'
                      : 'text-amber-300/80 hover:text-amber-100 hover:bg-amber-900/40'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`ml-0.5 text-[10px] px-1.5 py-0.5 rounded font-bold tabular-nums ${
                        item.tab === 'collate'
                          ? 'bg-red-600 text-white'
                          : 'bg-amber-700/80 text-amber-100'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="h-5 w-px bg-amber-800/80 mx-1.5 shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-1 shrink-0">
            <span className="hidden lg:inline text-[10px] font-semibold uppercase tracking-wider text-amber-400/70 pr-1.5 whitespace-nowrap">
              Planning &amp; Finance
            </span>
            {financeNavItems.map((item) => {
              const isActive = activeTab === item.tab;
              return (
                <button
                  key={item.tab}
                  onClick={() => setActiveTab(item.tab)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-amber-800 text-amber-100 shadow-sm border border-amber-600/40 font-semibold'
                      : 'text-amber-300/80 hover:text-amber-100 hover:bg-amber-900/40'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
};
