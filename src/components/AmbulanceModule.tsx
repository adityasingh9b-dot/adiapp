import React, {useEffect, useState} from 'react';
import {
  Ambulance,
  CheckCircle2,
  LocateFixed,
  PhoneCall,
  ShieldAlert,
} from 'lucide-react';
import {
  AMBULANCE_EMERGENCY_TYPES,
  CAMPUS_HOSTELS,
  EMERGENCY_CONTACTS,
  RTDB_PATHS,
} from '../config/appConfig';
import {
  pushNode,
  recordMapToArray,
  subscribeNode,
} from '../services/rtdbService';
import type {AmbulanceRequest, Coordinates, UserProfile} from '../types';

interface AmbulanceModuleProps {
  user: UserProfile;
}

export const AmbulanceModule: React.FC<AmbulanceModuleProps> = ({user}) => {
  const [emergencyType, setEmergencyType] = useState<string>(
    AMBULANCE_EMERGENCY_TYPES[0]
  );
  const [locationText, setLocationText] = useState<string>(CAMPUS_HOSTELS[0]);
  const [notes, setNotes] = useState<string>('');
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('Detecting GPS...');
  const [submitting, setSubmitting] = useState(false);
  const [dispatchSuccess, setDispatchSuccess] = useState<string | null>(null);
  const [myRequests, setMyRequests] = useState<AmbulanceRequest[]>([]);

  const captureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS unsupported by browser — specify campus landmark below.');
      return;
    }
    setGpsStatus('Acquiring live coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setAccuracy(Math.round(pos.coords.accuracy));
        setGpsStatus('Live GPS locked');
      },
      () => {
        setGpsStatus('GPS permission denied — campus landmark will be dispatched.');
      },
      {enableHighAccuracy: true, timeout: 8000}
    );
  };

  useEffect(() => {
    captureGps();
    const unsub = subscribeNode<Record<string, AmbulanceRequest>>(
      RTDB_PATHS.ambulanceRequests,
      (data) => {
        const list = recordMapToArray(data)
          .filter((r) => r.userId === user.uid)
          .sort((a, b) => b.createdAt - a.createdAt);
        setMyRequests(list);
      }
    );
    return () => unsub();
  }, [user.uid]);

  const handleDispatchSos = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setDispatchSuccess(null);
    try {
      const now = Date.now();
      const payload: Omit<AmbulanceRequest, 'id'> = {
        userId: user.uid,
        userName: user.name,
        userEmail: user.email,
        userPhone: user.phone,
        emergencyType,
        locationText: locationText.trim() || 'IIT Ropar Campus',
        coordinates: coords,
        accuracyMeters: accuracy,
        notes: notes.trim(),
        status: 'dispatched',
        createdAt: now,
        updatedAt: now,
      };
      await pushNode(RTDB_PATHS.ambulanceRequests, payload);
      setNotes('');
      setDispatchSuccess(
        'Emergency Ambulance SOS logged! Campus dispatch and medical unit notified.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* High-Visibility Emergency Banner */}
      <section className="rounded-3xl border border-red-200 bg-red-600 p-6 text-white shadow-sm sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-red-600">
              <Ambulance className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-red-100">
                24×7 Emergency Medical Support
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-bold sm:text-3xl">
                Campus Ambulance & SOS
              </h1>
              <p className="mt-1 text-sm text-red-100">
                Call directly in one tap or transmit an instant GPS SOS alert to campus medical control.
              </p>
            </div>
          </div>

          <a
            href={`tel:${EMERGENCY_CONTACTS[0].phone}`}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-red-700 shadow-sm transition hover:bg-red-50 whitespace-nowrap"
          >
            <PhoneCall className="h-4 w-4" />
            <span>Call Medical Unit Now</span>
          </a>
        </div>
      </section>

      {dispatchSuccess && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{dispatchSuccess}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Instant SOS Dispatch Form */}
        <form
          onSubmit={handleDispatchSos}
          className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 lg:col-span-7"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Send Instant SOS Alert
            </h2>
            <button
              type="button"
              onClick={captureGps}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <LocateFixed className="h-3.5 w-3.5 text-red-600" />
              <span>Refresh GPS</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <p className="font-semibold text-slate-900">{gpsStatus}</p>
            {coords && (
              <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums">
                Lat: {coords.lat} · Lng: {coords.lng}
                {accuracy ? ` (±${accuracy}m)` : ''}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Emergency Type
            </label>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {AMBULANCE_EMERGENCY_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setEmergencyType(type)}
                  className={`min-h-[42px] rounded-xl border px-3 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                    emergencyType === type
                      ? 'border-red-600 bg-red-50 text-red-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Campus Location / Hostel / Room
            </label>
            <input
              type="text"
              required
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder="e.g., Satluj Hostel Room B-112"
              className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 outline-none focus:border-red-600 focus:bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Patient / Situation Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Conscious, stretcher needed, near ground floor..."
              className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 outline-none focus:border-red-600 focus:bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-60 cursor-pointer"
          >
            <ShieldAlert className="h-4 w-4" />
            <span>{submitting ? 'Dispatching SOS...' : 'Dispatch 24×7 Ambulance SOS'}</span>
          </button>
        </form>

        {/* Right Column: Emergency Directory & My SOS History */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-lg font-bold text-slate-900">
              One-Tap Emergency Helplines
            </h2>
            <div className="divide-y divide-slate-100">
              {EMERGENCY_CONTACTS.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{c.title}</p>
                    <p className="text-xs text-slate-500">
                      {c.subtitle} · {c.availability}
                    </p>
                  </div>
                  <a
                    href={`tel:${c.phone}`}
                    className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 font-mono text-xs font-bold transition ${
                      c.priority === 'primary'
                        ? 'bg-red-600 text-white hover:bg-red-700'
                        : 'border border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    <span>{c.phone}</span>
                  </a>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Recent SOS Dispatches ({myRequests.length})
            </h2>
            {myRequests.length === 0 ? (
              <p className="text-xs text-slate-500">
                No SOS requests triggered from your account.
              </p>
            ) : (
              <div className="space-y-2.5">
                {myRequests.slice(0, 5).map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {req.emergencyType}
                      </span>
                      <span className="font-semibold uppercase text-red-700">
                        {req.status}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600">{req.locationText}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {new Date(req.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
