import {useEffect, useMemo, useState} from 'react';
import {
  Ambulance,
  Car,
  CheckCircle2,
  Home,
  LogOut,
  ShieldCheck,
  Shirt,
} from 'lucide-react';
import {AdminCRM} from './components/AdminCRM';
import {AmbulanceModule} from './components/AmbulanceModule';
import {AuthScreen} from './components/AuthScreen';
import {CabBookingModule} from './components/CabBookingModule';
import {FirebaseStatusModal} from './components/FirebaseStatusModal';
import {HomeDashboard} from './components/HomeDashboard';
import {LaundryModule} from './components/LaundryModule';
import {OfflineIndicator} from './components/OfflineIndicator';
import {PWAInstallButton} from './components/PWAInstallButton';
import {StoreWebView} from './components/StoreWebView';
import {APP_CONFIG, RTDB_PATHS, SESSION_STORAGE_KEYS} from './config/appConfig';
import {logoutSession, restoreSession} from './services/authService';
import {listenForegroundFcm} from './services/fcmService';
import {patchNode, recordMapToArray, subscribeNode} from './services/rtdbService';
import type {
  AmbulanceRequest,
  AppView,
  CaptainProfile,
  LaundryOrder,
  RideRequest,
  UserProfile,
} from './types';

interface LockedCaptainProfile extends CaptainProfile {
  commissionStatus?: 'clear' | 'locked_unpaid' | 'pending_admin_approval';
  commissionPaymentRef?: string;
}

const COMMISSION_UPI_ID = 'acpedwardlivingston-1@okhdfcbank';
const COMMISSION_QR_PATH = '/qr.jpeg';
const CAPTAIN_LOCK_STORAGE_PREFIX = 'captain_comm_lock_';

function getCaptainLockStorageKey(uid: string): string {
  return `${CAPTAIN_LOCK_STORAGE_PREFIX}${uid}`;
}

function readCachedCaptainLock(uid: string): boolean {
  try {
    return localStorage.getItem(getCaptainLockStorageKey(uid)) === '1';
  } catch {
    return false;
  }
}

function writeCachedCaptainLock(uid: string, locked: boolean): void {
  try {
    if (locked) {
      localStorage.setItem(getCaptainLockStorageKey(uid), '1');
    } else {
      localStorage.removeItem(getCaptainLockStorageKey(uid));
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

const RogAppRgbStyles: React.FC = () => (
  <style>{`
    @keyframes rogAppBarFlow {
      0% { background-position: 0% 50%; }
      50% { background-position: 100% 50%; }
      100% { background-position: 0% 50%; }
    }
    @keyframes rogAppBlobA {
      0%, 100% { transform: translate3d(0, 0, 0) scale(1); filter: hue-rotate(0deg); }
      33% { transform: translate3d(34px, 24px, 0) scale(1.1); filter: hue-rotate(55deg); }
      66% { transform: translate3d(-22px, 36px, 0) scale(0.95); filter: hue-rotate(-40deg); }
    }
    @keyframes rogAppBlobB {
      0%, 100% { transform: translate3d(0, 0, 0) scale(1); filter: hue-rotate(0deg); }
      33% { transform: translate3d(-32px, -24px, 0) scale(1.08); filter: hue-rotate(-55deg); }
      66% { transform: translate3d(24px, -16px, 0) scale(0.96); filter: hue-rotate(45deg); }
    }
    .rog-app-rgb-bar {
      background: linear-gradient(90deg, #4285F4, #34A853, #FBBC05, #EA4335, #4285F4, #34A853);
      background-size: 300% 100%;
      animation: rogAppBarFlow 6s ease-in-out infinite;
    }
    .rog-app-blob-a { animation: rogAppBlobA 11s ease-in-out infinite; }
    .rog-app-blob-b { animation: rogAppBlobB 13s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) {
      .rog-app-rgb-bar, .rog-app-blob-a, .rog-app-blob-b { animation: none; }
    }
  `}</style>
);

const QuadAccentBar: React.FC = () => (
  <div className="rog-app-rgb-bar h-[3px] w-full" aria-hidden="true" />
);

const QuadGlowBackdrop: React.FC<{dark?: boolean}> = ({dark = false}) => (
  <div
    aria-hidden="true"
    className={`pointer-events-none fixed inset-0 overflow-hidden ${
      dark ? 'z-0 opacity-45' : 'z-0 opacity-60'
    }`}
  >
    <div
      className="rog-app-blob-a absolute -top-28 -left-24 h-80 w-80 rounded-full blur-3xl"
      style={{
        background:
          'radial-gradient(circle, rgba(66,133,244,0.34) 0%, rgba(52,168,83,0.12) 65%, transparent 100%)',
      }}
    />
    <div
      className="rog-app-blob-b absolute top-12 -right-24 h-80 w-80 rounded-full blur-3xl"
      style={{
        background:
          'radial-gradient(circle, rgba(234,67,53,0.26) 0%, rgba(251,188,5,0.12) 65%, transparent 100%)',
      }}
    />
    <div
      className="rog-app-blob-b absolute bottom-16 left-1/4 h-80 w-80 rounded-full blur-3xl"
      style={{
        background:
          'radial-gradient(circle, rgba(52,168,83,0.32) 0%, rgba(14,116,144,0.12) 65%, transparent 100%)',
      }}
    />
    <div
      className="rog-app-blob-a absolute -bottom-24 right-1/5 h-80 w-80 rounded-full blur-3xl"
      style={{
        background:
          'radial-gradient(circle, rgba(251,188,5,0.28) 0%, rgba(66,133,244,0.12) 65%, transparent 100%)',
      }}
    />
  </div>
);

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [activeView, setActiveView] = useState<AppView>('home');
  const [showFirebaseModal, setShowFirebaseModal] = useState(false);
  const [pushBanner, setPushBanner] = useState<{title: string; body: string} | null>(
    null
  );
  const [submittingCommission, setSubmittingCommission] = useState(false);

  // Live summary data for HomeDashboard
  const [rides, setRides] = useState<RideRequest[]>([]);
  const [laundryOrders, setLaundryOrders] = useState<LaundryOrder[]>([]);
  const [captainProfile, setCaptainProfile] = useState<LockedCaptainProfile | null>(
    null
  );
  const [captainProfileLoaded, setCaptainProfileLoaded] = useState(false);
  const [cachedCaptainLock, setCachedCaptainLock] = useState(false);
  const [sosRequests, setSosRequests] = useState<AmbulanceRequest[]>([]);

  useEffect(() => {
    restoreSession()
      .then((restored) => {
        if (restored) {
          setUser(restored);
          if (restored.role === 'captain') {
            setCachedCaptainLock(readCachedCaptainLock(restored.uid));
          }
          setActiveView('home');
        }
      })
      .finally(() => setCheckingSession(false));
  }, []);

  useEffect(() => {
    if (!user || user.role === 'captain') return;
    localStorage.setItem(SESSION_STORAGE_KEYS.activeView, activeView);
  }, [activeView, user]);

  useEffect(() => {
    if (!user) return;

    setCaptainProfileLoaded(false);
    if (user.role === 'captain') {
      setCachedCaptainLock(readCachedCaptainLock(user.uid));
    } else {
      setCachedCaptainLock(false);
    }

    const unsubRides = subscribeNode<Record<string, RideRequest>>(
      RTDB_PATHS.rides,
      (data) => setRides(recordMapToArray(data))
    );
    const unsubOrders = subscribeNode<Record<string, LaundryOrder>>(
      RTDB_PATHS.laundryOrders,
      (data) => setLaundryOrders(recordMapToArray(data))
    );
    const unsubCap = subscribeNode<LockedCaptainProfile>(
      `${RTDB_PATHS.rides}/captains/${user.uid}`,
      (data) => {
        setCaptainProfile(data);
        setCaptainProfileLoaded(true);
      }
    );
    const unsubSos = subscribeNode<Record<string, AmbulanceRequest>>(
      RTDB_PATHS.ambulanceRequests,
      (data) => setSosRequests(recordMapToArray(data))
    );

    let cleanupFcm: (() => void) | undefined;
    void listenForegroundFcm((title, body) => {
      setPushBanner({title, body});
    }).then((unsub) => {
      cleanupFcm = unsub;
    });

    return () => {
      unsubRides();
      unsubOrders();
      unsubCap();
      unsubSos();
      cleanupFcm?.();
    };
  }, [user]);

  useEffect(() => {
    if (!user || user.role !== 'captain' || !captainProfileLoaded) return;

    const shouldLock = Boolean(
      !captainProfile ||
        captainProfile.canAcceptRides === false ||
        (captainProfile.pendingCommission || 0) > 0 ||
        captainProfile.commissionStatus === 'locked_unpaid'
    );

    writeCachedCaptainLock(user.uid, shouldLock);
    setCachedCaptainLock(shouldLock);
  }, [user, captainProfile, captainProfileLoaded]);

  const activeRide = useMemo(() => {
    if (!user) return null;
    return (
      rides.find(
        (r) =>
          (r.riderId === user.uid || r.captainId === user.uid) &&
          r.status !== 'completed' &&
          r.status !== 'cancelled'
      ) || null
    );
  }, [rides, user]);

  const myLaundryOrders = useMemo(() => {
    if (!user) return [];
    return laundryOrders.filter((o) => o.userId === user.uid);
  }, [laundryOrders, user]);

  const openSosCount = useMemo(
    () => sosRequests.filter((s) => s.status !== 'resolved').length,
    [sosRequests]
  );

  const handleSignOut = async () => {
    await logoutSession();
    setUser(null);
    setCaptainProfile(null);
    setCaptainProfileLoaded(false);
    setCachedCaptainLock(false);
    setActiveView('home');
    localStorage.removeItem(SESSION_STORAGE_KEYS.activeView);
  };

  if (checkingSession) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-[#eef6f2] via-[#f2f8fb] to-[#e9f3ee]">
        <RogAppRgbStyles />
        <QuadGlowBackdrop />
        <div
          className="relative z-10 flex items-center gap-3 rounded-2xl border border-emerald-900/15 bg-white/95 px-5 py-3 backdrop-blur-md"
          style={{
            boxShadow:
              '0 10px 30px -10px rgba(15, 118, 110, 0.25), 0 0 24px rgba(66, 133, 244, 0.16)',
          }}
        >
          <img
            src="/icon.svg"
            alt={APP_CONFIG.appName}
            className="h-7 w-7 rounded-lg ring-2 ring-emerald-500/30"
          />
          <span className="font-display text-sm font-bold text-slate-900">
            Loading {APP_CONFIG.appName}...
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative min-h-screen bg-black">
        <RogAppRgbStyles />
        <div className="relative z-10">
          <AuthScreen
            onAuthenticated={(loggedInUser) => {
              setUser(loggedInUser);
              if (loggedInUser.role === 'captain') {
                setCachedCaptainLock(readCachedCaptainLock(loggedInUser.uid));
              }
              setActiveView('home');
            }}
            onOpenFirebaseModal={() => setShowFirebaseModal(true)}
          />
        </div>
        <FirebaseStatusModal
          open={showFirebaseModal}
          onClose={() => setShowFirebaseModal(false)}
        />
        <OfflineIndicator />
      </div>
    );
  }

  const isCaptainUser = user.role === 'captain';
  const isAdmin = user.role === 'admin' && !isCaptainUser;
  const effectiveView: AppView = activeView;

  const isDriverCommissionLocked = Boolean(
    isCaptainUser &&
      (!captainProfileLoaded ||
        cachedCaptainLock ||
        !captainProfile ||
        captainProfile.canAcceptRides === false ||
        (captainProfile.pendingCommission || 0) > 0 ||
        captainProfile.commissionStatus === 'locked_unpaid')
  );

  const commissionAmount = captainProfile?.pendingCommission || 0;
  const isVerifyingLockStatus = Boolean(
    isCaptainUser && !captainProfileLoaded && !cachedCaptainLock
  );

  const handleMarkPaymentSubmitted = async () => {
    if (submittingCommission) return;
    setSubmittingCommission(true);
    try {
      const refId = `QR_${COMMISSION_UPI_ID}_${Date.now()}`;
      writeCachedCaptainLock(user.uid, true);
      setCachedCaptainLock(true);
      await Promise.all([
        patchNode(`${RTDB_PATHS.rides}/captains/${user.uid}`, {
          commissionStatus: 'pending_admin_approval',
          commissionPaymentRef: refId,
          lastUpdated: Date.now(),
        }),
        patchNode(`${RTDB_PATHS.users}/${user.uid}`, {
          commissionStatus: 'pending_admin_approval',
          commissionPaymentRef: refId,
        }),
      ]);
    } finally {
      setSubmittingCommission(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-[#eef6f2] via-[#f2f8fb] to-[#e7f2ed] pb-24 md:pb-10">
      <RogAppRgbStyles />
      <QuadGlowBackdrop />

      {/* Full-Screen 10% Commission Lock Screen for Drivers (Fail-Closed) */}
      {isDriverCommissionLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071312]/95 p-4 text-white backdrop-blur-md">
          <QuadGlowBackdrop dark />
          <div
            className="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-emerald-400/25 bg-[#0c1d1c]/95 p-6 space-y-5 max-h-[92vh] overflow-y-auto"
            style={{
              boxShadow:
                '0 0 40px rgba(52, 168, 83, 0.18), 0 0 60px rgba(66, 133, 244, 0.16), 0 25px 50px -12px rgba(0, 0, 0, 0.65)',
            }}
          >
            <div className="-mx-6 -mt-6">
              <QuadAccentBar />
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                10% Commission Lock · Admin Approval Required
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-white">
                Pay Commission to Unlock Rides
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {isVerifyingLockStatus
                  ? 'Verifying commission status before unlocking rides...'
                  : 'Scan the QR code below with any UPI app and enter the exact commission amount, then confirm payment for Admin CRM approval.'}
              </p>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-sky-400/20 bg-[#081414] px-4 py-3.5">
              <span className="text-xs font-semibold text-sky-200/80">
                10% Commission Due
              </span>
              <span className="font-mono text-2xl font-bold text-emerald-300 tabular-nums">
                {isVerifyingLockStatus
                  ? '...'
                  : `${APP_CONFIG.currencySymbol}${commissionAmount}`}
              </span>
            </div>

            <div
              className="flex flex-col items-center rounded-2xl border border-emerald-500/25 bg-white p-4 text-slate-900 space-y-2.5"
              style={{
                boxShadow:
                  '0 0 28px rgba(52, 168, 83, 0.22), 0 0 28px rgba(66, 133, 244, 0.18)',
              }}
            >
              <img
                src={COMMISSION_QR_PATH}
                alt="Commission Payment QR Code"
                className="h-52 w-52 rounded-xl object-contain"
              />
              <p className="text-center font-mono text-xs font-semibold text-slate-700 break-all">
                UPI ID: {COMMISSION_UPI_ID}
              </p>
              <p className="text-center text-[11px] text-slate-500">
                Pay{' '}
                <strong>
                  {isVerifyingLockStatus
                    ? 'pending commission'
                    : `${APP_CONFIG.currencySymbol}${commissionAmount}`}
                </strong>{' '}
                via GPay / PhonePe / Paytm / BHIM
              </p>
            </div>

            {captainProfile?.commissionStatus === 'pending_admin_approval' ? (
              <div className="rounded-2xl border border-sky-400/35 bg-sky-950/60 px-4 py-3 text-xs font-medium text-sky-200">
                Payment submitted ({captainProfile.commissionPaymentRef || 'QR'}). Waiting for Admin CRM approval to unlock new rides.
              </div>
            ) : (
              <button
                type="button"
                disabled={submittingCommission || isVerifyingLockStatus}
                onClick={handleMarkPaymentSubmitted}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 px-5 text-sm font-bold text-white transition hover:from-emerald-500 hover:to-sky-500 disabled:opacity-60 cursor-pointer"
                style={{
                  boxShadow:
                    '0 0 24px rgba(52, 168, 83, 0.35), 0 0 24px rgba(66, 133, 244, 0.25)',
                }}
              >
                {isVerifyingLockStatus
                  ? 'Checking Lock Status...'
                  : submittingCommission
                    ? 'Submitting...'
                    : `I Have Paid ${APP_CONFIG.currencySymbol}${commissionAmount}`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Sticky Top Bar (Single-Row, 3-Zone, Earth Green + Blue + Moving RGB Glow) */}
      <header
        className="sticky top-0 z-30 border-b border-emerald-900/10 bg-white/88 backdrop-blur-md"
        style={{
          boxShadow:
            '0 4px 24px -6px rgba(16, 185, 129, 0.16), 0 4px 24px -6px rgba(66, 133, 244, 0.16)',
        }}
      >
        <QuadAccentBar />
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/icon.svg"
              alt={APP_CONFIG.appName}
              className="h-8 w-8 rounded-lg ring-2 ring-emerald-500/25"
              style={{
                boxShadow: '0 0 14px rgba(52, 168, 83, 0.25)',
              }}
            />
            <span className="font-display text-lg font-bold tracking-tight bg-gradient-to-r from-emerald-800 via-teal-700 to-sky-700 bg-clip-text text-transparent">
              {APP_CONFIG.appName}
            </span>
          </button>

          {!isCaptainUser && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <button
                type="button"
                onClick={() => setActiveView('home')}
                className={`whitespace-nowrap shrink-0 transition hover:text-emerald-800 cursor-pointer ${
                  activeView === 'home' ? 'font-bold text-emerald-700' : ''
                }`}
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => setActiveView('store')}
                className={`whitespace-nowrap shrink-0 transition hover:text-sky-800 cursor-pointer ${
                  activeView === 'store' ? 'font-bold text-sky-700' : ''
                }`}
              >
                Store
              </button>
              <button
                type="button"
                onClick={() => setActiveView('laundry')}
                className={`whitespace-nowrap shrink-0 transition hover:text-emerald-800 cursor-pointer ${
                  activeView === 'laundry' ? 'font-bold text-emerald-700' : ''
                }`}
              >
                Laundry
              </button>
              <button
                type="button"
                onClick={() => setActiveView('cabs')}
                className={`whitespace-nowrap shrink-0 transition hover:text-sky-800 cursor-pointer ${
                  activeView === 'cabs' ? 'font-bold text-sky-700' : ''
                }`}
              >
                Cabs
              </button>
              <button
                type="button"
                onClick={() => setActiveView('ambulance')}
                className={`whitespace-nowrap shrink-0 transition hover:text-red-700 cursor-pointer ${
                  activeView === 'ambulance' ? 'font-bold text-red-700' : ''
                }`}
              >
                SOS
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveView('admin')}
                  className={`whitespace-nowrap shrink-0 transition hover:text-emerald-800 cursor-pointer ${
                    activeView === 'admin' ? 'font-bold text-emerald-700' : ''
                  }`}
                >
                  Admin CRM
                </button>
              )}
            </nav>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-900/15 bg-white/90 px-3 text-xs font-semibold text-slate-700 hover:border-emerald-500/40 hover:bg-emerald-50/60 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="relative z-10 mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {pushBanner && (
          <div
            className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-50/95 via-sky-50/95 to-amber-50/70 px-4 py-3 text-xs text-slate-900 backdrop-blur-sm"
            style={{
              boxShadow: '0 0 24px rgba(52, 168, 83, 0.14)',
            }}
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <div>
                <p className="font-bold">{pushBanner.title}</p>
                <p className="text-slate-700">{pushBanner.body}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPushBanner(null)}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100/80 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {effectiveView === 'home' && (
          <HomeDashboard
            user={user}
            onNavigate={setActiveView}
            activeRide={activeRide}
            myLaundryOrders={myLaundryOrders}
            captainProfile={captainProfile}
            openSosCount={openSosCount}
          />
        )}
        {effectiveView === 'laundry' && !isCaptainUser && (
          <LaundryModule user={user} />
        )}
        {effectiveView === 'cabs' && <CabBookingModule user={user} />}
        {effectiveView === 'ambulance' && !isCaptainUser && (
          <AmbulanceModule user={user} />
        )}
        {effectiveView === 'admin' && isAdmin && <AdminCRM />}
      </main>

      {/* Embedded Full-Screen E-Commerce Store View */}
      {effectiveView === 'store' && !isCaptainUser && (
        <StoreWebView onBack={() => setActiveView('home')} />
      )}

      {/* Mobile Bottom Thumb-Zone Navigation Bar (Hidden for Captain) */}
      {!isCaptainUser && (
        <nav
          aria-label="Mobile Navigation"
          className={`fixed bottom-0 left-0 right-0 z-30 border-t border-emerald-900/10 bg-white/92 backdrop-blur-md md:hidden ${
            isAdmin ? 'grid grid-cols-5' : 'grid grid-cols-4'
          } h-16 pb-safe`}
          style={{
            boxShadow:
              '0 -6px 26px -6px rgba(52, 168, 83, 0.16), 0 -6px 26px -6px rgba(66, 133, 244, 0.14)',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className={`flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeView === 'home' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <Home className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('laundry')}
            className={`flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeView === 'laundry' ? 'text-emerald-700' : 'text-slate-500'
            }`}
          >
            <Shirt className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Laundry</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('cabs')}
            className={`flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeView === 'cabs' ? 'text-sky-700' : 'text-slate-500'
            }`}
          >
            <Car className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Cabs</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('ambulance')}
            className={`flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeView === 'ambulance' ? 'text-red-600' : 'text-slate-500'
            }`}
          >
            <Ambulance className="h-5 w-5" />
            <span className="text-[10px] font-semibold">SOS</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className={`flex flex-col items-center justify-center gap-1 cursor-pointer ${
                activeView === 'admin' ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              <ShieldCheck className="h-5 w-5" />
              <span className="text-[10px] font-semibold">Admin</span>
            </button>
          )}
        </nav>
      )}

      <FirebaseStatusModal
        open={showFirebaseModal}
        onClose={() => setShowFirebaseModal(false)}
      />
      <OfflineIndicator />
    </div>
  );
}
