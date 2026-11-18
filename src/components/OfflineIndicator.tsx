import React from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { WifiOff, Database } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-xl bg-stone-900 border border-amber-600/60 px-3.5 py-2 text-xs font-semibold text-amber-200 shadow-2xl animate-pulse">
      <WifiOff className="w-4 h-4 text-amber-400 flex-shrink-0" />
      <div>
        <span>Offline Mode</span>
        <span className="text-[10px] text-stone-400 block font-normal">
          Orders &amp; recipes saved locally on this device
        </span>
      </div>
    </div>
  );
};
