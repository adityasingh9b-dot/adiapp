import React from 'react';
import type {LucideIcon} from 'lucide-react';
import {
  Ambulance,
  ArrowUpRight,
  Car,
  ChevronRight,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Users,
} from 'lucide-react';
import {APP_CONFIG} from '../config/appConfig';
import type {
  AppView,
  CaptainProfile,
  LaundryOrder,
  RideRequest,
  UserProfile,
} from '../types';
import {RgbPanel, cardSoft, eyebrow} from './RgbUi';

interface HomeDashboardProps {
  user: UserProfile;
  onNavigate: (view: AppView) => void;
  activeRide: RideRequest | null;
  myLaundryOrders: LaundryOrder[];
  captainProfile: CaptainProfile | null;
  openSosCount: number;
}

interface ServiceTileProps {
  onClick: () => void;
  icon: LucideIcon;
  iconClassName: string;
  trailing: LucideIcon;
  kicker: string;
  title: string;
  body: string;
  danger?: boolean;
}

const ServiceTile: React.FC<ServiceTileProps> = ({
  onClick,
  icon: Icon,
  iconClassName,
  trailing: Trailing,
  kicker,
  title,
  body,
  danger = false,
}) => (
  <RgbPanel
    tag="button"
    type="button"
    onClick={onClick}
    glow={false}
    className="group w-full cursor-pointer text-left transition duration-300 hover:-translate-y-0.5"
    surfaceClassName="flex h-full flex-col justify-between p-5"
  >
    <div className="flex items-start justify-between gap-4">
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] ${iconClassName}`}
      >
        <Icon className="h-6 w-6" />
      </div>
      <Trailing
        className={`h-5 w-5 transition group-hover:translate-x-0.5 ${
          danger ? 'text-red-400' : 'text-zinc-500 group-hover:text-white'
        }`}
      />
    </div>
    <div className="mt-5">
      <p className={`text-xs font-medium ${danger ? 'text-red-300' : 'text-zinc-500'}`}>
        {kicker}
      </p>
      <h3 className="mt-1 font-display text-lg font-bold text-white">{title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-zinc-400">{body}</p>
    </div>
  </RgbPanel>
);

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  user,
  onNavigate,
  activeRide,
  myLaundryOrders,
  captainProfile,
  openSosCount,
}) => {
  const firstName = user.name.split(' ')[0] || user.name;
  const activeOrdersCount = myLaundryOrders.filter(
    (o) => o.status !== 'Completed'
  ).length;

  return (
    <div className="space-y-6">
      {/* Hero greeting & account summary */}
      <RgbPanel surfaceClassName="p-6 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Hello, {firstName}
            </h1>

            <p
              className={`${eyebrow} mt-1.5 flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2`}
            >
              <span className="lowercase">{user.email?.toLowerCase()}</span>
              <span className="hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span>{user.phone}</span>
            </p>

            <p className="mt-1.5 text-sm text-zinc-400">
              Access campus shopping, dry cleaning, cab & co-rider sharing, and 24×7 emergency support.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className="rgb-shell-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              <Car className="h-4 w-4" />
              <span>Book Ride</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('laundry')}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-2.5 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              <Shirt className="h-4 w-4" />
              <span>Laundry</span>
            </button>
          </div>
        </div>

        {/* Live context metrics */}
        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-white/10 pt-5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('cabs')}
            className={`${cardSoft} flex cursor-pointer items-center justify-between px-4 py-3 text-left transition hover:border-sky-400/40 hover:bg-white/[0.06]`}
          >
            <div>
              <p className={eyebrow}>Active Ride</p>
              <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
                {activeRide
                  ? `${activeRide.status.toUpperCase()} · OTP ${activeRide.otp}`
                  : 'No active trip'}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-zinc-500" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('laundry')}
            className={`${cardSoft} flex cursor-pointer items-center justify-between px-4 py-3 text-left transition hover:border-sky-400/40 hover:bg-white/[0.06]`}
          >
            <div>
              <p className={eyebrow}>Laundry Orders</p>
              <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
                {activeOrdersCount} in progress · {myLaundryOrders.length} total
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-zinc-500" />
          </button>

          {user.role === 'captain' && captainProfile ? (
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className={`flex cursor-pointer items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
                captainProfile.canAcceptRides
                  ? 'border-emerald-400/30 bg-emerald-500/10 hover:bg-emerald-500/15'
                  : 'border-amber-400/30 bg-amber-500/10 hover:bg-amber-500/15'
              }`}
            >
              <div>
                <p className="text-xs font-medium text-zinc-400">Captain Commission Status</p>
                <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
                  {captainProfile.canAcceptRides
                    ? 'Unlocked · Ready for rides'
                    : `Locked · ${APP_CONFIG.currencySymbol}${captainProfile.pendingCommission} due`}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className={`${cardSoft} flex cursor-pointer items-center justify-between px-4 py-3 text-left transition hover:border-sky-400/40 hover:bg-white/[0.06]`}
            >
              <div>
                <p className={eyebrow}>Co-Rider Window</p>
                <p className="mt-0.5 text-sm font-bold text-white">Match rides within ±2 hours</p>
              </div>
              <Users className="h-4 w-4 text-sky-300" />
            </button>
          )}
        </div>
      </RgbPanel>

      {/* Core service tiles */}
      <section aria-label="Campus Services">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-lg font-bold text-white">Campus Services</h2>
          <span className="text-xs text-zinc-500">Tap any service to open</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ServiceTile
            onClick={() => onNavigate('store')}
            icon={ShoppingBag}
            iconClassName="text-amber-300"
            trailing={ArrowUpRight}
            kicker="E-Commerce · In-App WebView"
            title="Heera Campus Store"
            body="Shop essentials, electronics, and campus merchandise inside AdiAPP with instant back navigation."
          />
          <ServiceTile
            onClick={() => onNavigate('laundry')}
            icon={Shirt}
            iconClassName="text-emerald-300"
            trailing={ChevronRight}
            kicker="Wash · Steam Iron · Dry Cleaning"
            title="Dry Clean & Laundry"
            body="Browse categorized garment rates, book hostel room pickup, and track live order progress."
          />
          <ServiceTile
            onClick={() => onNavigate('cabs')}
            icon={Car}
            iconClassName="text-sky-300"
            trailing={ChevronRight}
            kicker="Live Leaflet Map · OTP Rides · ±2h Co-Riders"
            title="Cab & Auto Booking"
            body="Book Autos, E-Rickshaws, Bikes, or Cabs with OTP verification or split fares with nearby co-riders."
          />
          <ServiceTile
            onClick={() => onNavigate('ambulance')}
            icon={Ambulance}
            iconClassName="text-red-300"
            trailing={ChevronRight}
            danger
            kicker="Priority Medical Response · 24×7 Active"
            title="24×7 Emergency Ambulance"
            body="One-tap campus ambulance calling and instant SOS dispatch with live GPS coordinates."
          />
        </div>
      </section>

      {/* Admin CRM hub (admin only) */}
      {user.role === 'admin' && (
        <RgbPanel surfaceClassName="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-500/10 text-sky-300">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-sky-300">Admin CRM · Active Session</p>
              <h2 className="mt-0.5 font-display text-xl font-bold text-white">
                Campus Operations & Management Console
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Manage laundry prices & categories, fulfill orders, settle captain 5% commissions, and monitor{' '}
                <span className="font-semibold tabular-nums text-white">{openSosCount}</span> open SOS alerts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="rgb-shell-btn inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <span>Open Admin CRM</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </RgbPanel>
      )}
    </div>
  );
};
