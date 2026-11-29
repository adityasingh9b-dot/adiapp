import React, {useEffect, useState} from 'react';
import {
  ArrowRight,
  Database,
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
  onOpenFirebaseModal: () => void;
}

type AuthTab = 'signin' | 'register';

const QuadAccentBar: React.FC = () => (
  <div className="grid h-[3px] w-full grid-cols-4" aria-hidden="true">
    <span className="bg-[#4285F4]" />
    <span className="bg-[#EA4335]" />
    <span className="bg-[#FBBC05]" />
    <span className="bg-[#34A853]" />
  </div>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  onOpenFirebaseModal,
}) => {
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
            <button
              type="button"
              onClick={onOpenFirebaseModal}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-900/15 bg-white/90 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-500/40 hover:bg-emerald-50/60 cursor-pointer"
            >
              <Database className="h-3.5 w-3.5 text-emerald-700" />
              <span className="hidden sm:inline">Database Setup</span>
            </button>
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Campus Context Column (Deep Forest Earth + Ocean Glow) */}
          <section
            className="relative overflow-hidden flex flex-col justify-between rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-[#07261f] via-[#0a2e36] to-[#081d2b] p-6 text-white sm:p-8 lg:col-span-5"
            style={{
              boxShadow:
                '0 18px 40px -14px rgba(6, 78, 59, 0.45), 0 0 36px rgba(66, 133, 244, 0.16), 0 0 36px rgba(52, 168, 83, 0.16)',
            }}
          >
            {/* Ambient 4-Colour Corner Glows */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full blur-3xl opacity-45"
              style={{
                background:
                  'radial-gradient(circle, rgba(66,133,244,0.45) 0%, rgba(52,168,83,0.15) 70%, transparent 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-20 -left-16 h-56 w-56 rounded-full blur-3xl opacity-40"
              style={{
                background:
                  'radial-gradient(circle, rgba(52,168,83,0.45) 0%, rgba(251,188,5,0.15) 70%, transparent 100%)',
              }}
            />

            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-white/10 px-3 py-1 backdrop-blur-sm">
                <span className="flex items-center gap-1" aria-hidden="true">
                  <span className="h-2 w-2 rounded-full bg-[#4285F4]" />
                  <span className="h-2 w-2 rounded-full bg-[#EA4335]" />
                  <span className="h-2 w-2 rounded-full bg-[#FBBC05]" />
                  <span className="h-2 w-2 rounded-full bg-[#34A853]" />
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
                  <span className="h-2 w-2 rounded-full bg-[#FBBC05] shadow-[0_0_8px_#FBBC05]" />
                  Heera Campus Store
                </span>
                <span className="text-xs text-emerald-200/75">Embedded shopping</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2.5 font-medium text-white">
                  <span className="h-2 w-2 rounded-full bg-[#34A853] shadow-[0_0_8px_#34A853]" />
                  Dry Clean & Laundry
                </span>
                <span className="text-xs text-emerald-200/75">
                  Hostel pickup & live status
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2.5 font-medium text-white">
                  <span className="h-2 w-2 rounded-full bg-[#4285F4] shadow-[0_0_8px_#4285F4]" />
                  Cab, Auto & Co-Riders
                </span>
                <span className="text-xs text-emerald-200/75">±2 hr ride sharing</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2.5 font-medium text-white">
                  <span className="h-2 w-2 rounded-full bg-[#EA4335] shadow-[0_0_8px_#EA4335]" />
                  24×7 Ambulance SOS
                </span>
                <span className="text-xs text-emerald-200/75">
                  One-tap dial & GPS dispatch
                </span>
              </div>
            </div>
          </section>

          {/* Sign In & Register Card */}
          <section
            className="relative overflow-hidden rounded-3xl border border-emerald-900/12 bg-white/92 p-6 backdrop-blur-md sm:p-8 lg:col-span-7"
            style={{
              boxShadow:
                '0 18px 42px -16px rgba(15, 118, 110, 0.18), 0 0 32px rgba(66, 133, 244, 0.10), 0 0 32px rgba(52, 168, 83, 0.10)',
            }}
          >
            <div className="-mx-6 -mt-6 mb-6 sm:-mx-8 sm:-mt-8">
              <QuadAccentBar />
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-xl border border-emerald-900/10 bg-[#ebf4f1] p-1">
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
                className="mt-4 rounded-xl border border-red-300/70 bg-red-50/90 px-4 py-3 text-xs font-medium text-red-800 shadow-[0_0_16px_rgba(234,67,53,0.12)]"
              >
                {error}
              </div>
            )}

            {activeTab === 'signin' && (
              <form onSubmit={handleSignIn} className="mt-6 space-y-4">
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
              <form onSubmit={handleRegister} className="mt-6 space-y-4">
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
