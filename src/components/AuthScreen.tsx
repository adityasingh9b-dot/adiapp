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

// Google four-colour light: blue, red, yellow, green
const RGB = ['#4285F4', '#EA4335', '#FBBC05', '#34A853'];

const HERO_ITEMS = [
  {color: '#FBBC05', title: 'Heera Campus Store', hint: 'Embedded shopping'},
  {color: '#34A853', title: 'Dry Clean & Laundry', hint: 'Hostel pickup & live status'},
  {color: '#4285F4', title: 'Cab, Auto & Co-Riders', hint: '±2 hr ride sharing'},
  {color: '#EA4335', title: '24×7 Ambulance SOS', hint: 'One-tap dial & GPS dispatch'},
];

const inputBase =
  'h-12 w-full rounded-xl border border-white/10 bg-zinc-900/80 pl-10 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition focus:bg-zinc-900 focus:ring-2';
const iconBase =
  'pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2';
const labelBase = 'block text-xs font-semibold text-zinc-300';
const tabBase =
  'min-h-[42px] whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-all cursor-pointer';

const RogRgbStyles: React.FC = () => (
  <style>{`
    @keyframes rogBarFlow {
      0% { background-position: 0% 50%; }
      50% { background-position: 100% 50%; }
      100% { background-position: 0% 50%; }
    }
    @keyframes rogOrbitA {
      0%, 100% { transform: translate3d(0, 0, 0) scale(1); filter: hue-rotate(0deg); }
      33% { transform: translate3d(38px, 26px, 0) scale(1.12); filter: hue-rotate(60deg); }
      66% { transform: translate3d(-24px, 42px, 0) scale(0.95); filter: hue-rotate(-40deg); }
    }
    @keyframes rogOrbitB {
      0%, 100% { transform: translate3d(0, 0, 0) scale(1); filter: hue-rotate(0deg); }
      33% { transform: translate3d(-36px, -28px, 0) scale(1.1); filter: hue-rotate(-60deg); }
      66% { transform: translate3d(28px, -18px, 0) scale(0.94); filter: hue-rotate(50deg); }
    }
    @keyframes rogCardAura {
      0%, 100% { box-shadow: 0 18px 42px -16px rgba(16, 185, 129, 0.18), 0 0 28px rgba(66, 133, 244, 0.28), 0 0 42px rgba(52, 168, 83, 0.18); }
      25% { box-shadow: 0 18px 42px -16px rgba(16, 185, 129, 0.18), 0 0 28px rgba(52, 168, 83, 0.3), 0 0 42px rgba(251, 188, 5, 0.2); }
      50% { box-shadow: 0 18px 42px -16px rgba(16, 185, 129, 0.18), 0 0 28px rgba(251, 188, 5, 0.26), 0 0 42px rgba(234, 67, 53, 0.2); }
      75% { box-shadow: 0 18px 42px -16px rgba(16, 185, 129, 0.18), 0 0 28px rgba(234, 67, 53, 0.24), 0 0 42px rgba(66, 133, 244, 0.24); }
    }
    @keyframes rogHeroAura {
      0%, 100% { box-shadow: 0 20px 44px -14px rgba(6, 78, 59, 0.6), 0 0 34px rgba(66, 133, 244, 0.3), 0 0 48px rgba(52, 168, 83, 0.24); }
      33% { box-shadow: 0 20px 44px -14px rgba(6, 78, 59, 0.6), 0 0 34px rgba(52, 168, 83, 0.32), 0 0 48px rgba(251, 188, 5, 0.24); }
      66% { box-shadow: 0 20px 44px -14px rgba(6, 78, 59, 0.6), 0 0 34px rgba(234, 67, 53, 0.28), 0 0 48px rgba(66, 133, 244, 0.28); }
    }
    @keyframes rogLed {
      0%, 100% { opacity: 0.35; }
      50% { opacity: 1; }
    }
    .rog-rgb-bar {
      background: linear-gradient(90deg, #4285F4, #34A853, #FBBC05, #EA4335, #4285F4, #34A853);
      background-size: 300% 100%;
      animation: rogBarFlow 6s ease-in-out infinite;
    }
    .rog-orbit-a { animation: rogOrbitA 10s ease-in-out infinite; }
    .rog-orbit-b { animation: rogOrbitB 12s ease-in-out infinite; }
    .rog-card-aura { animation: rogCardAura 9s ease-in-out infinite; }
    .rog-hero-aura { animation: rogHeroAura 9s ease-in-out infinite; }
    .rog-led { animation: rogLed 2.4s ease-in-out infinite; }
    @media (prefers-reduced-motion: reduce) {
      .rog-rgb-bar, .rog-orbit-a, .rog-orbit-b, .rog-card-aura, .rog-hero-aura, .rog-led { animation: none; }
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

  const eyeToggle = (
    <button
      type="button"
      onClick={() => setShowPassword((prev) => !prev)}
      className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
      aria-label={showPassword ? 'Hide password' : 'Show password'}
    >
      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );

  return (
    <div className="relative flex min-h-screen flex-col bg-black text-zinc-100">
      <RogRgbStyles />

      {/* Page-wide ambient RGB light on black */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="rog-orbit-a absolute -left-40 -top-40 h-[30rem] w-[30rem] opacity-40">
          <div
            className="h-full w-full rounded-full blur-3xl"
            style={{background: 'radial-gradient(circle, rgba(66,133,244,0.6) 0%, rgba(52,168,83,0.2) 60%, transparent 100%)'}}
          />
        </div>
        <div className="rog-orbit-b absolute -bottom-48 -right-40 h-[32rem] w-[32rem] opacity-40">
          <div
            className="h-full w-full rounded-full blur-3xl"
            style={{background: 'radial-gradient(circle, rgba(234,67,53,0.45) 0%, rgba(251,188,5,0.18) 60%, transparent 100%)'}}
          />
        </div>
      </div>

      <header
        className="sticky top-0 z-20 w-full border-b border-white/10 bg-black/85 backdrop-blur-md"
        style={{boxShadow: '0 6px 28px -10px rgba(66, 133, 244, 0.35)'}}
      >
        <QuadAccentBar />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt={APP_CONFIG.appName}
              className="h-9 w-9 rounded-xl ring-2 ring-emerald-400/30"
              style={{boxShadow: '0 0 16px rgba(52, 168, 83, 0.4)'}}
            />
            <span className="font-display bg-gradient-to-r from-emerald-300 via-teal-300 to-sky-300 bg-clip-text text-lg font-bold tracking-tight text-transparent">
              {APP_CONFIG.appName}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Campus context panel */}
          <section className="rog-hero-aura relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#021a12] via-black to-[#031a24] p-6 text-white sm:p-8 lg:col-span-5">
            <div aria-hidden="true" className="rog-orbit-a pointer-events-none absolute -right-20 -top-20 h-60 w-60 opacity-60">
              <div
                className="h-full w-full rounded-full blur-3xl"
                style={{background: 'radial-gradient(circle, rgba(66,133,244,0.55) 0%, rgba(52,168,83,0.2) 65%, transparent 100%)'}}
              />
            </div>
            <div aria-hidden="true" className="rog-orbit-b pointer-events-none absolute -bottom-20 -left-16 h-60 w-60 opacity-50">
              <div
                className="h-full w-full rounded-full blur-3xl"
                style={{background: 'radial-gradient(circle, rgba(52,168,83,0.5) 0%, rgba(251,188,5,0.2) 65%, transparent 100%)'}}
              />
            </div>
            <div aria-hidden="true" className="rog-orbit-a pointer-events-none absolute left-1/3 top-1/3 h-44 w-44 opacity-40">
              <div
                className="h-full w-full rounded-full blur-3xl"
                style={{background: 'radial-gradient(circle, rgba(234,67,53,0.45) 0%, rgba(66,133,244,0.18) 70%, transparent 100%)'}}
              />
            </div>

            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 backdrop-blur-sm">
                <span className="flex items-center gap-1" aria-hidden="true">
                  {RGB.map((c, i) => (
                    <span
                      key={c}
                      className="rog-led h-2 w-2 rounded-full"
                      style={{background: c, boxShadow: `0 0 8px ${c}`, animationDelay: `${i * 0.6}s`}}
                    />
                  ))}
                </span>
                <p className="text-xs font-semibold tracking-wide text-emerald-200">
                  AdiAPP: IITRPR SuperApp
                </p>
              </div>

              <h1 className="font-display text-balance mt-4 text-3xl font-bold leading-tight sm:text-4xl">
                One campus app for rides, laundry, shopping, and SOS.
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-zinc-400">
                Built for verified{' '}
                <span className="font-mono font-medium text-sky-300">
                  {APP_CONFIG.allowedEmailDomain}
                </span>{' '}
                students and faculty.
              </p>
            </div>

            <div className="relative z-10 mt-8 space-y-4 border-t border-white/10 pt-6 text-sm">
              {HERO_ITEMS.map((item) => (
                <div key={item.title} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-2.5 font-medium text-zinc-100">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{background: item.color, boxShadow: `0 0 10px ${item.color}`}}
                    />
                    {item.title}
                  </span>
                  <span className="text-xs text-zinc-500">{item.hint}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Sign In & Register card */}
          <section className="rog-card-aura relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-950/90 p-6 backdrop-blur-md sm:p-8 lg:col-span-7">
            <div aria-hidden="true" className="rog-orbit-b pointer-events-none absolute -right-16 -top-16 h-48 w-48 opacity-30">
              <div
                className="h-full w-full rounded-full blur-3xl"
                style={{background: 'radial-gradient(circle, rgba(66,133,244,0.5) 0%, rgba(52,168,83,0.2) 70%, transparent 100%)'}}
              />
            </div>
            <div aria-hidden="true" className="rog-orbit-a pointer-events-none absolute -bottom-16 -left-16 h-48 w-48 opacity-30">
              <div
                className="h-full w-full rounded-full blur-3xl"
                style={{background: 'radial-gradient(circle, rgba(52,168,83,0.5) 0%, rgba(251,188,5,0.2) 70%, transparent 100%)'}}
              />
            </div>

            <div className="relative z-10 -mx-6 -mt-6 mb-6 sm:-mx-8 sm:-mt-8">
              <QuadAccentBar />
            </div>

            <div className="relative z-10 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/60 p-1">
              <button
                type="button"
                onClick={() => switchTab('signin')}
                className={`${tabBase} ${
                  activeTab === 'signin'
                    ? 'bg-zinc-800 text-white shadow-sm ring-1 ring-emerald-400/30'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`${tabBase} ${
                  activeTab === 'register'
                    ? 'bg-zinc-800 text-white shadow-sm ring-1 ring-sky-400/30'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="relative z-10 mt-4 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs font-medium text-red-200 shadow-[0_0_16px_rgba(234,67,53,0.18)]"
              >
                {error}
              </div>
            )}

            {activeTab === 'signin' && (
              <form onSubmit={handleSignIn} className="relative z-10 mt-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    Sign in to {APP_CONFIG.appName}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Use your {APP_CONFIG.allowedEmailDomain} email or 10-digit mobile number.
                  </p>
                </div>

                <div>
                  <label className={labelBase}>Email or 10-Digit Mobile</label>
                  <div className="relative mt-1.5">
                    <Mail className={`${iconBase} text-emerald-400/80`} />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={`rollnumber${APP_CONFIG.allowedEmailDomain} or 9876543210`}
                      className={`${inputBase} pr-4 focus:border-emerald-400/70 focus:ring-emerald-400/20`}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelBase}>Password</label>
                  <div className="relative mt-1.5">
                    <Lock className={`${iconBase} text-sky-400/80`} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className={`${inputBase} pr-12 focus:border-sky-400/70 focus:ring-sky-400/20`}
                    />
                    {eyeToggle}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 px-5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                  style={{
                    boxShadow:
                      '0 8px 24px -6px rgba(52, 168, 83, 0.45), 0 8px 24px -6px rgba(66, 133, 244, 0.4)',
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
                  <h2 className="font-display text-xl font-bold text-white">
                    Create Campus Account
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Register with your {APP_CONFIG.allowedEmailDomain} email for instant access.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelBase}>Full Name</label>
                    <div className="relative mt-1.5">
                      <User className={`${iconBase} text-emerald-400/80`} />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className={`${inputBase} pr-4 focus:border-emerald-400/70 focus:ring-emerald-400/20`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelBase}>10-Digit Mobile Number</label>
                    <div className="relative mt-1.5">
                      <Phone className={`${iconBase} text-sky-400/80`} />
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        inputMode="numeric"
                        value={signupPhone}
                        onChange={(e) => setSignupPhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="9876543210"
                        className={`${inputBase} pr-4 font-mono tabular-nums focus:border-sky-400/70 focus:ring-sky-400/20`}
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className={labelBase}>Campus Email ({APP_CONFIG.allowedEmailDomain})</label>
                  <div className="relative mt-1.5">
                    <Mail className={`${iconBase} text-emerald-400/80`} />
                    <input
                      type="email"
                      required
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder={`rollnumber${APP_CONFIG.allowedEmailDomain}`}
                      className={`${inputBase} pr-4 focus:border-emerald-400/70 focus:ring-emerald-400/20`}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelBase}>Set Password</label>
                  <div className="relative mt-1.5">
                    <Lock className={`${iconBase} text-sky-400/80`} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={4}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Minimum 4 characters"
                      className={`${inputBase} pr-12 focus:border-sky-400/70 focus:ring-sky-400/20`}
                    />
                    {eyeToggle}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 px-5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                  style={{
                    boxShadow:
                      '0 8px 24px -6px rgba(52, 168, 83, 0.45), 0 8px 24px -6px rgba(66, 133, 244, 0.4)',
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
