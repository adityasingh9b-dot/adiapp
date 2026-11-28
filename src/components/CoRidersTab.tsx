import React, {useMemo, useState} from 'react';
import {CalendarClock, Check, MapPin, Users, X} from 'lucide-react';
import {APP_CONFIG, CAMPUS_LOCATIONS, RTDB_PATHS} from '../config/appConfig';
import {patchNode, writeNode} from '../services/rtdbService';
import type {CoRiderJoinRequest, RideRequest, UserProfile} from '../types';
import {formatTimeDifference, isSameCalendarDay} from '../utils/geoUtils';

interface CoRidersTabProps {
  user: UserProfile;
  rides: RideRequest[];
  defaultTimeMs: number;
}

function toDatetimeLocalString(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const CoRidersTab: React.FC<CoRidersTabProps> = ({
  user,
  rides,
  defaultTimeMs,
}) => {
  const [targetDateTime, setTargetDateTime] = useState<string>(() =>
    toDatetimeLocalString(defaultTimeMs)
  );
  const [zoneFilter, setZoneFilter] = useState<string>('All');
  const [busyRideId, setBusyRideId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const uniqueZones = useMemo(() => {
    const z = new Set<string>();
    CAMPUS_LOCATIONS.forEach((loc) => z.add(loc.zone));
    return ['All', ...Array.from(z)];
  }, []);

  const targetTimestamp = useMemo(() => {
    const parsed = new Date(targetDateTime).getTime();
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }, [targetDateTime]);

  const matchingRides = useMemo(() => {
    return rides
      .filter((ride) => {
        if (ride.status !== 'searching' && ride.status !== 'accepted') return false;
        if (!ride.allowSharing) return false;
        const dep = ride.departureTimestamp || ride.createdAt;
        if (!isSameCalendarDay(dep, targetTimestamp)) return false;
        if (Math.abs(dep - targetTimestamp) > APP_CONFIG.coRiderWindowMs) return false;
        if (
          zoneFilter !== 'All' &&
          ride.pickupZone !== zoneFilter &&
          ride.dropZone !== zoneFilter
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          Math.abs((a.departureTimestamp || a.createdAt) - targetTimestamp) -
          Math.abs((b.departureTimestamp || b.createdAt) - targetTimestamp)
      );
  }, [rides, targetTimestamp, zoneFilter]);

  const handleRequestJoin = async (ride: RideRequest) => {
    setBusyRideId(ride.id);
    setStatusMessage(null);
    try {
      const request: CoRiderJoinRequest = {
        requesterId: user.uid,
        requesterName: user.name,
        requesterEmail: user.email,
        requesterPhone: user.phone,
        seatsRequested: 1,
        status: 'pending',
        requestedAt: Date.now(),
      };
      await writeNode(
        `${RTDB_PATHS.rides}/${ride.id}/joinRequests/${user.uid}`,
        request
      );
      setStatusMessage(`Sent share request to ${ride.riderName}.`);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to send join request.'
      );
    } finally {
      setBusyRideId(null);
    }
  };

  const handleRespondJoin = async (
    ride: RideRequest,
    requesterId: string,
    decision: 'accepted' | 'declined'
  ) => {
    setBusyRideId(ride.id);
    try {
      await patchNode(
        `${RTDB_PATHS.rides}/${ride.id}/joinRequests/${requesterId}`,
        {status: decision}
      );
      if (decision === 'accepted' && ride.availableSeats > 0) {
        await patchNode(`${RTDB_PATHS.rides}/${ride.id}`, {
          availableSeats: Math.max(0, ride.availableSeats - 1),
        });
      }
    } finally {
      setBusyRideId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Nearby Timespan Rides (±2 Hours)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Find verified {APP_CONFIG.campusName} students departing on the same date within ±2 hours of your trip.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Target Departure Date & Time
            </label>
            <div className="relative mt-1.5">
              <CalendarClock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="datetime-local"
                value={targetDateTime}
                onChange={(e) => setTargetDateTime(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Filter by Pickup / Drop Zone
            </label>
            <div className="relative mt-1.5">
              <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
              >
                {uniqueZones.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone === 'All' ? 'All Campus & City Zones' : zone}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900">
          {statusMessage}
        </div>
      )}

      {/* Matching Co-Rider Cards */}
      {matchingRides.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800">
            No matching rides within ±2 hours
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Book a ride with &ldquo;Open to Co-Rider Sharing&rdquo; enabled so fellow students can join your trip.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {matchingRides.map((ride) => {
            const depTs = ride.departureTimestamp || ride.createdAt;
            const diffLabel = formatTimeDifference(depTs - targetTimestamp);
            const estimatedSavings = Math.round(ride.fare / 2);
            const isOwner = ride.riderId === user.uid;
            const myReq = ride.joinRequests?.[user.uid];
            const incomingRequests = Object.values(ride.joinRequests || {});

            return (
              <div
                key={ride.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        {ride.riderName} · {ride.riderEmail}
                      </p>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                        {ride.pickupName} → {ride.dropName}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {ride.pickupZone} → {ride.dropZone} · {ride.vehicleType.toUpperCase()}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                        Save {APP_CONFIG.currencySymbol}
                        {estimatedSavings}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Total {APP_CONFIG.currencySymbol}
                        {ride.fare}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-700 tabular-nums">
                    <span>
                      Departs:{' '}
                      <strong>
                        {new Date(depTs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </strong>
                    </span>
                    <span className="text-blue-700 font-semibold">{diffLabel}</span>
                    <span>{ride.availableSeats} seats left</span>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 pt-2">
                  {isOwner ? (
                    <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                      <p className="text-xs font-semibold text-slate-700">
                        Your Ride · {incomingRequests.length} share{' '}
                        {incomingRequests.length === 1 ? 'request' : 'requests'}
                      </p>
                      {incomingRequests.map((req) => (
                        <div
                          key={req.requesterId}
                          className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">
                              {req.requesterName}
                            </p>
                            <p className="text-slate-500">{req.requesterPhone}</p>
                          </div>
                          {req.status === 'pending' ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyRideId === ride.id}
                                onClick={() =>
                                  handleRespondJoin(ride, req.requesterId, 'accepted')
                                }
                                className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                                aria-label="Accept co-rider"
                              >
                                <Check className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                disabled={busyRideId === ride.id}
                                onClick={() =>
                                  handleRespondJoin(ride, req.requesterId, 'declined')
                                }
                                className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
                                aria-label="Decline co-rider"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ) : (
                            <span className="font-semibold capitalize text-slate-700">
                              {req.status}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : myReq ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-center text-xs font-semibold text-slate-800">
                      Share Request: <span className="capitalize">{myReq.status}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyRideId === ride.id || ride.availableSeats <= 0}
                      onClick={() => handleRequestJoin(ride)}
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-xs font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Users className="h-4 w-4" />
                      <span>
                        {ride.availableSeats <= 0
                          ? 'Ride Full'
                          : busyRideId === ride.id
                            ? 'Sending...'
                            : 'Request to Share / Join Ride'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
