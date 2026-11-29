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
            setActiveView('cabs');
            return;
          }
          const savedView = localStorage.getItem(
            SESSION_STORAGE_KEYS.activeView
          ) as AppView | null;
          if (savedView && (savedView !== 'admin' || restored.role === 'admin')) {
            setActiveView(savedView === 'store' ? 'home' : savedView);
          }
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
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-sm">
          <img
            src="/icon.svg"
            alt={APP_CONFIG.appName}
            className="h-7 w-7 rounded-lg"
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
      <>
        <AuthScreen
          onAuthenticated={(loggedInUser) => {
            setUser(loggedInUser);
            if (loggedInUser.role === 'captain') {
              setCachedCaptainLock(readCachedCaptainLock(loggedInUser.uid));
              setActiveView('cabs');
            } else if (loggedInUser.role === 'admin') {
              setActiveView('admin');
            } else {
              setActiveView('home');
            }
          }}
          onOpenFirebaseModal={() => setShowFirebaseModal(true)}
        />
        <FirebaseStatusModal
          open={showFirebaseModal}
          onClose={() => setShowFirebaseModal(false)}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isCaptainUser = user.role === 'captain';
  const isAdmin = user.role === 'admin' && !isCaptainUser;
  const effectiveView: AppView = isCaptainUser ? 'cabs' : activeView;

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
    <div className="min-h-screen bg-slate-50 pb-24 md:pb-10">
      {/* Full-Screen 10% Commission Lock Screen for Drivers (Fail-Closed) */}
      {isDriverCommissionLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-4 text-white backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-amber-400/40 bg-slate-900 p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
                10% Commission Lock · Admin Approval Required
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold">
                Pay Commission to Unlock Rides
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {isVerifyingLockStatus
                  ? 'Verifying commission status before unlocking rides...'
                  : 'Scan the QR code below with any UPI app and enter the exact commission amount, then confirm payment for Admin CRM approval.'}
              </p>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3.5">
              <span className="text-xs font-semibold text-slate-400">
                10% Commission Due
              </span>
              <span className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
                {isVerifyingLockStatus
                  ? '...'
                  : `${APP_CONFIG.currencySymbol}${commissionAmount}`}
              </span>
            </div>

            <div className="flex flex-col items-center rounded-2xl border border-slate-800 bg-white p-4 text-slate-900 space-y-2.5">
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
              <div className="rounded-2xl border border-blue-500/40 bg-blue-950/60 px-4 py-3 text-xs font-medium text-blue-200">
                Payment submitted ({captainProfile.commissionPaymentRef || 'QR'}). Waiting for Admin CRM approval to unlock new rides.
              </div>
            ) : (
              <button
                type="button"
                disabled={submittingCommission || isVerifyingLockStatus}
                onClick={handleMarkPaymentSubmitted}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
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

      {/* Sticky Top Bar (Single-Row, 3-Zone) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveView(isCaptainUser ? 'cabs' : 'home')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/icon.svg"
              alt={APP_CONFIG.appName}
              className="h-8 w-8 rounded-lg shadow-sm"
            />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              {APP_CONFIG.appName}
            </span>
          </button>

          {!isCaptainUser && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <button
                type="button"
                onClick={() => setActiveView('home')}
                className={`whitespace-nowrap shrink-0 transition hover:text-slate-900 cursor-pointer ${
                  activeView === 'home' ? 'font-bold text-blue-700' : ''
                }`}
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => setActiveView('store')}
                className={`whitespace-nowrap shrink-0 transition hover:text-slate-900 cursor-pointer ${
                  activeView === 'store' ? 'font-bold text-blue-700' : ''
                }`}
              >
                Store
              </button>
              <button
                type="button"
                onClick={() => setActiveView('laundry')}
                className={`whitespace-nowrap shrink-0 transition hover:text-slate-900 cursor-pointer ${
                  activeView === 'laundry' ? 'font-bold text-blue-700' : ''
                }`}
              >
                Laundry
              </button>
              <button
                type="button"
                onClick={() => setActiveView('cabs')}
                className={`whitespace-nowrap shrink-0 transition hover:text-slate-900 cursor-pointer ${
                  activeView === 'cabs' ? 'font-bold text-blue-700' : ''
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
                  className={`whitespace-nowrap shrink-0 transition hover:text-slate-900 cursor-pointer ${
                    activeView === 'admin' ? 'font-bold text-blue-700' : ''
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
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {pushBanner && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-700" />
              <div>
                <p className="font-bold">{pushBanner.title}</p>
                <p className="text-blue-800">{pushBanner.body}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPushBanner(null)}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {effectiveView === 'home' && !isCaptainUser && (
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
          className={`fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden ${
            isAdmin ? 'grid grid-cols-5' : 'grid grid-cols-4'
          } h-16 pb-safe`}
        >
          <button
            type="button"
            onClick={() => setActiveView('home')}
            className={`flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeView === 'home' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Home className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('laundry')}
            className={`flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeView === 'laundry' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <Shirt className="h-5 w-5" />
            <span className="text-[10px] font-semibold">Laundry</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('cabs')}
            className={`flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeView === 'cabs' ? 'text-blue-700' : 'text-slate-500'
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
                activeView === 'admin' ? 'text-blue-700' : 'text-slate-500'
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
