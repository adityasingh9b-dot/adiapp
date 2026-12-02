import React, {useEffect, useMemo, useState} from 'react';
import type {LucideIcon} from 'lucide-react';
import {
  Car,
  CheckCircle2,
  Home,
  LogOut,
  MessageCircle,
  ShieldCheck,
  Shirt,
  ShoppingBag,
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
import {
  listenForegroundFcm,
  registerAndSaveFcmToken,
} from './services/fcmService';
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
const HELP_WHATSAPP_URL =
  'https://wa.me/919369250645?text=' +
  encodeURIComponent('Hello Aditya! I need help regarding AdiAPP.');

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

// Google four-colour palette on black
const ACCENT = {
  home: '#e4e4e7',
  store: '#FBBC05',
  laundry: '#34A853',
  cabs: '#4285F4',
  sos: '#EA4335',
  admin: '#e4e4e7',
} as const;

const AppRgbStyles: React.FC = () => (
  <style>{`
    @keyframes rgbShellFlow {
      0%, 100% { background-position: 0% 50%; }
      50% { background-position: 100% 50%; }
    }
    @keyframes rgbShellSpin { to { transform: rotate(360deg); } }
    @keyframes rgbShellPulse {
      0%, 100% { opacity: 0.5; }
      50% { opacity: 0.85; }
    }
    @keyframes rgbShellDriftA {
      0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
      50% { transform: translate3d(40px, 30px, 0) scale(1.12); }
    }
    @keyframes rgbShellDriftB {
      0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
      50% { transform: translate3d(-36px, -28px, 0) scale(0.95); }
    }

    .rgb-shell-bar {
      height: 3px;
      width: 100%;
      background: linear-gradient(90deg, #4285F4, #34A853, #FBBC05, #EA4335, #4285F4, #34A853);
      background-size: 300% 100%;
      animation: rgbShellFlow 7s ease-in-out infinite;
    }
    .rgb-shell-text {
      background: linear-gradient(90deg, #4285F4, #34A853, #FBBC05, #EA4335, #4285F4, #34A853);
      background-size: 300% 100%;
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      animation: rgbShellFlow 8s ease-in-out infinite;
    }

    /* Rotating RGB rim with glow */
    .rgb-shell-rim { position: relative; isolation: isolate; border-radius: 1.5rem; }
    .rgb-shell-clip {
      position: absolute;
      inset: 0;
      overflow: hidden;
      border-radius: inherit;
      pointer-events: none;
    }
    .rgb-shell-clip::before {
      content: "";
      position: absolute;
      inset: -60%;
      background: conic-gradient(from 0deg, #4285F4, #34A853, #FBBC05, #EA4335, #4285F4);
      animation: rgbShellSpin 9s linear infinite;
    }
    .rgb-shell-line { z-index: 0; }
    .rgb-shell-glow {
      position: absolute;
      inset: -12px;
      z-index: -1;
      border-radius: inherit;
      filter: blur(20px);
      opacity: 0.6;
      pointer-events: none;
      animation: rgbShellPulse 6s ease-in-out infinite;
    }
    .rgb-shell-surface {
      position: relative;
      z-index: 1;
      margin: 1px;
      border-radius: calc(1.5rem - 1px);
      background: #0a0a0c;
    }

    .rgb-shell-grid {
      background-image:
        linear-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
      background-size: 44px 44px;
      -webkit-mask-image: radial-gradient(ellipse at top, #000 25%, transparent 75%);
      mask-image: radial-gradient(ellipse at top, #000 25%, transparent 75%);
    }
    .rgb-shell-drift-a { animation: rgbShellDriftA 14s ease-in-out infinite; }
    .rgb-shell-drift-b { animation: rgbShellDriftB 17s ease-in-out infinite; }

    .rgb-shell-btn {
      color: #fff;
      border: 1.5px solid transparent;
      background:
        linear-gradient(#0b0b0d, #0b0b0d) padding-box,
        linear-gradient(90deg, #4285F4, #34A853, #FBBC05, #EA4335, #4285F4, #34A853) border-box;
      background-size: auto, 300% 100%;
      animation: rgbShellFlow 6s ease-in-out infinite;
      box-shadow: 0 8px 26px -8px rgba(66, 133, 244, 0.55), 0 8px 26px -8px rgba(52, 168, 83, 0.45);
      transition: transform 0.2s ease, box-shadow 0.3s ease;
      cursor: pointer;
    }
    .rgb-shell-btn:hover:not(:disabled) { transform: translateY(-1px); }
    .rgb-shell-btn:disabled { cursor: not-allowed; }

    @media (prefers-reduced-motion: reduce) {
      .rgb-shell-bar, .rgb-shell-text, .rgb-shell-clip::before, .rgb-shell-glow,
      .rgb-shell-drift-a, .rgb-shell-drift-b, .rgb-shell-btn { animation: none; }
    }
  `}</style>
);

const QuadAccentBar: React.FC = () => (
  <div className="rgb-shell-bar" aria-hidden="true" />
);

const RgbCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  surfaceClassName?: string;
  glow?: boolean;
}> = ({children, className = '', surfaceClassName = '', glow = true}) => (
  <div className={`rgb-shell-rim ${className}`}>
    {glow && (
      <span className="rgb-shell-glow" aria-hidden="true">
        <span className="rgb-shell-clip" />
      </span>
    )}
    <span className="rgb-shell-clip rgb-shell-line" aria-hidden="true" />
    <div className={`rgb-shell-surface ${surfaceClassName}`}>{children}</div>
  </div>
);

const QuadGlowBackdrop: React.FC<{dark?: boolean}> = ({dark = false}) => (
  <div
    aria-hidden="true"
    className={`pointer-events-none fixed inset-0 z-0 overflow-hidden ${
      dark ? 'opacity-40' : 'opacity-70'
    }`}
  >
    <div className="rgb-shell-grid absolute inset-0" />
    <div
      className="rgb-shell-drift-a absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full blur-3xl"
      style={{background: 'radial-gradient(circle, rgba(66,133,244,0.45), transparent 70%)'}}
    />
    <div
      className="rgb-shell-drift-b absolute -right-32 top-20 h-[26rem] w-[26rem] rounded-full blur-3xl"
      style={{background: 'radial-gradient(circle, rgba(234,67,53,0.32), transparent 70%)'}}
    />
    <div
      className="rgb-shell-drift-b absolute bottom-0 left-1/4 h-[24rem] w-[24rem] rounded-full blur-3xl"
      style={{background: 'radial-gradient(circle, rgba(52,168,83,0.34), transparent 70%)'}}
    />
    <div
      className="rgb-shell-drift-a absolute -bottom-32 right-1/4 h-[22rem] w-[22rem] rounded-full blur-3xl"
      style={{background: 'radial-gradient(circle, rgba(251,188,5,0.26), transparent 70%)'}}
    />
  </div>
);

const NavButton: React.FC<{
  active: boolean;
  accent: string;
  onClick: () => void;
  children: React.ReactNode;
}> = ({active, accent, onClick, children}) => (
  <button
    type="button"
    onClick={onClick}
    className={`group relative shrink-0 whitespace-nowrap py-1 text-sm font-medium transition-colors cursor-pointer ${
      active ? 'text-white' : 'text-zinc-400 hover:text-zinc-100'
    }`}
  >
    {children}
    <span
      aria-hidden="true"
      className={`absolute -bottom-1.5 left-0 h-[2px] w-full origin-left rounded-full transition-transform duration-300 ${
        active ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
      }`}
      style={{background: accent, boxShadow: `0 0 10px ${accent}`}}
    />
  </button>
);

const MobileNavButton: React.FC<{
  active: boolean;
  accent: string;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}> = ({active, accent, icon: Icon, label, onClick}) => (
  <button
    type="button"
    onClick={onClick}
    className="relative flex cursor-pointer flex-col items-center justify-center gap-1 transition-colors"
    style={{color: active ? accent : '#71717a'}}
  >
    <span
      aria-hidden="true"
      className="absolute top-0 h-[2px] w-8 rounded-full transition-opacity duration-300"
      style={{background: accent, boxShadow: `0 0 12px ${accent}`, opacity: active ? 1 : 0}}
    />
    <Icon className="h-5 w-5" />
    <span className="text-[10px] font-semibold tracking-wide">{label}</span>
  </button>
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

  const isCaptainUser = user?.role === 'captain';

  const handleNavigate = (view: AppView) => {
    if (isCaptainUser) {
      setActiveView('cabs');
      return;
    }
    setActiveView(view);
  };

  useEffect(() => {
    restoreSession()
      .then((restored) => {
        if (restored) {
          setUser(restored);
          if (restored.role === 'captain') {
            setCachedCaptainLock(readCachedCaptainLock(restored.uid));
            setActiveView('cabs');
          } else {
            setActiveView('home');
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

    void registerAndSaveFcmToken(user.uid, user.role);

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

    let active = true;
    let cleanupFcm: (() => void) | undefined;
    void listenForegroundFcm((title, body) => {
      if (active) {
        setPushBanner({title, body});
      }
    }).then((unsub) => {
      if (active) {
        cleanupFcm = unsub;
      } else {
        unsub();
      }
    });

    return () => {
      active = false;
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
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#050507] text-zinc-100">
        <AppRgbStyles />
        <QuadGlowBackdrop />
        <RgbCard className="relative z-10 w-72" surfaceClassName="flex items-center gap-3 px-5 py-4">
          <img
            src="/icon.svg"
            alt={APP_CONFIG.appName}
            className="h-8 w-8 rounded-lg ring-1 ring-white/15"
          />
          <span className="font-display text-sm font-semibold text-zinc-100">
            Loading {APP_CONFIG.appName}...
          </span>
          <span className="ml-auto h-4 w-4 animate-spin rounded-full border-2 border-white/15 border-t-emerald-400" />
        </RgbCard>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative min-h-screen bg-black text-zinc-100">
        <AppRgbStyles />
        <div className="relative z-10">
          <AuthScreen
            onAuthenticated={(loggedInUser) => {
              setUser(loggedInUser);
              if (loggedInUser.role === 'captain') {
                setCachedCaptainLock(readCachedCaptainLock(loggedInUser.uid));
                setActiveView('cabs');
              } else {
                setActiveView('home');
              }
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
    <div className="relative min-h-screen overflow-x-hidden bg-[#050507] pb-24 text-zinc-100 md:pb-10">
      <AppRgbStyles />
      <QuadGlowBackdrop />

      {/* Full-screen 10% commission lock for drivers (fail-closed) */}
      {isDriverCommissionLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 text-white backdrop-blur-md">
          <QuadGlowBackdrop dark />
          <div className="relative z-10 w-full max-w-md">
            <RgbCard surfaceClassName="max-h-[92vh] space-y-5 overflow-y-auto p-6">
              <div className="-mx-6 -mt-6 overflow-hidden rounded-t-[1.4rem]">
                <QuadAccentBar />
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-300">
                  10% Commission Lock · Admin Approval Required
                </p>
                <h2 className="font-display mt-1.5 text-2xl font-bold text-white">
                  Pay Commission to Unlock Rides
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                  {isVerifyingLockStatus
                    ? 'Verifying commission status before unlocking rides...'
                    : 'Scan the QR code below with any UPI app and enter the exact commission amount, then confirm payment for Admin CRM approval.'}
                </p>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3.5">
                <span className="text-xs font-semibold text-zinc-400">
                  10% Commission Due
                </span>
                <span className="rgb-shell-text font-mono text-2xl font-bold tabular-nums">
                  {isVerifyingLockStatus
                    ? '...'
                    : `${APP_CONFIG.currencySymbol}${commissionAmount}`}
                </span>
              </div>

              {/* QR stays white so UPI scanners can read it */}
              <div className="flex flex-col items-center space-y-2.5 rounded-2xl bg-white p-4 text-slate-900 shadow-[0_0_36px_rgba(66,133,244,0.28)]">
                <img
                  src={COMMISSION_QR_PATH}
                  alt="Commission Payment QR Code"
                  className="h-52 w-52 rounded-xl object-contain"
                />
                <p className="break-all text-center font-mono text-xs font-semibold text-slate-700">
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
                <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 px-4 py-3 text-xs font-medium text-sky-200">
                  Payment submitted ({captainProfile.commissionPaymentRef || 'QR'}). Waiting for Admin CRM approval to unlock new rides.
                </div>
              ) : (
                <button
                  type="button"
                  disabled={submittingCommission || isVerifyingLockStatus}
                  onClick={handleMarkPaymentSubmitted}
                  className="rgb-shell-btn flex h-12 w-full items-center justify-center rounded-xl px-5 text-sm font-bold disabled:opacity-60"
                >
                  {isVerifyingLockStatus
                    ? 'Checking Lock Status...'
                    : submittingCommission
                      ? 'Submitting...'
                      : `I Have Paid ${APP_CONFIG.currencySymbol}${commissionAmount}`}
                </button>
              )}
            </RgbCard>
          </div>
        </div>
      )}

      {/* Sticky top bar */}
      <header
        className="sticky top-0 z-30 border-b border-white/10 bg-black/70 backdrop-blur-xl"
        style={{boxShadow: '0 12px 40px -22px rgba(66, 133, 244, 0.55)'}}
      >
        <QuadAccentBar />
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="flex shrink-0 cursor-pointer items-center gap-3 whitespace-nowrap"
          >
            <img
              src="/icon.svg"
              alt={APP_CONFIG.appName}
              className="h-8 w-8 rounded-lg ring-1 ring-white/15"
              style={{boxShadow: '0 0 14px rgba(52, 168, 83, 0.35)'}}
            />
            <span className="rgb-shell-text font-display text-lg font-bold tracking-tight">
              {APP_CONFIG.appName}
            </span>
          </button>

          {!isCaptainUser && (
            <nav className="hidden items-center gap-7 md:flex">
              <NavButton active={activeView === 'home'} accent={ACCENT.home} onClick={() => handleNavigate('home')}>
                Home
              </NavButton>
              <NavButton active={activeView === 'store'} accent={ACCENT.store} onClick={() => handleNavigate('store')}>
                Store
              </NavButton>
              <NavButton active={activeView === 'laundry'} accent={ACCENT.laundry} onClick={() => handleNavigate('laundry')}>
                Laundry
              </NavButton>
              <NavButton active={activeView === 'cabs'} accent={ACCENT.cabs} onClick={() => handleNavigate('cabs')}>
                Cabs
              </NavButton>
              <NavButton active={activeView === 'ambulance'} accent={ACCENT.sos} onClick={() => handleNavigate('ambulance')}>
                SOS
              </NavButton>
              {isAdmin && (
                <NavButton active={activeView === 'admin'} accent={ACCENT.admin} onClick={() => handleNavigate('admin')}>
                  Admin CRM
                </NavButton>
              )}
            </nav>
          )}

          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton compact />
            <a
              href={HELP_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-200 transition hover:border-emerald-400/50 hover:bg-emerald-500/20"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-300" />
              <span>Help</span>
            </a>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-semibold text-zinc-200 transition hover:border-white/20 hover:bg-white/10"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {pushBanner && (
          <RgbCard glow={false} className="mb-4" surfaceClassName="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <p className="text-xs font-bold text-white">{pushBanner.title}</p>
                <p className="text-xs text-zinc-400">{pushBanner.body}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPushBanner(null)}
              className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-emerald-300 hover:bg-white/5"
            >
              Dismiss
            </button>
          </RgbCard>
        )}

        {effectiveView === 'home' && !isCaptainUser && (
          <HomeDashboard
            user={user}
            onNavigate={handleNavigate}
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

      {effectiveView === 'store' && !isCaptainUser && (
        <StoreWebView onBack={() => handleNavigate('home')} />
      )}

      {/* Mobile bottom navigation (hidden for captain) */}
      {!isCaptainUser && (
        <nav
          aria-label="Mobile Navigation"
          className={`fixed bottom-0 left-0 right-0 z-30 h-16 border-t border-white/10 bg-black/85 pb-safe backdrop-blur-xl md:hidden ${
            isAdmin ? 'grid grid-cols-5' : 'grid grid-cols-4'
          }`}
          style={{boxShadow: '0 -10px 30px -12px rgba(66, 133, 244, 0.35)'}}
        >
          <span aria-hidden="true" className="rgb-shell-bar pointer-events-none absolute inset-x-0 -top-px" />
          <MobileNavButton active={activeView === 'home'} accent={ACCENT.home} icon={Home} label="Home" onClick={() => handleNavigate('home')} />
          <MobileNavButton active={activeView === 'laundry'} accent={ACCENT.laundry} icon={Shirt} label="Laundry" onClick={() => handleNavigate('laundry')} />
          <MobileNavButton active={activeView === 'cabs'} accent={ACCENT.cabs} icon={Car} label="Cabs" onClick={() => handleNavigate('cabs')} />
          <MobileNavButton active={activeView === 'store'} accent={ACCENT.store} icon={ShoppingBag} label="Store" onClick={() => handleNavigate('store')} />
          {isAdmin && (
            <MobileNavButton active={activeView === 'admin'} accent={ACCENT.admin} icon={ShieldCheck} label="Admin" onClick={() => handleNavigate('admin')} />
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

