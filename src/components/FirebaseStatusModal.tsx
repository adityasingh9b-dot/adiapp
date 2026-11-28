import React from 'react';
import {CheckCircle2, Database, X} from 'lucide-react';
import {isFirebaseConfigured} from '../services/firebaseClient';

interface FirebaseStatusModalProps {
  open: boolean;
  onClose: () => void;
}

export const FirebaseStatusModal: React.FC<FirebaseStatusModalProps> = ({
  open,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Firebase Realtime Database Configuration"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-900">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Firebase Realtime Database Setup
              </h3>
              <p className="text-xs text-slate-500">
                {isFirebaseConfigured
                  ? 'Connected via VITE_FIREBASE_* environment variables'
                  : 'Running with local Express RTDB sync until Firebase credentials are added'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-2">
          {isFirebaseConfigured ? (
            <div className="flex items-center gap-2 font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>Live Firebase Realtime Database SDK active.</span>
            </div>
          ) : (
            <p className="leading-relaxed">
              Add your Firebase project&apos;s Realtime Database keys to <code className="font-mono font-semibold text-slate-900">.env</code> (see <code className="font-mono font-semibold text-slate-900">.env.example</code>) and restart the server to switch seamlessly to cloud Firebase Realtime Database:
            </p>
          )}
          <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
{`VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_DATABASE_URL=https://your-project-default-rtdb.firebaseio.com
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...`}
          </pre>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full min-h-[44px] rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
};
