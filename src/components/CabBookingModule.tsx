import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  CalendarClock,
  Car,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Gavel,
  KeyRound,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  Search,
  Star,
  Users,
  X,
} from 'lucide-react';
import {
  APP_CONFIG,
  CAMPUS_LOCATIONS,
  RTDB_PATHS,
  VEHICLE_TYPES,
} from '../config/appConfig';
import {
  patchNode,
  pushNode,
  recordMapToArray,
  subscribeNode,
  transactNode,
  writeNode,
} from '../services/rtdbService';
import type {
  CaptainProfile,
  Coordinates,
  RideBid,
  RideRequest,
  UserProfile,
  VehicleTypeId,
} from '../types';
import {
  calculateHaversineKm,
  estimateFare,
  generateFourDigitOtp,
} from '../utils/geoUtils';
import {CoRidersTab} from './CoRidersTab';
import {LeafletMap} from './LeafletMap';
import {
  RgbPanel,
  alertErr,
  alertOk,
  eyebrow,
  fieldCls,
  insetCard,
  labelCls,
  segCls,
} from './RgbUi';

interface CabBookingModuleProps {
  user: UserProfile;
}

interface CaptainRtdbRecord extends CaptainProfile {
  commissionStatus?: 'clear' | 'locked_unpaid' | 'pending_admin_approval';
  commissionPaymentRef?: string;
}

interface PlaceSuggestion {
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
}

function toLocalDatetimeInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatInDriveDate(msOrIso: number | string): string {
  const d = new Date(msOrIso);
  if (Number.isNaN(d.getTime())) return 'Select schedule';
  const weekday = d.toLocaleDateString('en-GB', {weekday: 'short'});
  const day = d.getDate();
  const month = d.toLocaleDateString('en-GB', {month: 'short'});
  const time = d
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .toLowerCase();
  return `${weekday}, ${day} ${month} ${time}`;
}

function formatRelativeBidTime(ts?: number): string {
  if (!ts) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min ago`;
  return `${Math.floor(mins / 60)}h ago`;
}

function getScheduleBounds(nowMs = Date.now()) {
  const now = new Date(nowMs);
  // Tomorrow 00:00 (at least 1 day ahead)
  const minDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  // 1 month ahead from today
  const maxDate = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate(),
    23,
    59,
    0,
    0
  );

  return {
    minMs: minDate.getTime(),
    maxMs: maxDate.getTime(),
    minInput: toLocalDatetimeInput(minDate.getTime()),
    maxInput: toLocalDatetimeInput(maxDate.getTime()),
  };
}

function getCaptainPath(uid: string): string {
  return `${RTDB_PATHS.rides}/captains/${uid}`;
}

async function searchFreePlaces(query: string): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const localMatches: PlaceSuggestion[] = CAMPUS_LOCATIONS.filter(
    (loc) =>
      loc.name.toLowerCase().includes(trimmed.toLowerCase()) ||
      loc.zone.toLowerCase().includes(trimmed.toLowerCase())
  ).map((loc) => ({
    displayName: `${loc.name} (${loc.zone})`,
    shortName: loc.name,
    lat: loc.lat,
    lng: loc.lng,
  }));

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=5&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
      },
    });
    if (!res.ok) return localMatches;

    const raw = (await res.json()) as Array<{
      display_name?: string;
      lat?: string;
      lon?: string;
    }>;

    const remoteMatches = raw
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!item.display_name || !Number.isFinite(lat) || !Number.isFinite(lng)) {
          return null;
        }
        const parts = item.display_name.split(',').map((s) => s.trim());
        return {
          displayName: item.display_name,
          shortName: parts.slice(0, 2).join(', ') || item.display_name,
          lat,
          lng,
        };
      })
      .filter((x): x is PlaceSuggestion => Boolean(x));

    return [...localMatches, ...remoteMatches].slice(0, 6);
  } catch {
    return localMatches;
  }
}

async function notifyTelegramRideBooked(params: {
  vehicleLabel: string;
  pickupName: string;
  dropName: string;
  fare: number;
  distanceKm: number;
  departureTimestamp: number;
  allowSharing: boolean;
  riderName: string;
  riderPhone: string;
  riderEmail: string;
  otp: string;
}): Promise<void> {
  const formattedTime = new Date(params.departureTimestamp).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const message = [
    '🚕 *New Ride Reservation Request!*',
    '',
    `🚗 *Required:* ${params.vehicleLabel}`,
    `📍 *Pickup:* ${params.pickupName}`,
    `🎯 *Drop:* ${params.dropName}`,
    `💰 *Fare Offer:* ${APP_CONFIG.currencySymbol}${params.fare} (Adjustable / Negotiable)`,
    `📏 *Distance:* ${params.distanceKm} km`,
    `🗓 *Scheduled For:* ${formattedTime}`,
    `🤝 *Co-Rider Sharing:* ${params.allowSharing ? 'Enabled (±2h)' : 'Solo Ride'}`,
    `🙋 *Rider:* ${params.riderName}`,
    `📞 *Phone:* ${params.riderPhone}`,
    `✉️ *Email:* ${params.riderEmail.toLowerCase()}`,
    `🔑 *OTP:* \`${params.otp}\``,
  ].join('\n');

  try {
    const res = await fetch('/api/notify-ride', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({text: message}),
    });
    if (!res.ok) {
      console.warn('Telegram alert failed:', await res.text());
    }
  } catch (err) {
    console.error('Failed to send Telegram booking alert:', err);
  }
}

export const CabBookingModule: React.FC<CabBookingModuleProps> = ({user}) => {
  const isCaptainRole = user.role === 'captain';
  const [moduleTab, setModuleTab] = useState<'book' | 'coriders'>('book');

  const scheduleBounds = useMemo(() => getScheduleBounds(), []);

  // Live RTDB state
  const [rides, setRides] = useState<RideRequest[]>([]);
  const [captainProfile, setCaptainProfile] = useState<CaptainRtdbRecord | null>(null);

  // Free search bar + coordinates state for Pickup & Drop
  const [pickupQuery, setPickupQuery] = useState<string>(CAMPUS_LOCATIONS[0].name);
  const [dropQuery, setDropQuery] = useState<string>(CAMPUS_LOCATIONS[6]?.name || '');
  const [pickupSuggestions, setPickupSuggestions] = useState<PlaceSuggestion[]>([]);
  const [dropSuggestions, setDropSuggestions] = useState<PlaceSuggestion[]>([]);
  const [customPickupCoords, setCustomPickupCoords] = useState<Coordinates | null>(null);
  const [customDropCoords, setCustomDropCoords] = useState<Coordinates | null>(null);
  const [liveCoords, setLiveCoords] = useState<Coordinates | null>(null);

  // inDrive sheet UI states
  const [editingPickup, setEditingPickup] = useState<boolean>(false);
  const [editingSchedule, setEditingSchedule] = useState<boolean>(false);
  const [dropInputFocused, setDropInputFocused] = useState<boolean>(false);

  // Rider booking form + inDrive fare offer
  const [vehicleType, setVehicleType] = useState<VehicleTypeId>('auto');
  const [offerFareInput, setOfferFareInput] = useState<string>('');
  const [fareManuallyEdited, setFareManuallyEdited] = useState<boolean>(false);
  const [departureInput, setDepartureInput] = useState<string>(
    () => getScheduleBounds().minInput
  );
  const [allowSharing, setAllowSharing] = useState<boolean>(true);
  const [bookingBusy, setBookingBusy] = useState(false);

  // Captain counter-offer / bid state per rideId
  const [bidFareByRide, setBidFareByRide] = useState<Record<string, string>>({});
  const [bidEtaByRide, setBidEtaByRide] = useState<Record<string, string>>({});

  // Captain OTP & commission clearing state
  const [otpInput, setOtpInput] = useState('');
  const [upiReference, setUpiReference] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [captainBusy, setCaptainBusy] = useState(false);

  const latestCoordsRef = useRef<Coordinates | null>(null);

  useEffect(() => {
    if (isCaptainRole) {
      setModuleTab('book');
    }
  }, [isCaptainRole]);

  useEffect(() => {
    const unsubRides = subscribeNode<Record<string, RideRequest>>(
      RTDB_PATHS.rides,
      (data) => {
        const list = recordMapToArray(data).sort((a, b) => b.createdAt - a.createdAt);
        setRides(list);
      }
    );

    const unsubCaptain = isCaptainRole
      ? subscribeNode<CaptainRtdbRecord>(getCaptainPath(user.uid), (data) => {
          setCaptainProfile(data);
        })
      : () => {};

    return () => {
      unsubRides();
      unsubCaptain();
    };
  }, [user.uid, isCaptainRole]);

  // Continuous geolocation watcher so latest lat/lng is always ready
  useEffect(() => {
    if (!navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const coords: Coordinates = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        latestCoordsRef.current = coords;
        setLiveCoords(coords);
      },
      () => {
        // Ignore permission errors silently until user clicks Use GPS
      },
      {enableHighAccuracy: true, maximumAge: 1000, timeout: 5000}
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // Debounced free place search for Pickup
  useEffect(() => {
    const q = pickupQuery.trim();
    if (q.length < 2) {
      setPickupSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchFreePlaces(q)
        .then(setPickupSuggestions)
        .catch(() => setPickupSuggestions([]));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [pickupQuery]);

  // Debounced free place search for Drop
  useEffect(() => {
    const q = dropQuery.trim();
    if (q.length < 2) {
      setDropSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchFreePlaces(q)
        .then(setDropSuggestions)
        .catch(() => setDropSuggestions([]));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [dropQuery]);

  const rideRequestsOnly = useMemo(
    () =>
      rides.filter(
        (r) =>
          Boolean(r) &&
          typeof r === 'object' &&
          'pickupName' in r &&
          'dropName' in r &&
          'fare' in r
      ),
    [rides]
  );

  const captainVehicleType: VehicleTypeId = useMemo(
    () => captainProfile?.vehicleType || user.vehicleType || 'auto',
    [captainProfile?.vehicleType, user.vehicleType]
  );

  const effectivePickupCoords = useMemo<Coordinates>(() => {
    if (customPickupCoords) return customPickupCoords;
    const matched = CAMPUS_LOCATIONS.find(
      (l) => l.name.toLowerCase() === pickupQuery.trim().toLowerCase()
    );
    if (matched) return {lat: matched.lat, lng: matched.lng};
    return liveCoords || APP_CONFIG.defaultMapCenter;
  }, [customPickupCoords, pickupQuery, liveCoords]);

  const effectiveDropCoords = useMemo<Coordinates>(() => {
    if (customDropCoords) return customDropCoords;
    const matched = CAMPUS_LOCATIONS.find(
      (l) => l.name.toLowerCase() === dropQuery.trim().toLowerCase()
    );
    if (matched) return {lat: matched.lat, lng: matched.lng};
    return {
      lat: effectivePickupCoords.lat + 0.015,
      lng: effectivePickupCoords.lng + 0.015,
    };
  }, [customDropCoords, dropQuery, effectivePickupCoords]);

  const finalPickupName = useMemo(() => {
    const typed = pickupQuery.trim();
    if (customPickupCoords) {
      return typed
        ? `${typed} (${customPickupCoords.lat.toFixed(4)}, ${customPickupCoords.lng.toFixed(4)})`
        : 'Live GPS Pickup';
    }
    return typed || 'Selected Pickup';
  }, [pickupQuery, customPickupCoords]);

  const finalDropName = useMemo(() => {
    const typed = dropQuery.trim();
    if (customDropCoords) {
      return typed
        ? `${typed} (${customDropCoords.lat.toFixed(4)}, ${customDropCoords.lng.toFixed(4)})`
        : 'Selected Drop';
    }
    return typed || 'Selected Drop';
  }, [dropQuery, customDropCoords]);

  const distanceKm = useMemo(
    () => calculateHaversineKm(effectivePickupCoords, effectiveDropCoords),
    [effectivePickupCoords, effectiveDropCoords]
  );

  const selectedVehicleConfig = useMemo(
    () => VEHICLE_TYPES.find((v) => v.id === vehicleType) || VEHICLE_TYPES[0],
    [vehicleType]
  );

  const estimatedFare = useMemo(
    () => estimateFare(distanceKm, vehicleType),
    [distanceKm, vehicleType]
  );

  useEffect(() => {
    if (!fareManuallyEdited) {
      setOfferFareInput(String(estimatedFare));
    }
  }, [estimatedFare, fareManuallyEdited]);

  const riderOfferFare = useMemo(() => {
    const parsed = Number(offerFareInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return estimatedFare;
    return Math.round(parsed);
  }, [offerFareInput, estimatedFare]);

  const adjustRiderOffer = (delta: number) => {
    setFareManuallyEdited(true);
    const next = Math.max(10, riderOfferFare + delta);
    setOfferFareInput(String(next));
  };

  // Preset popular locations with live calculated km from current pickup
  const popularDestinationsWithKm = useMemo(
    () =>
      CAMPUS_LOCATIONS.filter(
        (loc) => loc.name.toLowerCase() !== pickupQuery.trim().toLowerCase()
      )
        .slice(0, 5)
        .map((loc) => ({
          ...loc,
          km: calculateHaversineKm(effectivePickupCoords, {
            lat: loc.lat,
            lng: loc.lng,
          }),
        })),
    [pickupQuery, effectivePickupCoords]
  );

  // Active rider ride
  const activeRiderRide = useMemo(
    () =>
      !isCaptainRole
        ? rideRequestsOnly.find(
            (r) =>
              r.riderId === user.uid &&
              r.status !== 'completed' &&
              r.status !== 'cancelled'
          ) || null
        : null,
    [rideRequestsOnly, user.uid, isCaptainRole]
  );

  const activeRiderBids = useMemo(() => {
    if (!activeRiderRide?.bids) return [];
    return Object.values(activeRiderRide.bids)
      .filter((b) => b.status === 'pending')
      .sort((a, b) => a.offeredFare - b.offeredFare || a.createdAt - b.createdAt);
  }, [activeRiderRide]);

  // Active captain ride
  const activeCaptainRide = useMemo(
    () =>
      isCaptainRole
        ? rideRequestsOnly.find(
            (r) =>
              r.captainId === user.uid &&
              (r.status === 'accepted' || r.status === 'ongoing')
          ) || null
        : null,
    [rideRequestsOnly, user.uid, isCaptainRole]
  );

  // Searching rides filtered by captain's registered vehicleType
  const searchingRides = useMemo(
    () =>
      isCaptainRole
        ? rideRequestsOnly.filter(
            (r) =>
              r.status === 'searching' &&
              r.riderId !== user.uid &&
              r.vehicleType === captainVehicleType
          )
        : [],
    [rideRequestsOnly, user.uid, isCaptainRole, captainVehicleType]
  );

  // Every-second RTDB lat/lng live sync for active Captain ride
  useEffect(() => {
    if (!isCaptainRole || !activeCaptainRide) return;

    const timer = window.setInterval(() => {
      const current =
        latestCoordsRef.current ||
        activeCaptainRide.captainCoords ||
        activeCaptainRide.pickupCoords;

      let nextCoords: Coordinates = current;
      if (!latestCoordsRef.current && activeCaptainRide.status === 'ongoing') {
        const target = activeCaptainRide.dropCoords;
        nextCoords = {
          lat: Number((current.lat + (target.lat - current.lat) * 0.12).toFixed(6)),
          lng: Number((current.lng + (target.lng - current.lng) * 0.12).toFixed(6)),
        };
      }

      const now = Date.now();
      patchNode(`${RTDB_PATHS.rides}/${activeCaptainRide.id}`, {
        captainCoords: nextCoords,
        lastLocationUpdatedAt: now,
      }).catch(() => {});

      patchNode(getCaptainPath(user.uid), {
        location: nextCoords,
        lastUpdated: now,
      }).catch(() => {});
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isCaptainRole, activeCaptainRide, user.uid]);

  const ensureCaptainRecord = async (): Promise<CaptainRtdbRecord> => {
    if (captainProfile) return captainProfile;
    const fresh: CaptainRtdbRecord = {
      captainId: user.uid,
      name: user.name,
      phone: user.phone,
      email: user.email,
      vehicleType: user.vehicleType || 'auto',
      vehicleNumber: user.vehicleNumber || 'PB-12-RPR-108',
      pendingCommission: user.pendingCommission || 0,
      canAcceptRides: user.canAcceptRides !== false,
      commissionStatus: 'clear',
      totalCompletedRides: 0,
      totalEarnings: 0,
      currentRideId: null,
      location: latestCoordsRef.current || APP_CONFIG.defaultMapCenter,
      lastUpdated: Date.now(),
    };
    await writeNode(getCaptainPath(user.uid), fresh);
    return fresh;
  };

  const handleUseCurrentGps = () => {
    setErrorMessage(null);
    if (!navigator.geolocation) {
      setErrorMessage('Geolocation is unavailable on this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: Coordinates = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        latestCoordsRef.current = coords;
        setLiveCoords(coords);
        setCustomPickupCoords(coords);
        setPickupQuery(`Current GPS (${coords.lat}, ${coords.lng})`);
        setPickupSuggestions([]);
        setEditingPickup(false);
        setActionMessage('Live GPS coordinates locked as pickup.');
      },
      () => {
        setErrorMessage('Location permission denied. Type a location or pick from suggestions.');
      },
      {enableHighAccuracy: true, timeout: 8000}
    );
  };

  const handleBookRide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCaptainRole) return;
    setErrorMessage(null);
    setActionMessage(null);

    if (!pickupQuery.trim() || !dropQuery.trim()) {
      setErrorMessage('Please enter both pickup and drop locations.');
      return;
    }

    const sameCoords =
      Math.abs(effectivePickupCoords.lat - effectiveDropCoords.lat) < 0.00005 &&
      Math.abs(effectivePickupCoords.lng - effectiveDropCoords.lng) < 0.00005;
    if (sameCoords && finalPickupName.toLowerCase() === finalDropName.toLowerCase()) {
      setErrorMessage('Pickup and drop locations must be different.');
      return;
    }

    if (riderOfferFare < 10) {
      setErrorMessage('Please enter a valid fare offer (minimum ₹10).');
      return;
    }

    const bounds = getScheduleBounds();
    const departureTimestamp = new Date(departureInput).getTime();
    if (Number.isNaN(departureTimestamp)) {
      setErrorMessage('Please select a valid departure date and time.');
      return;
    }
    if (departureTimestamp < bounds.minMs) {
      setErrorMessage('Rides can only be booked starting from tomorrow (at least 1 day ahead).');
      return;
    }
    if (departureTimestamp > bounds.maxMs) {
      setErrorMessage('Rides can only be reserved up to 1 month in advance.');
      return;
    }

    setBookingBusy(true);
    try {
      const now = Date.now();
      const otp = generateFourDigitOtp();

      const payload: Omit<RideRequest, 'id'> = {
        riderId: user.uid,
        riderName: user.name,
        riderEmail: user.email,
        riderPhone: user.phone,
        pickupId: 'custom_search',
        pickupName: finalPickupName,
        pickupZone: 'Custom',
        pickupCoords: effectivePickupCoords,
        dropId: 'custom_search',
        dropName: finalDropName,
        dropZone: 'Custom',
        dropCoords: effectiveDropCoords,
        vehicleType,
        distanceKm,
        fare: riderOfferFare,
        offeredFare: riderOfferFare,
        otp,
        status: 'searching',
        departureTimestamp,
        allowSharing,
        availableSeats: Math.max(1, selectedVehicleConfig.capacity - 1),
        captainId: null,
        captainName: null,
        captainPhone: null,
        captainCoords: null,
        bids: {},
        createdAt: now,
      };

      await pushNode(RTDB_PATHS.rides, payload);
      void notifyTelegramRideBooked({
        vehicleLabel: selectedVehicleConfig.label,
        pickupName: finalPickupName,
        dropName: finalDropName,
        fare: riderOfferFare,
        distanceKm,
        departureTimestamp,
        allowSharing,
        riderName: user.name,
        riderPhone: user.phone,
        riderEmail: user.email,
        otp,
      });

      setFareManuallyEdited(false);
      setActionMessage(
        `Offer posted at ${APP_CONFIG.currencySymbol}${riderOfferFare}! Waiting for Captain bids · OTP: ${otp}`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to book ride.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleUpdateRiderOffer = async (ride: RideRequest, nextFare: number) => {
    const cleanFare = Math.max(10, Math.round(nextFare));
    await patchNode(`${RTDB_PATHS.rides}/${ride.id}`, {
      fare: cleanFare,
      offeredFare: cleanFare,
    });
    setActionMessage(`Updated your fare offer to ${APP_CONFIG.currencySymbol}${cleanFare}.`);
  };

  const handleCancelRide = async (rideId: string) => {
    await patchNode(`${RTDB_PATHS.rides}/${rideId}`, {status: 'cancelled'});
    setActionMessage('Ride request cancelled.');
  };

  const handleAcceptOfferDirectly = async (ride: RideRequest) => {
    setErrorMessage(null);
    setActionMessage(null);
    setCaptainBusy(true);
    try {
      const cap = await ensureCaptainRecord();
      const activeVehicle = cap.vehicleType || captainVehicleType;
      if (ride.vehicleType !== activeVehicle) {
        setErrorMessage(
          `This ride requires ${ride.vehicleType.toUpperCase()}, while your registered vehicle is ${activeVehicle.toUpperCase()}.`
        );
        return;
      }
      if (!cap.canAcceptRides || cap.pendingCommission > 0) {
        setErrorMessage(
          `Ride acceptance blocked. Clear 10% commission (${APP_CONFIG.currencySymbol}${cap.pendingCommission}) and get Admin approval.`
        );
        return;
      }

      const startCoords = latestCoordsRef.current ||
        cap.location || {
          lat: ride.pickupCoords.lat + 0.004,
          lng: ride.pickupCoords.lng + 0.004,
        };

      await patchNode(`${RTDB_PATHS.rides}/${ride.id}`, {
        status: 'accepted',
        fare: ride.fare,
        captainId: user.uid,
        captainName: cap.name,
        captainPhone: cap.phone,
        captainVehicleNumber: cap.vehicleNumber,
        captainCoords: startCoords,
        lastLocationUpdatedAt: Date.now(),
      });

      await patchNode(getCaptainPath(user.uid), {
        currentRideId: ride.id,
        location: startCoords,
        lastUpdated: Date.now(),
      });

      setActionMessage('Rider offer accepted! Ride locked with you. Ask rider for 4-digit OTP to start.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not accept ride.');
    } finally {
      setCaptainBusy(false);
    }
  };

  const handleSendCounterOffer = async (ride: RideRequest) => {
    setErrorMessage(null);
    setActionMessage(null);

    const rawBid = bidFareByRide[ride.id] ?? String(ride.fare);
    const bidAmount = Math.round(Number(rawBid));
    if (!Number.isFinite(bidAmount) || bidAmount < 10) {
      setErrorMessage('Enter a valid counter-offer amount (minimum ₹10).');
      return;
    }

    const rawEta = bidEtaByRide[ride.id];
    const parsedEta = rawEta
      ? Math.max(1, Math.round(Number(rawEta)))
      : selectedVehicleConfig.etaMinutes;

    setCaptainBusy(true);
    try {
      const cap = await ensureCaptainRecord();
      const activeVehicle = cap.vehicleType || captainVehicleType;
      if (ride.vehicleType !== activeVehicle) {
        setErrorMessage(`You can only bid on ${activeVehicle.toUpperCase()} rides.`);
        return;
      }
      if (!cap.canAcceptRides || cap.pendingCommission > 0) {
        setErrorMessage(
          `Bidding locked. Clear 10% commission (${APP_CONFIG.currencySymbol}${cap.pendingCommission}) and get Admin approval.`
        );
        return;
      }

      const now = Date.now();
      const bidPayload: RideBid = {
        bidId: user.uid,
        captainId: user.uid,
        captainName: cap.name,
        captainPhone: cap.phone,
        captainVehicleNumber: cap.vehicleNumber,
        vehicleType: activeVehicle,
        offeredFare: bidAmount,
        etaMinutes: Number.isFinite(parsedEta) ? parsedEta : 5,
        status: 'pending',
        createdAt: ride.bids?.[user.uid]?.createdAt || now,
        updatedAt: now,
      };

      await writeNode(`${RTDB_PATHS.rides}/${ride.id}/bids/${user.uid}`, bidPayload);
      setActionMessage(
        `Counter-offer of ${APP_CONFIG.currencySymbol}${bidAmount} sent to ${ride.riderName}.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to send bid.');
    } finally {
      setCaptainBusy(false);
    }
  };

  const handleRiderAcceptBid = async (ride: RideRequest, bid: RideBid) => {
    setErrorMessage(null);
    setActionMessage(null);
    try {
      const startCoords = ride.pickupCoords;
      const updatedBids: Record<string, RideBid> = {};
      if (ride.bids) {
        Object.entries(ride.bids).forEach(([key, b]) => {
          updatedBids[key] = {
            ...b,
            status: key === bid.captainId ? 'accepted' : 'declined',
            updatedAt: Date.now(),
          };
        });
      }

      await patchNode(`${RTDB_PATHS.rides}/${ride.id}`, {
        status: 'accepted',
        fare: bid.offeredFare,
        captainId: bid.captainId,
        captainName: bid.captainName,
        captainPhone: bid.captainPhone,
        captainVehicleNumber: bid.captainVehicleNumber,
        captainCoords: {
          lat: startCoords.lat + 0.004,
          lng: startCoords.lng + 0.004,
        },
        bids: updatedBids,
      });

      await patchNode(getCaptainPath(bid.captainId), {
        currentRideId: ride.id,
        lastUpdated: Date.now(),
      });

      setActionMessage(
        `Accepted ${bid.captainName}'s offer of ${APP_CONFIG.currencySymbol}${bid.offeredFare}! Share OTP ${ride.otp} at pickup.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not accept bid.');
    }
  };

  const handleRiderDeclineBid = async (ride: RideRequest, bid: RideBid) => {
    try {
      await patchNode(`${RTDB_PATHS.rides}/${ride.id}/bids/${bid.captainId}`, {
        status: 'declined',
        updatedAt: Date.now(),
      });
      setActionMessage(`Declined offer from ${bid.captainName}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not decline bid.');
    }
  };

  const handleVerifyOtpAndStart = async (ride: RideRequest) => {
    setErrorMessage(null);
    if (otpInput.trim() !== ride.otp) {
      setErrorMessage('Invalid 4-digit OTP. Confirm the code shown on the Rider screen.');
      return;
    }

    setCaptainBusy(true);
    try {
      const startPos = latestCoordsRef.current || ride.pickupCoords;
      await patchNode(`${RTDB_PATHS.rides}/${ride.id}`, {
        status: 'ongoing',
        startedAt: Date.now(),
        captainCoords: startPos,
        lastLocationUpdatedAt: Date.now(),
      });
      setOtpInput('');
      setActionMessage('OTP verified! Trip started and 1-second live GPS tracking active.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start trip.');
    } finally {
      setCaptainBusy(false);
    }
  };

  const handleCompleteRide = async (ride: RideRequest) => {
    setErrorMessage(null);
    setCaptainBusy(true);
    try {
      const commission = Math.round(ride.fare * 0.1);
      const endPos = latestCoordsRef.current || ride.dropCoords;

      await patchNode(`${RTDB_PATHS.rides}/${ride.id}`, {
        status: 'completed',
        completedAt: Date.now(),
        captainCoords: endPos,
        commissionAmount: commission,
      });

      await transactNode<CaptainRtdbRecord>(getCaptainPath(user.uid), (current) => {
        const base: CaptainRtdbRecord = current || {
          captainId: user.uid,
          name: user.name,
          phone: user.phone,
          email: user.email,
          vehicleType: user.vehicleType || 'auto',
          vehicleNumber: user.vehicleNumber || 'PB-12-RPR-108',
          pendingCommission: 0,
          canAcceptRides: true,
          commissionStatus: 'clear',
          totalCompletedRides: 0,
          totalEarnings: 0,
          currentRideId: null,
          location: endPos,
          lastUpdated: Date.now(),
        };
        return {
          ...base,
          pendingCommission: (base.pendingCommission || 0) + commission,
          canAcceptRides: false,
          commissionStatus: 'locked_unpaid',
          totalCompletedRides: (base.totalCompletedRides || 0) + 1,
          totalEarnings: (base.totalEarnings || 0) + ride.fare,
          currentRideId: null,
          location: endPos,
          lastUpdated: Date.now(),
        };
      });

      await patchNode(`${RTDB_PATHS.users}/${user.uid}`, {
        pendingCommission: (captainProfile?.pendingCommission || 0) + commission,
        canAcceptRides: false,
        commissionStatus: 'locked_unpaid',
      });

      setActionMessage(
        `Ride completed! 10% platform fee (${APP_CONFIG.currencySymbol}${commission}) due. Complete payment & wait for Admin approval.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to complete ride.');
    } finally {
      setCaptainBusy(false);
    }
  };

  const handleClearCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setCaptainBusy(true);
    try {
      await ensureCaptainRecord();
      const refId = upiReference.trim() || `COMM_${Date.now()}`;
      await patchNode(getCaptainPath(user.uid), {
        commissionStatus: 'pending_admin_approval',
        commissionPaymentRef: refId,
        lastUpdated: Date.now(),
      });
      await patchNode(`${RTDB_PATHS.users}/${user.uid}`, {
        commissionStatus: 'pending_admin_approval',
        commissionPaymentRef: refId,
      });
      setUpiReference('');
      setActionMessage(
        'Commission payment submitted! Waiting for Admin CRM approval to unlock rides.'
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Commission submission failed.');
    } finally {
      setCaptainBusy(false);
    }
  };

  const displayRide = isCaptainRole ? activeCaptainRide : activeRiderRide;
  const mapPickup = displayRide ? displayRide.pickupCoords : effectivePickupCoords;
  const mapDrop = displayRide ? displayRide.dropCoords : effectiveDropCoords;
  const mapCaptain = displayRide?.captainCoords || (isCaptainRole ? liveCoords : null);

  const isCaptainLocked = Boolean(
    captainProfile &&
      (!captainProfile.canAcceptRides || (captainProfile.pendingCommission || 0) > 0)
  );

  const renderVehicleBadgeIcon = (id: VehicleTypeId) => {
    if (id === 'bike') {
      return <Bike className="h-5 w-5 text-[#c6ff00]" />;
    }
    return <Car className="h-5 w-5 text-[#c6ff00]" />;
  };

  return (
    <div className="space-y-4 [color-scheme:dark]">
      {/* Compact Top Mode Switcher for Rider (Cab / Co-Riders) */}
      {!isCaptainRole && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#18191b] px-3 py-2">
          <div className="flex items-center gap-2 pl-1">
            <span className="h-2 w-2 rounded-full bg-[#c6ff00]" />
            <span className="text-xs font-semibold text-zinc-300">
              {activeRiderRide ? 'Choose a driver' : 'City & Intercity Ride'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0e0f10] p-1">
            <button
              type="button"
              onClick={() => setModuleTab('book')}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                moduleTab === 'book'
                  ? 'bg-[#2a2c30] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Car className="h-3.5 w-3.5 text-[#c6ff00]" />
              <span>Ride</span>
            </button>
            <button
              type="button"
              onClick={() => setModuleTab('coriders')}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                moduleTab === 'coriders'
                  ? 'bg-[#2a2c30] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Users className="h-3.5 w-3.5 text-[#c6ff00]" />
              <span>Co-Riders (±2h)</span>
            </button>
          </div>
        </div>
      )}

      {actionMessage && (
        <div className={alertOk}>
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{actionMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className={alertErr}>
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {!isCaptainRole && moduleTab === 'coriders' ? (
        <div className="space-y-3 [&_.bg-white]:bg-zinc-950/80 [&_.bg-slate-50]:bg-white/[0.03] [&_.bg-slate-100]:bg-white/[0.06] [&_.border-slate-200]:border-white/10 [&_.border-slate-100]:border-white/10 [&_.text-slate-900]:text-zinc-100 [&_.text-slate-700]:text-zinc-300 [&_.text-slate-600]:text-zinc-400 [&_.text-slate-500]:text-zinc-500 [&_input]:border-white/10 [&_input]:bg-black/60 [&_input]:text-zinc-100 [&_select]:border-white/10 [&_select]:bg-black/60 [&_select]:text-zinc-100">
          <CoRidersTab
            user={user}
            rides={rideRequestsOnly}
            defaultTimeMs={new Date(departureInput).getTime() || scheduleBounds.minMs}
          />
        </div>
      ) : !isCaptainRole ? (
        /* ================= RIDER UI: INDRIVE DARK SHEET + LIVE MAP ================= */
        activeRiderRide ? (
          /* SCREEN 2: INDRIVE "CHOOSE A DRIVER" / ACTIVE TRIP VIEW */
          <div className="mx-auto max-w-xl overflow-hidden rounded-[28px] border border-white/10 bg-[#0d0e10] shadow-2xl">
            {/* Top Bar */}
            <div className="flex items-center justify-between border-b border-white/10 bg-[#141518] px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  {activeRiderRide.status === 'searching'
                    ? 'Choose a driver'
                    : activeRiderRide.status === 'accepted'
                    ? 'Driver on the way'
                    : 'Trip in progress'}
                </h2>
                <p className="mt-0.5 truncate text-xs text-zinc-400">
                  {activeRiderRide.pickupName} → {activeRiderRide.dropName}
                </p>
              </div>
              <div className="rounded-xl border border-[#c6ff00]/30 bg-[#c6ff00]/10 px-3 py-1.5 text-right">
                <span className="block text-[10px] font-medium uppercase tracking-wider text-[#c6ff00]">
                  Start OTP
                </span>
                <span className="font-mono text-base font-bold tracking-widest text-white">
                  {activeRiderRide.otp}
                </span>
              </div>
            </div>

            {/* Compact Live Map Strip */}
            <div className="relative h-44 w-full overflow-hidden border-b border-white/10 [&_.leaflet-container]:bg-zinc-950 [&_.leaflet-tile-pane]:invert [&_.leaflet-tile-pane]:hue-rotate-180">
              <LeafletMap
                pickup={mapPickup}
                pickupLabel={activeRiderRide.pickupName}
                drop={mapDrop}
                dropLabel={activeRiderRide.dropName}
                captain={mapCaptain}
                captainLabel={
                  activeRiderRide.captainName
                    ? `Captain ${activeRiderRide.captainName}`
                    : 'Captain'
                }
                heightClass="h-44"
              />
              {activeRiderRide.captainCoords && (
                <div className="absolute bottom-2.5 left-3 z-[400] rounded-full border border-white/15 bg-[#18191b]/95 px-3 py-1 font-mono text-[11px] text-[#c6ff00] backdrop-blur">
                  Live GPS: {activeRiderRide.captainCoords.lat.toFixed(4)},{' '}
                  {activeRiderRide.captainCoords.lng.toFixed(4)}
                </div>
              )}
            </div>

            {/* Driver Bids / Active Driver Card Area */}
            <div className="space-y-3 bg-[#0d0e10] p-4">
              {activeRiderRide.status === 'searching' ? (
                <>
                  {/* Rider's current offer pill with quick raise/lower */}
                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#1c1d20] px-4 py-3">
                    <div>
                      <p className="text-[11px] text-zinc-400">Your current offer</p>
                      <p className="font-mono text-xl font-bold text-white tabular-nums">
                        {APP_CONFIG.currencySymbol}
                        {activeRiderRide.fare}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRiderOffer(activeRiderRide, activeRiderRide.fare - 5)
                        }
                        className="h-9 cursor-pointer rounded-xl bg-[#2a2c30] px-3.5 text-xs font-bold text-white hover:bg-[#35383d]"
                      >
                        -5
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRiderOffer(activeRiderRide, activeRiderRide.fare + 5)
                        }
                        className="h-9 cursor-pointer rounded-xl bg-[#c6ff00] px-3.5 text-xs font-bold text-black hover:bg-[#d4ff33]"
                      >
                        +5 Raise
                      </button>
                    </div>
                  </div>

                  {/* Driver Offer Cards (inDrive style) */}
                  {activeRiderBids.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-[#1c1d20] p-6 text-center">
                      <div className="mx-auto mb-2.5 h-2 w-24 animate-pulse rounded-full bg-[#c6ff00]/60" />
                      <p className="text-sm font-semibold text-white">
                        Sending your offer to nearby {activeRiderRide.vehicleType.toUpperCase()} drivers...
                      </p>
                      <p className="mt-1 text-xs text-zinc-400">
                        {formatInDriveDate(activeRiderRide.departureTimestamp)} ·{' '}
                        {activeRiderRide.distanceKm} km
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activeRiderBids.map((bid) => (
                        <div
                          key={bid.captainId}
                          className="space-y-3 rounded-2xl bg-[#1f2023] p-4 shadow-lg"
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="font-display text-2xl font-bold text-white tabular-nums">
                                {APP_CONFIG.currencySymbol}
                                {bid.offeredFare.toLocaleString('en-IN')}
                              </p>
                              <p className="mt-1 text-sm font-semibold text-zinc-200">
                                {formatInDriveDate(activeRiderRide.departureTimestamp)}
                              </p>
                            </div>
                            {bid.etaMinutes && (
                              <span className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-zinc-200">
                                ~{bid.etaMinutes} min
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-zinc-700 to-zinc-800 text-sm font-bold text-white ring-1 ring-white/15">
                              {bid.captainName.slice(0, 1).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-bold text-white">
                                  {bid.captainName}
                                </span>
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                <span className="text-xs font-semibold text-zinc-200">5.0</span>
                                <span className="text-xs text-zinc-400">(Verified)</span>
                              </div>
                              <p className="truncate text-xs text-zinc-300">
                                {bid.vehicleType.toUpperCase()} · {bid.captainVehicleNumber}
                              </p>
                            </div>
                          </div>

                          <p className="text-xs text-zinc-400">
                            {formatRelativeBidTime(bid.updatedAt || bid.createdAt)}
                          </p>

                          <div className="grid grid-cols-2 gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={() => handleRiderDeclineBid(activeRiderRide, bid)}
                              className="h-11 cursor-pointer rounded-xl bg-[#2f3034] text-sm font-semibold text-white transition hover:bg-[#3a3b40]"
                            >
                              Decline
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRiderAcceptBid(activeRiderRide, bid)}
                              className="h-11 cursor-pointer rounded-xl bg-[#c6ff00] text-sm font-bold text-black transition hover:bg-[#d4ff33]"
                            >
                              Accept
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                /* Assigned Captain Card once accepted/ongoing */
                <div className="space-y-3 rounded-2xl bg-[#1f2023] p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-zinc-400">Agreed Fare</p>
                      <p className="font-mono text-2xl font-bold text-white">
                        {APP_CONFIG.currencySymbol}
                        {activeRiderRide.fare}
                      </p>
                    </div>
                    {activeRiderRide.captainPhone && (
                      <a
                        href={`tel:${activeRiderRide.captainPhone}`}
                        className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#c6ff00] px-4 text-sm font-bold text-black hover:bg-[#d4ff33]"
                      >
                        <Phone className="h-4 w-4" />
                        <span>Call Driver</span>
                      </a>
                    )}
                  </div>
                  <div className="border-t border-white/10 pt-3">
                    <p className="text-sm font-bold text-white">
                      {activeRiderRide.captainName} · {activeRiderRide.captainVehicleNumber}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Share OTP <strong className="text-[#c6ff00]">{activeRiderRide.otp}</strong> with your driver to start the trip.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom inDrive Footer Bar */}
            {activeRiderRide.status === 'searching' && (
              <div className="rounded-t-2xl bg-[#18191b] px-4 pb-5 pt-3">
                <div className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-zinc-600" />
                <p className="text-center text-sm font-semibold text-white">
                  Drivers can offer different fare and pickup time
                </p>
                <div className="my-3.5 h-[2px] w-full bg-gradient-to-r from-transparent via-[#c6ff00] to-transparent" />
                <button
                  type="button"
                  onClick={() => handleCancelRide(activeRiderRide.id)}
                  className="h-12 w-full cursor-pointer rounded-xl bg-[#27282c] text-sm font-semibold text-[#ff6b6b] transition hover:bg-[#313238]"
                >
                  Cancel request
                </button>
              </div>
            )}
          </div>
        ) : (
          /* SCREEN 1: INDRIVE MAP + FLOATING PICKUP PILL + DARK BOTTOM SHEET */
          <div className="mx-auto max-w-2xl overflow-hidden rounded-[28px] border border-white/10 bg-[#141518] shadow-2xl">
            {/* Map Section with Floating Top Pickup Card & GPS Button */}
            <div className="relative h-72 w-full sm:h-80 [&_.leaflet-container]:bg-zinc-950 [&_.leaflet-tile-pane]:invert [&_.leaflet-tile-pane]:hue-rotate-180">
              <LeafletMap
                pickup={mapPickup}
                pickupLabel={finalPickupName}
                drop={mapDrop}
                dropLabel={finalDropName}
                captain={mapCaptain}
                captainLabel="Captain"
                heightClass="h-72 sm:h-80"
              />

              {/* Floating Top Pickup Card */}
              <div className="absolute left-3 right-3 top-3 z-[450] mx-auto max-w-md">
                {!editingPickup ? (
                  <button
                    type="button"
                    onClick={() => setEditingPickup(true)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-[#1c1d20]/95 px-4 py-3 text-left shadow-xl ring-1 ring-white/10 backdrop-blur transition hover:bg-[#232529]"
                  >
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-zinc-400">
                        Pickup point
                      </span>
                      <span className="block truncate text-sm font-bold text-white">
                        {pickupQuery || 'Set pickup location'}
                      </span>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                  </button>
                ) : (
                  <div className="space-y-2 rounded-2xl bg-[#1c1d20] p-3 shadow-2xl ring-1 ring-white/15">
                    <div className="flex items-center gap-2">
                      <Search className="h-4 w-4 shrink-0 text-[#c6ff00]" />
                      <input
                        type="text"
                        autoFocus
                        value={pickupQuery}
                        onChange={(e) => {
                          setPickupQuery(e.target.value);
                          setCustomPickupCoords(null);
                        }}
                        placeholder="Search pickup point..."
                        className="w-full bg-transparent text-sm font-semibold text-white outline-none placeholder:text-zinc-500"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingPickup(false)}
                        className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {pickupSuggestions.length > 0 && (
                      <div className="max-h-40 overflow-y-auto border-t border-white/10 pt-1.5">
                        {pickupSuggestions.map((item) => (
                          <button
                            key={`${item.lat}-${item.lng}-${item.displayName}`}
                            type="button"
                            onClick={() => {
                              setPickupQuery(item.shortName);
                              setCustomPickupCoords({lat: item.lat, lng: item.lng});
                              setPickupSuggestions([]);
                              setEditingPickup(false);
                            }}
                            className="block w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
                          >
                            <p className="text-xs font-semibold text-white">{item.shortName}</p>
                            <p className="truncate text-[10px] text-zinc-400">
                              {item.displayName}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Floating GPS Re-Center Button (bottom-right of map) */}
              <button
                type="button"
                onClick={handleUseCurrentGps}
                title="Use current GPS location"
                className="absolute bottom-4 right-4 z-[450] flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl bg-[#1c1d20]/95 text-white shadow-xl ring-1 ring-white/15 transition hover:bg-[#2a2c30]"
              >
                <Navigation className="h-4 w-4 text-[#c6ff00]" />
              </button>
            </div>

            {/* Schedule & Destination Banner Strip (inDrive City-to-City style strip) */}
            <div className="border-y border-white/10 bg-[#1f2023] px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2a2c30] text-[#c6ff00]">
                    <CalendarClock className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-zinc-400">Scheduled</p>
                    <button
                      type="button"
                      onClick={() => setEditingSchedule((prev) => !prev)}
                      className="cursor-pointer text-left text-xs font-bold text-[#c6ff00] hover:underline"
                    >
                      {editingSchedule ? 'Done' : 'Change time'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setEditingSchedule((prev) => !prev)}
                  className="cursor-pointer text-right"
                >
                  <p className="text-sm font-bold text-white">
                    {formatInDriveDate(departureInput)}
                  </p>
                  <p className="flex items-center justify-end gap-1 text-xs font-medium text-zinc-300">
                    <ArrowRight className="h-3 w-3 text-[#c6ff00]" />
                    <span className="max-w-[180px] truncate">
                      {dropQuery.trim() || 'Select destination'}
                    </span>
                  </p>
                </button>
              </div>

              {editingSchedule && (
                <div className="mt-3 border-t border-white/10 pt-3">
                  <input
                    type="datetime-local"
                    min={scheduleBounds.minInput}
                    max={scheduleBounds.maxInput}
                    value={departureInput}
                    onChange={(e) => setDepartureInput(e.target.value)}
                    className={fieldCls}
                  />
                  <p className="mt-1 text-[11px] text-zinc-400">
                    Available window: starting tomorrow up to 1 month ahead.
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Sheet Form */}
            <form onSubmit={handleBookRide} className="space-y-4 bg-[#18191b] p-4 sm:p-5">
              {/* Grab Handle */}
              <div className="mx-auto h-1 w-9 rounded-full bg-zinc-600" />

              {/* Horizontal Vehicle Selector Strip */}
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {VEHICLE_TYPES.map((v) => {
                  const vFare = estimateFare(distanceKm, v.id);
                  const active = vehicleType === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setVehicleType(v.id);
                        setFareManuallyEdited(false);
                      }}
                      className={`flex min-w-[104px] shrink-0 cursor-pointer flex-col items-start rounded-2xl px-3 py-2.5 text-left transition ${
                        active
                          ? 'bg-[#2a2c31] ring-2 ring-[#c6ff00]'
                          : 'bg-[#212226] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        {renderVehicleBadgeIcon(v.id)}
                        <span className="font-mono text-[11px] font-bold text-zinc-300">
                          {APP_CONFIG.currencySymbol}
                          {vFare}
                        </span>
                      </div>
                      <span className="mt-2 text-xs font-bold text-white">{v.label}</span>
                      <span className="text-[10px] text-zinc-400">
                        {v.etaMinutes}m · {v.capacity} seats
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* inDrive "Where to & for how much?" Combined Search + Fare Pill */}
              <div className="space-y-2.5 rounded-2xl bg-[#25262a] p-3 ring-1 ring-white/10">
                <div className="flex items-center gap-2.5">
                  <Search className="h-5 w-5 shrink-0 text-zinc-300" />
                  <input
                    type="text"
                    value={dropQuery}
                    onFocus={() => setDropInputFocused(true)}
                    onBlur={() => window.setTimeout(() => setDropInputFocused(false), 180)}
                    onChange={(e) => {
                      setDropQuery(e.target.value);
                      setCustomDropCoords(null);
                    }}
                    placeholder="Where to & for how much?"
                    className="w-full bg-transparent text-base font-semibold text-white outline-none placeholder:text-zinc-400"
                  />
                  {dropQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setDropQuery('');
                        setCustomDropCoords(null);
                      }}
                      className="rounded-lg p-1 text-zinc-400 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Inline Adjustable Fare Row */}
                <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                  <span className="text-xs font-medium text-zinc-400">
                    Your fare ({distanceKm} km · est {APP_CONFIG.currencySymbol}
                    {estimatedFare})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => adjustRiderOffer(-5)}
                      className="h-8 cursor-pointer rounded-lg bg-[#18191b] px-2.5 text-xs font-bold text-zinc-200 hover:bg-black"
                    >
                      -5
                    </button>
                    <div className="flex items-center rounded-lg bg-[#18191b] px-2.5 py-1 ring-1 ring-[#c6ff00]/40">
                      <span className="font-mono text-sm font-bold text-[#c6ff00]">
                        {APP_CONFIG.currencySymbol}
                      </span>
                      <input
                        type="number"
                        min={10}
                        step={1}
                        value={offerFareInput}
                        onChange={(e) => {
                          setFareManuallyEdited(true);
                          setOfferFareInput(e.target.value);
                        }}
                        className="w-14 bg-transparent text-center font-mono text-sm font-bold text-white outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => adjustRiderOffer(5)}
                      className="h-8 cursor-pointer rounded-lg bg-[#18191b] px-2.5 text-xs font-bold text-zinc-200 hover:bg-black"
                    >
                      +5
                    </button>
                  </div>
                </div>
              </div>

              {/* Autocomplete Results OR Popular Nearby Destinations with km (like screenshot) */}
              {dropInputFocused && dropSuggestions.length > 0 ? (
                <div className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-[#1f2023]">
                  {dropSuggestions.map((item) => {
                    const itemKm = calculateHaversineKm(effectivePickupCoords, {
                      lat: item.lat,
                      lng: item.lng,
                    });
                    return (
                      <button
                        key={`${item.lat}-${item.lng}-${item.displayName}`}
                        type="button"
                        onClick={() => {
                          setDropQuery(item.shortName);
                          setCustomDropCoords({lat: item.lat, lng: item.lng});
                          setDropSuggestions([]);
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-left transition hover:bg-white/5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <MapPin className="h-4 w-4 shrink-0 text-zinc-400" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">
                              {item.shortName}
                            </p>
                            <p className="truncate text-xs text-zinc-400">
                              {item.displayName}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-xs text-zinc-400">
                          {itemKm} km
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-[#1c1d20]">
                  {popularDestinationsWithKm.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => {
                        setDropQuery(loc.name);
                        setCustomDropCoords({lat: loc.lat, lng: loc.lng});
                        setFareManuallyEdited(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-3 text-left transition hover:bg-white/5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-zinc-500 text-zinc-300">
                          <span className="h-2 w-2 rounded-full bg-zinc-300" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">
                            {loc.name}
                          </p>
                          <p className="truncate text-xs text-zinc-400">{loc.zone}</p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-medium text-zinc-400 tabular-nums">
                        {loc.km} km
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Co-Rider Toggle */}
              <label className="flex cursor-pointer items-center justify-between rounded-2xl bg-[#1f2023] px-4 py-3 text-xs font-medium text-zinc-300">
                <span>Share ride in Co-Riders (±2h) to split fare</span>
                <input
                  type="checkbox"
                  checked={allowSharing}
                  onChange={(e) => setAllowSharing(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#c6ff00]"
                />
              </label>

              {/* Primary Lime-Green inDrive CTA Button */}
              <button
                type="submit"
                disabled={bookingBusy}
                className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#c6ff00] px-5 text-sm font-bold text-black shadow-lg transition hover:bg-[#d4ff33] disabled:opacity-60"
              >
                <Navigation className="h-4 w-4" />
                <span>
                  {bookingBusy
                    ? 'Finding drivers...'
                    : `Find a driver · ${APP_CONFIG.currencySymbol}${riderOfferFare}`}
                </span>
              </button>
            </form>
          </div>
        )
      ) : (
        /* ================= CAPTAIN CONSOLE (BACKEND & LOGIC INTACT) ================= */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            {isCaptainLocked && captainProfile ? (
              <RgbPanel
                tag="form"
                onSubmit={handleClearCommission}
                surfaceClassName="space-y-4 p-6"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-6 w-6 shrink-0 text-amber-300" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      10% Commission Due · Admin Approval Required
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                      Submit your 10% platform commission below, then wait for Admin CRM approval to unlock new rides.
                    </p>
                  </div>
                </div>

                <div
                  className={`flex items-center justify-between px-4 py-3 ${insetCard} border-amber-400/25`}
                >
                  <span className="text-xs font-semibold text-zinc-400">
                    Pending 10% Commission
                  </span>
                  <span className="font-mono text-xl font-bold text-amber-300 tabular-nums">
                    {APP_CONFIG.currencySymbol}
                    {captainProfile.pendingCommission}
                  </span>
                </div>

                <div>
                  <label className={labelCls}>UPI / Payment Reference ID</label>
                  <input
                    type="text"
                    value={upiReference}
                    onChange={(e) => setUpiReference(e.target.value)}
                    placeholder="UPI Ref / Payment ID"
                    className={`mt-1.5 ${fieldCls} font-mono`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={captainBusy}
                  className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#c6ff00] px-5 text-sm font-bold text-black hover:bg-[#d4ff33] disabled:opacity-60"
                >
                  <CreditCard className="h-4 w-4" />
                  <span>
                    {captainBusy
                      ? 'Submitting...'
                      : `Pay 10% Commission (${APP_CONFIG.currencySymbol}${captainProfile.pendingCommission})`}
                  </span>
                </button>
              </RgbPanel>
            ) : activeCaptainRide ? (
              <RgbPanel surfaceClassName="space-y-4 p-6">
                <div>
                  <p className="text-xs font-semibold text-[#c6ff00]">
                    {activeCaptainRide.status === 'accepted'
                      ? 'Ride Locked With You · 1s Live GPS Active'
                      : 'Trip Ongoing · 1s Live GPS Active'}
                  </p>
                  <h2 className="mt-1 font-display text-lg font-bold text-white">
                    {activeCaptainRide.pickupName} → {activeCaptainRide.dropName}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400 tabular-nums">
                    Rider: {activeCaptainRide.riderName} · {activeCaptainRide.riderPhone} ·
                    Agreed Fare{' '}
                    <strong className="text-white">
                      {APP_CONFIG.currencySymbol}
                      {activeCaptainRide.fare}
                    </strong>
                  </p>
                  {(activeCaptainRide.captainCoords || liveCoords) && (
                    <p className="mt-1 font-mono text-[11px] text-sky-300 tabular-nums">
                      RTDB Coords:{' '}
                      {(activeCaptainRide.captainCoords || liveCoords)!.lat.toFixed(5)},{' '}
                      {(activeCaptainRide.captainCoords || liveCoords)!.lng.toFixed(5)}
                    </p>
                  )}
                </div>

                {activeCaptainRide.status === 'accepted' ? (
                  <div className="space-y-3 border-t border-white/10 pt-4">
                    <label className={labelCls}>Enter 4-Digit Rider OTP to Start Ride</label>
                    <input
                      type="text"
                      maxLength={4}
                      inputMode="numeric"
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="4-digit OTP"
                      className="h-12 w-full rounded-xl border border-white/10 bg-black/60 px-4 text-center font-mono text-lg font-bold tracking-widest text-white outline-none focus:border-[#c6ff00]"
                    />
                    <button
                      type="button"
                      disabled={captainBusy || otpInput.length !== 4}
                      onClick={() => handleVerifyOtpAndStart(activeCaptainRide)}
                      className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#c6ff00] text-sm font-bold text-black hover:bg-[#d4ff33] disabled:opacity-50"
                    >
                      <KeyRound className="h-4 w-4" />
                      <span>Verify OTP & Start Ride</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 border-t border-white/10 pt-4">
                    <p className="text-xs text-zinc-400 tabular-nums">
                      Completing this ride calculates a 10% fee (
                      <strong className="text-white">
                        {APP_CONFIG.currencySymbol}
                        {Math.round(activeCaptainRide.fare * 0.1)}
                      </strong>
                      ) and locks new rides until paid & approved by Admin.
                    </p>
                    <button
                      type="button"
                      disabled={captainBusy}
                      onClick={() => handleCompleteRide(activeCaptainRide)}
                      className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#c6ff00] text-sm font-bold text-black hover:bg-[#d4ff33] disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Complete Ride · {APP_CONFIG.currencySymbol}
                        {activeCaptainRide.fare}
                      </span>
                    </button>
                  </div>
                )}
              </RgbPanel>
            ) : (
              <RgbPanel surfaceClassName="space-y-4 p-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-white">
                    Available {captainVehicleType.toUpperCase()} Rides ({searchingRides.length})
                  </h2>
                  <span className="text-xs font-semibold text-[#c6ff00]">Online</span>
                </div>

                {searchingRides.length === 0 ? (
                  <p className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-center text-xs text-zinc-500">
                    No {captainVehicleType.toUpperCase()} ride requests right now. Matching rides appear live.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {searchingRides.map((ride) => {
                      const myExistingBid = ride.bids?.[user.uid];
                      const currentBidVal =
                        bidFareByRide[ride.id] ??
                        String(myExistingBid?.offeredFare ?? ride.fare);
                      const currentEtaVal =
                        bidEtaByRide[ride.id] ?? String(myExistingBid?.etaMinutes ?? 5);

                      return (
                        <div
                          key={ride.id}
                          className="space-y-3 rounded-2xl border border-white/10 bg-[#1c1d20] p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-medium text-zinc-400">
                                {ride.riderName} · {ride.vehicleType.toUpperCase()}
                              </p>
                              <p className="mt-0.5 text-sm font-bold text-white">
                                {ride.pickupName} → {ride.dropName}
                              </p>
                              <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                                {ride.distanceKm} km · 10% Fee: {APP_CONFIG.currencySymbol}
                                {Math.round(ride.fare * 0.1)}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="block text-[10px] font-medium text-zinc-400">
                                Rider Offer
                              </span>
                              <span className="font-mono text-lg font-bold text-white tabular-nums">
                                {APP_CONFIG.currencySymbol}
                                {ride.fare}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={captainBusy}
                            onClick={() => handleAcceptOfferDirectly(ride)}
                            className="h-10 w-full cursor-pointer rounded-xl bg-[#c6ff00] text-xs font-bold text-black hover:bg-[#d4ff33] disabled:opacity-50"
                          >
                            Accept {APP_CONFIG.currencySymbol}
                            {ride.fare}
                          </button>

                          <div className="grid grid-cols-12 gap-2 pt-1">
                            <input
                              type="number"
                              min={10}
                              value={currentBidVal}
                              onChange={(e) =>
                                setBidFareByRide((prev) => ({
                                  ...prev,
                                  [ride.id]: e.target.value,
                                }))
                              }
                              placeholder="Your ₹"
                              className="col-span-5 h-10 rounded-xl border border-white/10 bg-black/60 px-2.5 font-mono text-xs font-bold text-white outline-none focus:border-[#c6ff00]"
                            />
                            <input
                              type="number"
                              min={1}
                              value={currentEtaVal}
                              onChange={(e) =>
                                setBidEtaByRide((prev) => ({
                                  ...prev,
                                  [ride.id]: e.target.value,
                                }))
                              }
                              placeholder="ETA min"
                              className="col-span-3 h-10 rounded-xl border border-white/10 bg-black/60 px-2 font-mono text-xs font-semibold text-white outline-none focus:border-[#c6ff00]"
                            />
                            <button
                              type="button"
                              disabled={captainBusy}
                              onClick={() => handleSendCounterOffer(ride)}
                              className="col-span-4 inline-flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl bg-[#2a2c30] text-xs font-semibold text-white hover:bg-[#34363b] disabled:opacity-50"
                            >
                              <Gavel className="h-3.5 w-3.5 text-[#c6ff00]" />
                              <span>{myExistingBid ? 'Update' : 'Offer'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </RgbPanel>
            )}
          </div>

          <div className="space-y-4 lg:col-span-7">
            <RgbPanel glow={false} surfaceClassName="p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    Live Route Map (1s RTDB Lat/Lng)
                  </h2>
                  <p className="text-xs text-zinc-500">
                    P = Pickup · D = Drop · C = Live Captain Location
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#c6ff00] tabular-nums">
                  {displayRide ? `${displayRide.distanceKm} km` : `${distanceKm} km`}
                </span>
              </div>

              <div className="overflow-hidden rounded-2xl border border-white/10 [&_.leaflet-container]:bg-zinc-950 [&_.leaflet-tile-pane]:invert [&_.leaflet-tile-pane]:hue-rotate-180">
                <LeafletMap
                  pickup={mapPickup}
                  pickupLabel={displayRide?.pickupName || finalPickupName}
                  drop={mapDrop}
                  dropLabel={displayRide?.dropName || finalDropName}
                  captain={mapCaptain}
                  captainLabel={
                    displayRide?.captainName ? `Captain ${displayRide.captainName}` : 'Captain'
                  }
                  heightClass="h-72 sm:h-[420px]"
                />
              </div>
            </RgbPanel>
          </div>
        </div>
      )}
    </div>
  );
};
