import React from 'react';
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
  AmbulanceRequest,
  AppView,
  CaptainProfile,
  LaundryOrder,
  RideRequest,
  UserProfile,
} from '../types';

interface HomeDashboardProps {
  user: UserProfile;
  onNavigate: (view: AppView) => void;
  activeRide: RideRequest | null;
  myLaundryOrders: LaundryOrder[];
  captainProfile: CaptainProfile | null;
  openSosCount: number;
}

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
      {/* Hero Greeting & Account Summary */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {APP_CONFIG.campusName} · {user.email} · {user.phone}
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Hello, {firstName}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Access campus shopping, dry cleaning, cab & co-rider sharing, and 24×7 emergency support.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 whitespace-nowrap cursor-pointer"
            >
              <Car className="h-4 w-4" />
              <span>Book Ride</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ambulance')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 whitespace-nowrap cursor-pointer"
            >
              <Ambulance className="h-4 w-4" />
              <span>24×7 SOS</span>
            </button>
          </div>
        </div>

        {/* Live Context Metrics Strip */}
        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('cabs')}
            className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-left transition hover:bg-slate-100 cursor-pointer"
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Active Ride</p>
              <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                {activeRide
                  ? `${activeRide.status.toUpperCase()} · OTP ${activeRide.otp}`
                  : 'No active trip'}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('laundry')}
            className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-left transition hover:bg-slate-100 cursor-pointer"
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Laundry Orders</p>
              <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                {activeOrdersCount} in progress · {myLaundryOrders.length} total
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </button>

          {user.role === 'captain' && captainProfile ? (
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className={`flex items-center justify-between rounded-2xl px-4 py-3 text-left transition cursor-pointer ${
                captainProfile.canAcceptRides
                  ? 'bg-emerald-50 hover:bg-emerald-100/70'
                  : 'bg-amber-50 hover:bg-amber-100/70'
              }`}
            >
              <div>
                <p className="text-xs font-medium text-slate-600">
                  Captain Commission Status
                </p>
                <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                  {captainProfile.canAcceptRides
                    ? 'Unlocked · Ready for rides'
                    : `Locked · ${APP_CONFIG.currencySymbol}${captainProfile.pendingCommission} due`}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-500" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-left transition hover:bg-slate-100 cursor-pointer"
            >
              <div>
                <p className="text-xs font-medium text-slate-500">Co-Rider Window</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  Match rides within ±2 hours
                </p>
              </div>
              <Users className="h-4 w-4 text-blue-700" />
            </button>
          )}
        </div>
      </section>

      {/* 4 Core Service Modules Grid */}
      <section aria-label="Campus Services">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Campus Services
          </h2>
          <span className="text-xs text-slate-500">Tap any service to open</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Service 1: E-Commerce Store */}
          <button
            type="button"
            onClick={() => onNavigate('store')}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md cursor-pointer"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                <ShoppingBag className="h-6 w-6" />
              </div>
              <ArrowUpRight className="h-5 w-5 text-slate-400 transition group-hover:text-blue-700" />
            </div>
            <div className="mt-5">
              <p className="text-xs font-medium text-slate-500">
                E-Commerce · In-App WebView
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                Heera Campus Store
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Shop essentials, electronics, and campus merchandise inside AdiAPP with instant back navigation.
              </p>
            </div>
          </button>

          {/* Service 2: Dry Clean & Laundry */}
          <button
            type="button"
            onClick={() => onNavigate('laundry')}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md cursor-pointer"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-900">
                <Shirt className="h-6 w-6" />
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 transition group-hover:text-blue-700" />
            </div>
            <div className="mt-5">
              <p className="text-xs font-medium text-slate-500">
                Wash · Steam Iron · Dry Cleaning
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                Dry Clean & Laundry
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Browse categorized garment rates, book hostel room pickup, and track live order progress.
              </p>
            </div>
          </button>

          {/* Service 3: Cab, Auto & Co-Rider Sharing */}
          <button
            type="button"
            onClick={() => onNavigate('cabs')}
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md cursor-pointer"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <Car className="h-6 w-6" />
              </div>
              <ChevronRight className="h-5 w-5 text-slate-400 transition group-hover:text-blue-700" />
            </div>
            <div className="mt-5">
              <p className="text-xs font-medium text-slate-500">
                Live Leaflet Map · OTP Rides · ±2h Co-Riders
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                Cab & Auto Booking
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Book Autos, E-Rickshaws, Bikes, or Cabs with OTP verification or split fares with nearby co-riders.
              </p>
            </div>
          </button>

          {/* Service 4: 24x7 Emergency Ambulance */}
          <button
            type="button"
            onClick={() => onNavigate('ambulance')}
            className="group flex flex-col justify-between rounded-2xl border border-red-200 bg-red-50/40 p-5 text-left shadow-sm transition hover:border-red-400 hover:bg-red-50 cursor-pointer"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-600 text-white">
                <Ambulance className="h-6 w-6" />
              </div>
              <ChevronRight className="h-5 w-5 text-red-500 transition group-hover:translate-x-0.5" />
            </div>
            <div className="mt-5">
              <p className="text-xs font-semibold text-red-700">
                Priority Medical Response · 24×7 Active
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                24×7 Emergency Ambulance
              </h3>
              <p className="mt-1 text-sm text-slate-700">
                One-tap campus ambulance calling and instant SOS dispatch with live GPS coordinates.
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Admin CRM Hub Card (Visible Only to Admin) */}
      {user.role === 'admin' && (
        <section className="rounded-3xl border border-slate-300 bg-slate-900 p-6 text-white shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-blue-300">
                  Admin CRM · Active Session
                </p>
                <h2 className="mt-0.5 font-display text-xl font-bold">
                  Campus Operations & Management Console
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  Manage laundry prices & categories, fulfill orders, settle captain 5% commissions, and monitor{' '}
                  <span className="tabular-nums font-semibold text-white">{openSosCount}</span> open SOS alerts.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              <span>Open Admin CRM</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
