import React, {useEffect, useState} from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  User,
} from 'lucide-react';
import {APP_CONFIG} from '../config/appConfig';
import {
  ensureSeededAdminUser,
  loginCampusUser,
  registerCampusUser,
} from '../services/authService';
import type {UserProfile} from '../types';
import {PWAInstallButton} from './PWAInstallButton';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
  onOpenFirebaseModal?: () => void;
}

type AuthTab = 'signin' | 'register';

const RogRgbStyles: React.FC = () => (
  <style>{`
    @keyframes rogBarFlow {
      0% { background-position: 0% 50%; }
      50% { background-position: 100% 50%; }
      100% { background-position: 0% 50%; }
    }
    @keyframes rogOrbitA {
      0%, 100% {
        transform: translate3d(0px, 0px, 0) scale(1);
        filter: hue-rotate(0deg);
      }
      33% {
        transform: translate3d(38px, 26px, 0) scale(1.12);
        filter: hue-rotate(45deg);
      }
      66% {
        transform: translate3d(-24px, 42px, 0) scale(0.95);
        filter: hue-rotate(-35deg);
      }
    }
    @keyframes rogOrbitB {
      0%, 100% {
        transform: translate3d(0px, 0px, 0) scale(1);
        filter: hue-rotate(0deg);
      }
      33% {
        transform: translate3d(-36px, -28px, 0) scale(1.1);
        filter: hue-rotate(-50deg);
      }
      66% {
        transform: translate3d(28px, -18px, 0) scale(0.94);
        filter: hue-rotate(40deg);
      }
    }
    @keyframes rogCardAura {
      0%, 100% {
        box-shadow:
          0 18px 42px -16px rgba(15, 118, 110, 0.22),
          0 0 28px rgba(66, 133, 244, 0.22),
          0 0 42px rgba(52, 168, 83, 0.16);
      }
      25% {
        box-shadow:
          0 18px 42px -16px rgba(15, 118, 110, 0.22),
          0 0 28px rgba(52, 168, 83, 0.24),
          0 0 42px rgba(251, 188, 5, 0.18);
      }
      50% {
        box-shadow:
          0 18px 42px -16px rgba(15, 118, 110, 0.22),
          0 0 28px rgba(251, 188, 5, 0.22),
          0 0 42px rgba(234, 67, 53, 0.16);
      }
      75% {
        box-shadow:
          0 18px 42px -16px rgba(15, 118, 110, 0.22),
          0 0 28px rgba(234, 67, 53, 0.20),
          0 0 42px rgba(66, 133, 244, 0.20);
      }
    }
    @keyframes rogHeroAura {
      0%, 100% {
        box-shadow:
          0 20px 44px -14px rgba(6, 78, 59, 0.52),
          0 0 34px rgba(66, 133, 244, 0.28),
          0 0 48px rgba(52, 168, 83, 0.22);
      }
      33% {
        box-shadow:
          0 20px 44px -14px rgba(6, 78, 59, 0.52),
          0 0 34px rgba(52, 168, 83, 0.30),
          0 0 48px rgba(251, 188, 5, 0.22);
      }
      66% {
        box-shadow:
          0 20px 44px -14px rgba(6, 78, 59, 0.52),
          0 0 34px rgba(234, 67, 53, 0.26),
          0 0 48px rgba(66, 133, 244, 0.26);
      }
    }
    .rog-rgb-bar {
      background: linear-gradient(
        90deg,
        #4285F4,
        #34A853,
        #FBBC05,
        #EA4335,
        #4285F4,
        #34A853
      );
      background-size: 300% 100%;
      animation: rogBarFlow 6s ease-in-out infinite;
    }
    .rog-orbit-a {
      animation: rogOrbitA 10s ease-in-out infinite;
    }
    .rog-orbit-b {
      animation: rogOrbitB 12s ease-in-out infinite;
    }
    .rog-card-aura {
      animation: rogCardAura 9s ease-in-out infinite;
    }
    .rog-hero-aura {
      animation: rogHeroAura 9s ease-in-out infinite;
    }
  `}</style>
);

const QuadAccentBar: React.FC = () => (
  <div className="rog-rgb-bar h-[3px] w-full" aria-hidden="true" />
);

export const AuthScreen: React.FC<AuthScreenProps> = ({onAuthenticated}) => {
  const [activeTab, setActiveTab] = useState<AuthTab>('signin');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sign In state
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state (direct user registration)
  const [fullName, setFullName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');

  useEffect(() => {
    void ensureSeededAdminUser().catch(() => {
      // Ignore transient network errors on mount
    });
  }, []);

  const switchTab = (tab: AuthTab) => {
    setActiveTab(tab);
    setError(null);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const user = await loginCampusUser(identifier, loginPassword);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const user = await registerCampusUser({
        name: fullName,
        email: signupEmail,
        phone: signupPhone,
        password: signupPassword,
        role: 'rider',
      });
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-transparent">
      <RogRgbStyles />

      <header
        className="sticky top-0 z-20 w-full border-b border-emerald-900/10 bg-white/88 backdrop-blur-md"
        style={{
          boxShadow:
            '0 4px 24px -6px rgba(16, 185, 129, 0.14), 0 4px 24px -6px rgba(66, 133, 244, 0.14)',
        }}
      >
        <QuadAccentBar />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt={APP_CONFIG.appName}
              className="h-9 w-9 rounded-xl ring-2 ring-emerald-500/25"
              style={{
                boxShadow: '0 0 16px rgba(52, 168, 83, 0.25)',
              }}
            />
            <span className="font-display text-lg font-bold tracking-tight bg-gradient-to-r from-emerald-800 via-teal-700 to-sky-700 bg-clip-text text-transparent">
              {APP_CONFIG.appName}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Campus Context Column (Deep Forest Earth + Moving ROG RGB Glow) */}
          <section className="rog-hero-aura relative overflow-hidden flex flex-col justify-between rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-[#07261f] via-[#0a2e36] to-[#081d2b] p-6 text-white sm:p-8 lg:col-span-5">
            {/* Moving 4-Colour RGB Aura Orbs */}
            <div
              aria-hidden="true"
              className="rog-orbit-a pointer-events-none absolute -top-20 -right-20 h-60 w-60 rounded-full blur-3xl opacity-55"
              style={{
                background:
                  'radial-gradient(circle, rgba(66,133,244,0.55) 0%, rgba(52,168,83,0.22) 65%, transparent 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="rog-orbit-b pointer-events-none absolute -bottom-20 -left-16 h-60 w-60 rounded-full blur-3xl opacity-50"
              style={{
                background:
                  'radial-gradient(circle, rgba(52,168,83,0.52) 0%, rgba(251,188,5,0.22) 65%, transparent 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="rog-orbit-a pointer-events-none absolute top-1/2 left-1/3 h-44 w-44 -translate-y-1/2 rounded-full blur-3xl opacity-35"
              style={{
                background:
                  'radial-gradient(circle, rgba(234,67,53,0.45) 0%, rgba(66,133,244,0.18) 70%, transparent 100%)',
              }}
            />

            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-white/10 px-3 py-1 backdrop-blur-sm">
                <span className="flex items-center gap-1" aria-hidden="true">
                  <span className="h-2 w-2 rounded-full bg-[#4285F4] animate-pulse" />
                  <span className="h-2 w-2 rounded-full bg-[#EA4335] animate-pulse [animation-delay:300ms]" />
                  <span className="h-2 w-2 rounded-full bg-[#FBBC05] animate-pulse [animation-delay:600ms]" />
                  <span className="h-2 w-2 rounded-full bg-[#34A853] animate-pulse [animation-delay:900ms]" />
                </span>
                <p className="text-xs font-semibold tracking-wide text-emerald-200">
                  {APP_CONFIG.campusName} · {APP_CONFIG.campusSubtitle}
                </p>
              </div>

              <h1 className="mt-4 font-display text-3xl font-bold leading-tight text-balance sm:text-4xl">
                One campus app for rides, laundry, shopping, and SOS.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-emerald-100/80">
                Built for verified{' '}
                <span className="font-mono font-medium text-sky-200">
                  {APP_CONFIG.allowedEmailDomain}
                </span>{' '}
                students and faculty.
              </p>
            </div>

            <div className="relative z-10 mt-8 space-y-4 border-t border-emerald-300/15 pt-6 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2.5 font-medium text-white">
                  <span className="h-2 w-2 rounded-full bg-[#FBBC05] shadow-[0_0_10px_#FBBC05]" />
                  Heera Campus Store
                </span>
                <span className="text-xs text-emerald-200/75">Embedded shopping</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2.5 font-medium text-white">
                  <span className="h-2 w-2 rounded-full bg-[#34A853] shadow-[0_0_10px_#34A853]" />
                  Dry Clean & Laundry
                </span>
                <span className="text-xs text-emerald-200/75">
                  Hostel pickup & live status
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2.5 font-medium text-white">
                  <span className="h-2 w-2 rounded-full bg-[#4285F4] shadow-[0_0_10px_#4285F4]" />
                  Cab, Auto & Co-Riders
                </span>
                <span className="text-xs text-emerald-200/75">±2 hr ride sharing</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2.5 font-medium text-white">
                  <span className="h-2 w-2 rounded-full bg-[#EA4335] shadow-[0_0_10px_#EA4335]" />
                  24×7 Ambulance SOS
                </span>
                <span className="text-xs text-emerald-200/75">
                  One-tap dial & GPS dispatch
                </span>
              </div>
            </div>
          </section>

          {/* Sign In & Register Card with Moving RGB Rim Glow */}
          <section className="rog-card-aura relative overflow-hidden rounded-3xl border border-emerald-900/12 bg-white/92 p-6 backdrop-blur-md sm:p-8 lg:col-span-7">
            {/* Subtle drifting background RGB blobs inside card */}
            <div
              aria-hidden="true"
              className="rog-orbit-b pointer-events-none -top-16 -right-16 absolute h-48 w-48 rounded-full blur-3xl opacity-25"
              style={{
                background:
                  'radial-gradient(circle, rgba(66,133,244,0.45) 0%, rgba(52,168,83,0.2) 70%, transparent 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="rog-orbit-a pointer-events-none -bottom-16 -left-16 absolute h-48 w-48 rounded-full blur-3xl opacity-25"
              style={{
                background:
                  'radial-gradient(circle, rgba(52,168,83,0.45) 0%, rgba(251,188,5,0.2) 70%, transparent 100%)',
              }}
            />

            <div className="-mx-6 -mt-6 mb-6 sm:-mx-8 sm:-mt-8">
              <QuadAccentBar />
            </div>

            <div className="relative z-10 grid grid-cols-2 gap-1 rounded-xl border border-emerald-900/10 bg-[#ebf4f1] p-1">
              <button
                type="button"
                onClick={() => switchTab('signin')}
                className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'signin'
                    ? 'bg-white text-emerald-900 shadow-sm ring-1 ring-emerald-500/20'
                    : 'text-slate-600 hover:text-emerald-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'register'
                    ? 'bg-white text-sky-900 shadow-sm ring-1 ring-sky-500/20'
                    : 'text-slate-600 hover:text-sky-900'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="relative z-10 mt-4 rounded-xl border border-red-300/70 bg-red-50/90 px-4 py-3 text-xs font-medium text-red-800 shadow-[0_0_16px_rgba(234,67,53,0.12)]"
              >
                {error}
              </div>
            )}

            {activeTab === 'signin' && (
              <form onSubmit={handleSignIn} className="relative z-10 mt-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Sign in to {APP_CONFIG.appName}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Use your {APP_CONFIG.allowedEmailDomain} email or 10-digit mobile number.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Email or 10-Digit Mobile
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700/70" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={`rollnumber${APP_CONFIG.allowedEmailDomain} or 9876543210`}
                      className="h-12 w-full rounded-xl border border-emerald-900/15 bg-[#f4faf8] pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-700/70" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-12 w-full rounded-xl border border-emerald-900/15 bg-[#f4faf8] pl-10 pr-12 text-sm text-slate-900 outline-none transition focus:border-sky-600 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-emerald-100/60 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 px-5 text-sm font-semibold text-white transition hover:from-emerald-500 hover:to-sky-500 disabled:opacity-60 cursor-pointer"
                  style={{
                    boxShadow:
                      '0 8px 22px -6px rgba(52, 168, 83, 0.42), 0 8px 22px -6px rgba(66, 133, 244, 0.35)',
                  }}
                >
                  <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}

            {activeTab === 'register' && (
              <form onSubmit={handleRegister} className="relative z-10 mt-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Create Campus Account
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Register with your {APP_CONFIG.allowedEmailDomain} email for instant access.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Full Name
                    </label>
                    <div className="relative mt-1.5">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700/70" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className="h-12 w-full rounded-xl border border-emerald-900/15 bg-[#f4faf8] pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      10-Digit Mobile Number
                    </label>
                    <div className="relative mt-1.5">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-700/70" />
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        inputMode="numeric"
                        value={signupPhone}
                        onChange={(e) =>
                          setSignupPhone(e.target.value.replace(/\D/g, ''))
                        }
                        placeholder="9876543210"
                        className="h-12 w-full rounded-xl border border-emerald-900/15 bg-[#f4faf8] pl-10 pr-4 font-mono text-sm text-slate-900 outline-none transition focus:border-sky-600 focus:bg-white focus:ring-2 focus:ring-sky-500/20 tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Campus Email ({APP_CONFIG.allowedEmailDomain})
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700/70" />
                    <input
                      type="email"
                      required
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder={`rollnumber${APP_CONFIG.allowedEmailDomain}`}
                      className="h-12 w-full rounded-xl border border-emerald-900/15 bg-[#f4faf8] pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Set Password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-700/70" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Minimum 4 characters"
                      className="h-12 w-full rounded-xl border border-emerald-900/15 bg-[#f4faf8] pl-10 pr-12 text-sm text-slate-900 outline-none transition focus:border-sky-600 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-emerald-100/60 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 px-5 text-sm font-semibold text-white transition hover:from-emerald-500 hover:to-sky-500 disabled:opacity-60 cursor-pointer"
                  style={{
                    boxShadow:
                      '0 8px 22px -6px rgba(52, 168, 83, 0.42), 0 8px 22px -6px rgba(66, 133, 244, 0.35)',
                  }}
                >
                  <span>{loading ? 'Creating Account...' : 'Create Account'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
