import React, {useEffect, useState} from 'react';
import {ArrowLeft, ExternalLink, RefreshCw, ShieldAlert} from 'lucide-react';
import {APP_CONFIG} from '../config/appConfig';

interface StoreWebViewProps {
  onBack: () => void;
}

export const StoreWebView: React.FC<StoreWebViewProps> = ({onBack}) => {
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const state = {adiappStoreWebView: true};
    window.history.pushState(state, '', '#store');

    const handlePopState = () => {
      onBack();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [onBack]);

  const handleBackClick = () => {
    if (window.location.hash === '#store') {
      window.history.back();
    } else {
      onBack();
    }
  };

  const handleReload = () => {
    setIsLoaded(false);
    setReloadNonce((n) => n + 1);
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-white">
      {/* Embedded Store Top Toolbar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 sm:px-5">
        <button
          type="button"
          onClick={handleBackClick}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Home</span>
        </button>

        <div className="min-w-0 text-center">
          <p className="truncate font-display text-sm font-bold text-slate-900">
            Heera Campus Store
          </p>
          <p className="truncate font-mono text-[11px] text-slate-500">
            {APP_CONFIG.storeUrl}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleReload}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Reload store"
            title="Reload store"
          >
            <RefreshCw className={`h-4 w-4 ${!isLoaded ? 'animate-spin' : ''}`} />
          </button>
          <a
            href={APP_CONFIG.storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <span className="hidden sm:inline">Open in Browser</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </header>

      {/* Fallback Banner */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>
            If the external store blocks embedded display, tap{' '}
            <strong>Open in Browser</strong> at top right.
          </span>
        </div>
        {!isLoaded && (
          <span className="font-medium text-blue-700 whitespace-nowrap">
            Loading storefront...
          </span>
        )}
      </div>

      {/* Full-Screen Store Iframe */}
      <div className="relative flex-1 bg-slate-100">
        <iframe
          key={reloadNonce}
          src={APP_CONFIG.storeUrl}
          title="Heera Campus Store"
          onLoad={() => setIsLoaded(true)}
          className="h-full w-full border-0 bg-white"
          allow="payment; geolocation; clipboard-write"
        />
      </div>
    </div>
  );
};
