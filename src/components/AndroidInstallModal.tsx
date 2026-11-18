import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  Smartphone,
  Download,
  CheckCircle2,
  Share2,
  ExternalLink,
  Copy,
  Check,
  X,
  Flame,
  Layers,
  Sparkles,
  ShieldCheck,
  Wifi,
} from 'lucide-react';

interface AndroidInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AndroidInstallModal: React.FC<AndroidInstallModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [copied, setCopied] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);

  if (!isOpen) return null;

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(currentUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleTriggerInstall = async () => {
    const success = await install();
    if (success) {
      setInstallSuccess(true);
      setTimeout(() => {
        onClose();
      }, 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
      <div className="bg-stone-900 border border-amber-900/60 rounded-3xl w-full max-w-lg shadow-2xl text-stone-100 overflow-hidden my-6">
        {/* Modal Top Header */}
        <div className="bg-gradient-to-r from-red-950 via-amber-950 to-stone-900 px-6 py-5 border-b border-amber-900/50 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-red-600 via-amber-600 to-amber-700 flex items-center justify-center shadow-lg border border-amber-400/40 text-white flex-shrink-0">
              <Smartphone className="w-6 h-6 text-amber-200" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-serif-brand text-xl font-bold text-amber-50">
                  Install on Android
                </h3>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800">
                  PWA Ready
                </span>
              </div>
              <p className="text-xs text-amber-300/80 mt-0.5">
                Renee's Artisanal — Pepper Sauce Order &amp; Batch Manager
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-stone-800 cursor-pointer transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto text-xs">
          {/* Status Banner */}
          {isInstalled || installSuccess ? (
            <div className="bg-emerald-950/80 border border-emerald-700/60 p-4 rounded-2xl flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 flex-shrink-0" />
              <div>
                <h4 className="font-bold text-emerald-200 text-sm">App Already Installed!</h4>
                <p className="text-emerald-300/80 text-xs mt-0.5">
                  Renee's Artisanal is running as a standalone app on your device launcher.
                </p>
              </div>
            </div>
          ) : isInstallable ? (
            <div className="bg-gradient-to-r from-red-950/70 to-amber-950/70 border border-amber-700/60 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] uppercase font-extrabold tracking-wider text-amber-400 block">
                  One-Tap Direct Install
                </span>
                <p className="text-stone-200 text-xs mt-0.5">
                  Your browser supports direct 1-tap installation to your Android home screen.
                </p>
              </div>
              <button
                onClick={handleTriggerInstall}
                className="px-4 py-2.5 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-bold rounded-xl shadow-md border border-amber-400/30 flex items-center justify-center gap-2 cursor-pointer transition transform active:scale-95 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Install App Now</span>
              </button>
            </div>
          ) : null}

          {/* Android Home Screen App Preview */}
          <div className="bg-stone-950 p-4 rounded-2xl border border-stone-800 flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl overflow-hidden border border-amber-600/50 shadow-md flex-shrink-0 bg-stone-900">
              <img
                src="/pwa-192x192.png"
                alt="Renee's Artisanal Icon"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-sm text-stone-100 truncate">
                Renee's Artisanal
              </div>
              <div className="text-[11px] text-amber-400/90 font-mono-numbers">
                Renee's Hot • v1.0.0
              </div>
              <div className="flex items-center gap-3 text-[11px] text-stone-400 mt-1">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Standalone
                </span>
                <span className="flex items-center gap-1">
                  <Wifi className="w-3.5 h-3.5 text-blue-400" />
                  Offline Support
                </span>
              </div>
            </div>
          </div>

          {/* Step by Step Instructions */}
          <div className="space-y-3">
            <h4 className="font-bold uppercase tracking-wider text-amber-400 text-[11px] flex items-center gap-1.5">
              <span>Method 1: Install directly via Chrome on Android</span>
            </h4>

            <div className="space-y-2 text-stone-300">
              <div className="flex items-start gap-3 p-3 bg-stone-950/60 rounded-xl border border-stone-800/80">
                <span className="w-5 h-5 rounded-full bg-amber-900 text-amber-200 flex items-center justify-center font-bold text-xs flex-shrink-0">
                  1
                </span>
                <p>
                  Open this application on your Android phone using <strong>Google Chrome</strong>, <strong>Samsung Internet</strong>, or <strong>Edge</strong>.
                </p>
              </div>

              <div className="flex items-start gap-3 p-3 bg-stone-950/60 rounded-xl border border-stone-800/80">
                <span className="w-5 h-5 rounded-full bg-amber-900 text-amber-200 flex items-center justify-center font-bold text-xs flex-shrink-0">
                  2
                </span>
                <p>
                  Tap the <strong>three dots menu (⋮)</strong> in the top-right corner of Chrome.
                </p>
              </div>

              <div className="flex items-start gap-3 p-3 bg-stone-950/60 rounded-xl border border-stone-800/80">
                <span className="w-5 h-5 rounded-full bg-amber-900 text-amber-200 flex items-center justify-center font-bold text-xs flex-shrink-0">
                  3
                </span>
                <p>
                  Tap <strong>"Install app"</strong> or <strong>"Add to Home screen"</strong>.
                </p>
              </div>

              <div className="flex items-start gap-3 p-3 bg-stone-950/60 rounded-xl border border-stone-800/80">
                <span className="w-5 h-5 rounded-full bg-emerald-900 text-emerald-300 flex items-center justify-center font-bold text-xs flex-shrink-0">
                  ✓
                </span>
                <p>
                  Renee's Artisanal will appear on your phone home screen with its custom icon, launches in full-screen standalone mode without any browser URL bar, and saves your data offline.
                </p>
              </div>
            </div>
          </div>

          {/* Method 2: Convert to APK / Google Play Store */}
          <div className="space-y-3 pt-4 border-t border-stone-800">
            <h4 className="font-bold uppercase tracking-wider text-amber-400 text-[11px] flex items-center gap-1.5">
              <span>Method 2: Convert into an APK or Google Play Store App</span>
            </h4>
            <p className="text-stone-300 leading-relaxed">
              Because this app is now fully compliant with Web App Manifest and PWA service workers, you can easily wrap it into a native Android APK or Google Play Store package (`.aab`):
            </p>

            <div className="p-3.5 bg-stone-950 rounded-xl border border-stone-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-stone-300">Your Web App Live URL:</span>
                <button
                  onClick={handleCopyUrl}
                  className="flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 cursor-pointer font-semibold"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied URL!' : 'Copy App URL'}</span>
                </button>
              </div>
              <div className="p-2 bg-stone-900 rounded font-mono-numbers text-[10px] text-stone-400 truncate">
                {currentUrl}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href="https://www.pwabuilder.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-3 bg-stone-950 hover:bg-stone-800/80 rounded-xl border border-stone-800 text-stone-200 transition"
              >
                <div>
                  <div className="font-bold text-xs flex items-center gap-1 text-amber-300">
                    <span>PWABuilder.com</span>
                    <ExternalLink className="w-3 h-3" />
                  </div>
                  <div className="text-[10px] text-stone-400 mt-0.5">
                    Generate signed APK / Play Store bundle in seconds
                  </div>
                </div>
              </a>

              <a
                href="https://github.com/GoogleChromeLabs/bubblewrap"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-3 bg-stone-950 hover:bg-stone-800/80 rounded-xl border border-stone-800 text-stone-200 transition"
              >
                <div>
                  <div className="font-bold text-xs flex items-center gap-1 text-amber-300">
                    <span>Google Bubblewrap</span>
                    <ExternalLink className="w-3 h-3" />
                  </div>
                  <div className="text-[10px] text-stone-400 mt-0.5">
                    Official CLI by Google for Trusted Web Activities (TWA)
                  </div>
                </div>
              </a>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-stone-950 border-t border-stone-800 flex items-center justify-between">
          <span className="text-[10px] text-stone-400">
            Works on Android phones, tablets, and desktop
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl font-semibold text-xs cursor-pointer transition"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
