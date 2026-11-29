import React, {useEffect, useState} from 'react';
import {ArrowRight, Eye, EyeOff, Lock, Mail, Phone, User} from 'lucide-react';
import {APP_CONFIG} from '../config/appConfig';
import {
  ensureSeededAdminUser,
  loginCampusUser,
  registerCampusUser,
} from '../services/authService';
import type {UserProfile} from '../types';
import {PWAInstallButton} from './PWAInstallButton';
import '../styles/rgb-theme.css';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
  onOpenFirebaseModal: () => void;
}

type AuthTab = 'signin' | 'register';

// Google four-colour light: blue, red, yellow, green
const RGB = ['#4285F4', '#EA4335', '#FBBC05', '#34A853'] as const;

const HERO_ITEMS = [
  {color: RGB[2], title: 'Heera Campus Store', hint: 'Embedded shopping'},
  {color: RGB[3], title: 'Dry Clean & Laundry', hint: 'Hostel pickup & live status'},
  {color: RGB[0], title: 'Cab, Auto & Co-Riders', hint: '±2 hr ride sharing'},
  {color: RGB[1], title: '24×7 Ambulance SOS', hint: 'One-tap dial & GPS dispatch'},
];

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

  // Register state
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
      className="rgb-eye"
      aria-label={showPassword ? 'Hide password' : 'Show password'}
    >
      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  );

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#06130f] text-[#efe7d6]">
      {/* Drifting RGB ambient light */}
      <div aria-hidden="true" className="rgb-ambient">
        <span className="rgb-blob" style={{background: RGB[0], top: '-14%', left: '-12%'}} />
        <span className="rgb-blob" style={{background: RGB[1], bottom: '-16%', right: '-10%', animationDelay: '-6s'}} />
        <span className="rgb-blob" style={{background: RGB[2], top: '34%', right: '18%', animationDelay: '-12s'}} />
        <span className="rgb-blob" style={{background: RGB[3], bottom: '8%', left: '16%', animationDelay: '-9s'}} />
      </div>

      <header className="rgb-header sticky top-0 z-20 w-full">
        <div className="rgb-bar" />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt={APP_CONFIG.appName}
              className="h-9 w-9 rounded-xl"
              style={{boxShadow: '0 0 16px rgba(52, 168, 83, 0.4)'}}
            />
            <span className="rgb-title font-display text-lg font-bold tracking-tight">
              {APP_CONFIG.appName}
            </span>
          </div>
          <PWAInstallButton compact />
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Campus context panel */}
          <section className="rgb-frame lg:col-span-5">
            <span className="rgb-glow" aria-hidden="true" />
            <span className="rgb-edge" aria-hidden="true" />
            <div className="rgb-card flex flex-col justify-between p-6 sm:p-8">
              <div>
                <div className="rgb-chip inline-flex items-center gap-2 rounded-full px-3 py-1">
                  <span className="flex items-center gap-1" aria-hidden="true">
                    {RGB.map((c, i) => (
                      <span
                        key={c}
                        className="rgb-led"
                        style={{background: c, boxShadow: `0 0 8px ${c}`, animationDelay: `${-i * 0.7}s`}}
                      />
                    ))}
                  </span>
                  <p className="text-xs font-semibold tracking-wide text-emerald-200">
                    {APP_CONFIG.campusName} · {APP_CONFIG.campusSubtitle}
                  </p>
                </div>

                <h1 className="mt-4 font-display text-3xl font-bold leading-tight text-balance sm:text-4xl">
                  One campus app for rides, laundry, shopping, and SOS.
                </h1>
                <p className="mt-4 text-sm leading-relaxed text-[#a9b8ab]">
                  Built for verified{' '}
                  <span className="font-mono font-medium text-sky-200">{APP_CONFIG.allowedEmailDomain}</span>{' '}
                  students and faculty.
                </p>
              </div>

              <div className="mt-8 space-y-4 border-t border-white/10 pt-6 text-sm">
                {HERO_ITEMS.map((item) => (
                  <div key={item.title} className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-2.5 font-medium text-[#efe7d6]">
                      <span className="rgb-led" style={{background: item.color, boxShadow: `0 0 8px ${item.color}`}} />
                      {item.title}
                    </span>
                    <span className="text-xs text-[#a9b8ab]">{item.hint}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Sign In & Register card */}
          <section className="rgb-frame lg:col-span-7">
            <span className="rgb-glow" aria-hidden="true" />
            <span className="rgb-edge" aria-hidden="true" />
            <div className="rgb-card p-6 sm:p-8">
              <div className="rgb-seg grid grid-cols-2 gap-1 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => switchTab('signin')}
                  className={`rgb-tab ${activeTab === 'signin' ? 'is-active' : ''}`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('register')}
                  className={`rgb-tab ${activeTab === 'register' ? 'is-active' : ''}`}
                >
                  Register
                </button>
              </div>

              {error && (
                <div role="alert" className="rgb-error mt-4 rounded-xl px-4 py-3 text-xs font-medium">
                  {error}
                </div>
              )}

              {activeTab === 'signin' && (
                <form onSubmit={handleSignIn} className="mt-6 space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#efe7d6]">
                      Sign in to {APP_CONFIG.appName}
                    </h2>
                    <p className="mt-1 text-xs text-[#a9b8ab]">
                      Use your {APP_CONFIG.allowedEmailDomain} email or 10-digit mobile number.
                    </p>
                  </div>

                  <div>
                    <label className="rgb-label">Email or 10-Digit Mobile</label>
                    <div className="rgb-field mt-1.5">
                      <Mail className="rgb-ic rgb-ic-green" size={16} />
                      <input
                        type="text"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={`rollnumber${APP_CONFIG.allowedEmailDomain} or 9876543210`}
                        className="rgb-input"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="rgb-label">Password</label>
                    <div className="rgb-field mt-1.5">
                      <Lock className="rgb-ic rgb-ic-blue" size={16} />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="rgb-input has-eye"
                      />
                      {eyeToggle}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="rgb-btn mt-2 flex h-12 w-full items-center justify-center gap-2 text-sm font-semibold"
                  >
                    <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                    <ArrowRight size={16} />
                  </button>
                </form>
              )}

              {activeTab === 'register' && (
                <form onSubmit={handleRegister} className="mt-6 space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#efe7d6]">Create Campus Account</h2>
                    <p className="mt-1 text-xs text-[#a9b8ab]">
                      Register with your {APP_CONFIG.allowedEmailDomain} email for instant access.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="rgb-label">Full Name</label>
                      <div className="rgb-field mt-1.5">
                        <User className="rgb-ic rgb-ic-yellow" size={16} />
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Your full name"
                          className="rgb-input"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="rgb-label">10-Digit Mobile Number</label>
                      <div className="rgb-field mt-1.5">
                        <Phone className="rgb-ic rgb-ic-red" size={16} />
                        <input
                          type="tel"
                          required
                          maxLength={10}
                          inputMode="numeric"
                          value={signupPhone}
                          onChange={(e) => setSignupPhone(e.target.value.replace(/\D/g, ''))}
                          placeholder="9876543210"
                          className="rgb-input font-mono tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="rgb-label">Campus Email ({APP_CONFIG.allowedEmailDomain})</label>
                    <div className="rgb-field mt-1.5">
                      <Mail className="rgb-ic rgb-ic-green" size={16} />
                      <input
                        type="email"
                        required
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        placeholder={`rollnumber${APP_CONFIG.allowedEmailDomain}`}
                        className="rgb-input"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="rgb-label">Set Password</label>
                    <div className="rgb-field mt-1.5">
                      <Lock className="rgb-ic rgb-ic-blue" size={16} />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={4}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="Minimum 4 characters"
                        className="rgb-input has-eye"
                      />
                      {eyeToggle}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="rgb-btn mt-2 flex h-12 w-full items-center justify-center gap-2 text-sm font-semibold"
                  >
                    <span>{loading ? 'Creating Account...' : 'Create Account'}</span>
                    <ArrowRight size={16} />
                  </button>
                </form>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
