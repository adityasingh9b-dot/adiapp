import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Gavel,
  KeyRound,
  Navigation,
  Phone,
  QrCode,
  Star,
  Users,
  XCircle,
} from 'lucide-react';
import {
  APP_CONFIG,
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
import {generateFourDigitOtp} from '../utils/geoUtils';
import {CoRidersTab} from './CoRidersTab';
import {
  RgbPanel,
  alertErr,
  alertOk,
  eyebrow,
  fieldCls,
  ghostBtn,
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

const ROOT_CAPTAINS_PATH = 'captains';

const RGB_FLASH_STYLES = `
@keyframes rgbFlashGlow {
  0% {
    border-color: rgba(56, 189, 248, 0.9);
    box-shadow: 0 0 18px rgba(56, 189, 248, 0.55), inset 0 0 10px rgba(56, 189, 248, 0.2);
  }
  25% {
    border-color: rgba(168, 85, 247, 0.9);
    box-shadow: 0 0 22px rgba(168, 85, 247, 0.6), inset 0 0 10px rgba(168, 85, 247, 0.22);
  }
  50% {
    border-color: rgba(244, 63, 94, 0.9);
    box-shadow: 0 0 22px rgba(244, 63, 94, 0.6), inset 0 0 10px rgba(244, 63, 94, 0.22);
  }
  75% {
    border-color: rgba(52, 211, 153, 0.9);
    box-shadow: 0 0 22px rgba(52, 211, 153, 0.6), inset 0 0 10px rgba(52, 211, 153, 0.22);
  }
  100% {
    border-color: rgba(56, 189, 248, 0.9);
    box-shadow: 0 0 18px rgba(56, 189, 248, 0.55), inset 0 0 10px rgba(56, 189, 248, 0.2);
  }
}

.rgb-flash-btn {
  background: linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(24, 24, 27, 0.92));
  border: 1.5px solid rgba(56, 189, 248, 0.85);
  color: #ffffff;
  animation: rgbFlashGlow 2.4s linear infinite;
}

.rgb-flash-btn:hover:not(:disabled) {
  filter: brightness(1.18);
  transform: translateY(-1px);
}
`;

const PRIMARY_BTN_CLS =
  'rgb-flash-btn flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50';

const ACCENT_GRADIENT_TEXT =
  'bg-gradient-to-r from-sky-300 via-cyan-200 to-lime-200 bg-clip-text text-transparent';

function toLocalDatetimeInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatTripTime(msOrIso: number | string): string {
  const d = new Date(msOrIso);
  if (Number.isNaN(d.getTime())) return 'Flexible';
  return d.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatRelativeBidTime(ts?: number): string {
  if (!ts) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min ago`;
  return `${Math.floor(mins / 60)}h ago`;
}

function getGoogleMapsSearchUrl(locationText: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    locationText.trim()
  )}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function getScheduleBounds(nowMs = Date.now()) {
  const now = new Date(nowMs);
  const minDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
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
  return `${ROOT_CAPTAINS_PATH}/${uid}`;
}

function getCommissionQrSrc(amount: number, captainId: string): string {
  const cfg = APP_CONFIG as unknown as Record<string, unknown>;
  const customQr =
    typeof cfg.commissionQrUrl === 'string'
      ? cfg.commissionQrUrl
      : typeof cfg.paymentQrUrl === 'string'
      ? cfg.paymentQrUrl
      : typeof cfg.qrCodeUrl === 'string'
      ? cfg.qrCodeUrl
      : '';

  if (customQr.trim()) {
    return customQr.trim();
  }

  const upiId =
    typeof cfg.commissionUpiId === 'string' && cfg.commissionUpiId.trim()
      ? cfg.commissionUpiId.trim()
      : 'commission@upi';
  const payeeName =
    typeof cfg.appName === 'string' && cfg.appName.trim()
      ? cfg.appName.trim()
      : 'Commission Payment';

  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
    payeeName
  )}&am=${encodeURIComponent(String(amount))}&cu=INR&tn=${encodeURIComponent(
    `Commission-${captainId}`
  )}`;

  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=10&data=${encodeURIComponent(
    upiUri
  )}`;
}

async function notifyTelegramRideBooked(params: {
  vehicleLabel: string;
  pickupName: string;
  dropName: string;
  offeredFare: number;
  departureTimestamp: number;
  allowSharing: boolean;
  riderName: string;
  riderPhone: string;
  riderEmail: string;
  otp: string;
}): Promise<void> {
  const formattedBookingDateTime = formatTripTime(params.departureTimestamp);

  const message = [
    '🚕 *New Ride Request (Open for Driver Bids)!*',
    '',
    `🗓 *Booking Date & Time:* ${formattedBookingDateTime}`,
    `🚗 *Vehicle:* ${params.vehicleLabel}`,
    `📍 *Pickup:* ${params.pickupName}`,
    `🎯 *Drop:* ${params.dropName}`,
    `💰 *Rider Expected Price:* ${APP_CONFIG.currencySymbol}${params.offeredFare}`,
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

async function notifyDriversNewRide(selectedVehicleType: VehicleTypeId): Promise<void> {
  try {
    const res = await fetch('/api/notify-drivers', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({vehicleType: selectedVehicleType}),
    });
    if (!res.ok) {
      console.warn('Driver FCM alert failed:', await res.text());
    }
  } catch (err) {
    console.error('Failed to send driver FCM alert:', err);
  }
}

interface DriverLocationCardProps {
  kind: 'pickup' | 'drop';
  locationText: string;
  copyKey: string;
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
}

const DriverLocationCard: React.FC<DriverLocationCardProps> = ({
  kind,
  locationText,
  copyKey,
  copiedKey,
  onCopy,
}) => {
  const isPickup = kind === 'pickup';
  const isCopied = copiedKey === copyKey;
  const mapsUrl = getGoogleMapsSearchUrl(locationText);

  return (
    <div
      className={`rounded-xl border p-3.5 transition ${
        isPickup
          ? 'border-emerald-400/30 bg-emerald-500/[0.06]'
          : 'border-rose-400/30 bg-rose-500/[0.06]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-xs font-extrabold uppercase tracking-wider ${
            isPickup ? 'text-emerald-300' : 'text-rose-300'
          }`}
        >
          {isPickup ? 'Pickup:' : 'Drop:'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onCopy(copyKey, locationText)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-black/60 px-2.5 py-1 text-xs font-semibold text-zinc-100 transition hover:border-sky-400/50 hover:text-sky-200"
            title={`Copy ${isPickup ? 'Pickup' : 'Drop'} text`}
          >
            {isCopied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-sky-300" />
                <span>Copy</span>
              </>
            )}
          </button>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-200 transition hover:border-sky-300 hover:bg-sky-500/25"
            title={`Open ${isPickup ? 'Pickup' : 'Drop'} in Google Maps`}
          >
            <span>Maps</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      <a
        href={mapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1.5 block text-base font-extrabold leading-snug text-white underline-offset-4 hover:text-sky-200 hover:underline sm:text-lg"
      >
        {locationText}
      </a>
    </div>
  );
};

export const CabBookingModule: React.FC<CabBookingModuleProps> = ({user}) => {
  const isCaptainRole = user.role === 'captain';
  const [moduleTab, setModuleTab] = useState<'book' | 'coriders'>('book');

  const availableVehicles = useMemo(
    () => VEHICLE_TYPES.filter((v) => v.id !== ('erickshaw' as string)),
    []
  );

  const scheduleBounds = useMemo(() => getScheduleBounds(), []);

  const [rides, setRides] = useState<RideRequest[]>([]);
  const [captainProfile, setCaptainProfile] = useState<CaptainRtdbRecord | null>(null);

  const [pickupText, setPickupText] = useState<string>('');
  const [dropText, setDropText] = useState<string>('');
  const [riderPriceText, setRiderPriceText] = useState<string>('');
  const [vehicleType, setVehicleType] = useState<VehicleTypeId>(
    availableVehicles[0]?.id || 'car'
  );
  const [departureInput, setDepartureInput] = useState<string>(
    () => getScheduleBounds().minInput
  );
  const [allowSharing, setAllowSharing] = useState<boolean>(true);
  const [bookingBusy, setBookingBusy] = useState(false);

  const [pendingLockConfirm, setPendingLockConfirm] = useState<{
    ride: RideRequest;
    bid: RideBid;
  } | null>(null);
  const [lockingBid, setLockingBid] = useState(false);

  const [bidFareByRide, setBidFareByRide] = useState<Record<string, string>>({});
  const [bidEtaByRide, setBidEtaByRide] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrImageError, setQrImageError] = useState(false);

  const [otpInput, setOtpInput] = useState('');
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

  useEffect(() => {
    if (!navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        latestCoordsRef.current = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
      },
      () => {},
      {enableHighAccuracy: true, maximumAge: 2000, timeout: 6000}
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  useEffect(() => {
    setQrImageError(false);
  }, [captainProfile?.pendingCommission, user.uid]);

  const handleCopyLocation = async (key: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } else {
      setErrorMessage('Could not copy location text.');
    }
  };

  const rideRequestsOnly = useMemo(
    () =>
      rides.filter(
        (r) =>
          Boolean(r) &&
          typeof r === 'object' &&
          'pickupName' in r &&
          'dropName' in r
      ),
    [rides]
  );

  const captainVehicleType: VehicleTypeId = useMemo(
    () => captainProfile?.vehicleType || user.vehicleType || 'auto',
    [captainProfile?.vehicleType, user.vehicleType]
  );

  const selectedVehicleConfig = useMemo(
    () => availableVehicles.find((v) => v.id === vehicleType) || availableVehicles[0],
    [availableVehicles, vehicleType]
  );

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
      .filter((b) => Boolean(b) && typeof b === 'object' && b.status === 'pending')
      .sort((a, b) => a.offeredFare - b.offeredFare || a.createdAt - b.createdAt);
  }, [activeRiderRide]);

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

  const ensureCaptainRecord = async (): Promise<CaptainRtdbRecord> => {
    if (captainProfile) return captainProfile;
    const fresh: CaptainRtdbRecord = {
      captainId: user.uid,
      name: user.name,
      phone: user.phone,
      email: user.email,
      vehicleType: user.vehicleType || 'auto',
      vehicleNumber: user.vehicleNumber || 'UP-32-XX-0001',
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

  const handleRequestVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCaptainRole) return;
    setErrorMessage(null);
    setActionMessage(null);

    const cleanPickup = pickupText.trim();
    const cleanDrop = dropText.trim();
    const parsedPrice = Math.round(Number(riderPriceText));

    if (!cleanPickup || !cleanDrop) {
      setErrorMessage('Please enter both Pickup and Drop locations.');
      return;
    }

    if (cleanPickup.toLowerCase() === cleanDrop.toLowerCase()) {
      setErrorMessage('Pickup and drop locations must be different.');
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice < 10) {
      setErrorMessage('Please enter your expected price (minimum ₹10).');
      return;
    }

    const bounds = getScheduleBounds();
    const departureTimestamp = new Date(departureInput).getTime();
    if (Number.isNaN(departureTimestamp)) {
      setErrorMessage('Please select a valid booking date and time.');
      return;
    }
    if (departureTimestamp < bounds.minMs) {
      setErrorMessage('Advance booking starts from tomorrow (at least 1 day ahead).');
      return;
    }
    if (departureTimestamp > bounds.maxMs) {
      setErrorMessage('Bookings can be scheduled up to 1 month in advance.');
      return;
    }

    setBookingBusy(true);
    try {
      const now = Date.now();
      const otp = generateFourDigitOtp();
      const baseCoords = latestCoordsRef.current || APP_CONFIG.defaultMapCenter;

      const payload: Omit<RideRequest, 'id'> = {
        riderId: user.uid,
        riderName: user.name,
        riderEmail: user.email,
        riderPhone: user.phone,
        pickupId: 'manual_input',
        pickupName: cleanPickup,
        pickupZone: 'Manual',
        pickupCoords: baseCoords,
        dropId: 'manual_input',
        dropName: cleanDrop,
        dropZone: 'Manual',
        dropCoords: baseCoords,
        vehicleType,
        distanceKm: 0,
        fare: 0,
        offeredFare: parsedPrice,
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
        pickupName: cleanPickup,
        dropName: cleanDrop,
        offeredFare: parsedPrice,
        departureTimestamp,
        allowSharing,
        riderName: user.name,
        riderPhone: user.phone,
        riderEmail: user.email,
        otp,
      });
      void notifyDriversNewRide(vehicleType);

      setPickupText('');
      setDropText('');
      setRiderPriceText('');
      setActionMessage(
        `Ride request sent with ${APP_CONFIG.currencySymbol}${parsedPrice} expected price. Waiting for driver bids · OTP: ${otp}`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not send ride request.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelRide = async (rideId: string) => {
    setPendingLockConfirm(null);
    await patchNode(`${RTDB_PATHS.rides}/${rideId}`, {status: 'cancelled'});
    setActionMessage('Ride request cancelled.');
  };

  const handleSubmitDriverBid = async (ride: RideRequest) => {
    setErrorMessage(null);
    setActionMessage(null);

    const rawBid = bidFareByRide[ride.id] ?? '';
    if (!rawBid.trim()) {
      setErrorMessage('Please enter your bid price before sending.');
      return;
    }

    const bidAmount = Math.round(Number(rawBid));
    if (!Number.isFinite(bidAmount) || bidAmount < 10) {
      setErrorMessage('Please enter a valid bid price (minimum ₹10).');
      return;
    }

    const rawEta = bidEtaByRide[ride.id];
    const parsedEta = rawEta ? Math.max(1, Math.round(Number(rawEta))) : 5;

    setCaptainBusy(true);
    try {
      const cap = await ensureCaptainRecord();
      const activeVehicle = cap.vehicleType || captainVehicleType;
      if (ride.vehicleType !== activeVehicle) {
        setErrorMessage(
          `This ride request is for ${String(ride.vehicleType || '').toUpperCase()}.`
        );
        return;
      }
      if (!cap.canAcceptRides || cap.pendingCommission > 0) {
        setErrorMessage(
          `10% commission (${APP_CONFIG.currencySymbol}${cap.pendingCommission}) is due. Admin approval is required before bidding.`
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
      setBidFareByRide((prev) => ({...prev, [ride.id]: ''}));
      setActionMessage(
        `Bid of ${APP_CONFIG.currencySymbol}${bidAmount} sent to rider. Waiting for rider to accept.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to submit bid.');
    } finally {
      setCaptainBusy(false);
    }
  };

  const handlePromptLockBid = (ride: RideRequest, bid: RideBid) => {
    setErrorMessage(null);
    setPendingLockConfirm({ride, bid});
  };

  const handleConfirmLockBid = async () => {
    if (!pendingLockConfirm || lockingBid) return;
    const {ride, bid} = pendingLockConfirm;
    setErrorMessage(null);
    setActionMessage(null);
    setLockingBid(true);
    try {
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
        offeredFare: bid.offeredFare,
        captainId: bid.captainId,
        captainName: bid.captainName,
        captainPhone: bid.captainPhone,
        captainVehicleNumber: bid.captainVehicleNumber,
        bids: updatedBids,
      });

      await patchNode(getCaptainPath(bid.captainId), {
        currentRideId: ride.id,
        lastUpdated: Date.now(),
      });

      setPendingLockConfirm(null);
      setActionMessage(
        `Ride locked with ${bid.captainName} at ${APP_CONFIG.currencySymbol}${bid.offeredFare} · OTP: ${ride.otp}`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to lock bid.');
    } finally {
      setLockingBid(false);
    }
  };

  const handleRiderDeclineBid = async (ride: RideRequest, bid: RideBid) => {
    try {
      if (pendingLockConfirm?.bid.captainId === bid.captainId) {
        setPendingLockConfirm(null);
      }
      await patchNode(`${RTDB_PATHS.rides}/${ride.id}/bids/${bid.captainId}`, {
        status: 'declined',
        updatedAt: Date.now(),
      });
      setActionMessage(`Declined bid from ${bid.captainName}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to decline bid.');
    }
  };

  const handleVerifyOtpAndStart = async (ride: RideRequest) => {
    setErrorMessage(null);
    if (otpInput.trim() !== ride.otp) {
      setErrorMessage('Invalid 4-digit OTP. Ask the rider for the OTP shown on their screen.');
      return;
    }

    setCaptainBusy(true);
    try {
      await patchNode(`${RTDB_PATHS.rides}/${ride.id}`, {
        status: 'ongoing',
        startedAt: Date.now(),
      });
      setOtpInput('');
      setActionMessage('OTP verified. Trip started.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to start trip.');
    } finally {
      setCaptainBusy(false);
    }
  };

  const handleCompleteRide = async (ride: RideRequest) => {
    setErrorMessage(null);
    setCaptainBusy(true);
    try {
      const commission = Math.round(ride.fare * 0.1);

      await patchNode(`${RTDB_PATHS.rides}/${ride.id}`, {
        status: 'completed',
        completedAt: Date.now(),
        commissionAmount: commission,
      });

      await transactNode<CaptainRtdbRecord>(getCaptainPath(user.uid), (current) => {
        const base: CaptainRtdbRecord = current || {
          captainId: user.uid,
          name: user.name,
          phone: user.phone,
          email: user.email,
          vehicleType: user.vehicleType || 'auto',
          vehicleNumber: user.vehicleNumber || 'UP-32-XX-0001',
          pendingCommission: 0,
          canAcceptRides: true,
          commissionStatus: 'clear',
          totalCompletedRides: 0,
          totalEarnings: 0,
          currentRideId: null,
          location: latestCoordsRef.current || APP_CONFIG.defaultMapCenter,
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
          lastUpdated: Date.now(),
        };
      });

      await patchNode(`${RTDB_PATHS.users}/${user.uid}`, {
        pendingCommission: (captainProfile?.pendingCommission || 0) + commission,
        canAcceptRides: false,
        commissionStatus: 'locked_unpaid',
      });

      setActionMessage(
        `Ride completed. 10% commission (${APP_CONFIG.currencySymbol}${commission}) is due—scan QR code and submit for Admin approval.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to complete ride.');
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
      const refId = `QR_PAID_${Date.now()}`;
      await patchNode(getCaptainPath(user.uid), {
        commissionStatus: 'pending_admin_approval',
        commissionPaymentRef: refId,
        lastUpdated: Date.now(),
      });
      await patchNode(`${RTDB_PATHS.users}/${user.uid}`, {
        commissionStatus: 'pending_admin_approval',
        commissionPaymentRef: refId,
      });
      setActionMessage('Payment marked done via QR. Waiting for Admin CRM approval.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to submit payment status.');
    } finally {
      setCaptainBusy(false);
    }
  };

  const isCaptainLocked = Boolean(
    captainProfile &&
      (!captainProfile.canAcceptRides || (captainProfile.pendingCommission || 0) > 0)
  );

  const pendingAmount = captainProfile?.pendingCommission || 0;
  const qrSrc = useMemo(
    () => getCommissionQrSrc(pendingAmount, user.uid),
    [pendingAmount, user.uid]
  );

  return (
    <div className="space-y-4 [color-scheme:dark]">
      <style>{RGB_FLASH_STYLES}</style>

      {!isCaptainRole && (
        <RgbPanel surfaceClassName="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
            <span className="text-xs font-semibold text-zinc-200">
              {activeRiderRide ? 'Driver Bids & Trip' : 'Ride Bidding'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/50 p-1">
            <button
              type="button"
              onClick={() => setModuleTab('book')}
              className={segCls(moduleTab === 'book')}
            >
              <Car className="h-3.5 w-3.5 text-sky-300" />
              <span>Ride</span>
            </button>
            <button
              type="button"
              onClick={() => setModuleTab('coriders')}
              className={segCls(moduleTab === 'coriders')}
            >
              <Users className="h-3.5 w-3.5 text-fuchsia-300" />
              <span>Co-Riders</span>
            </button>
          </div>
        </RgbPanel>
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
        <RgbPanel
          surfaceClassName="p-3 sm:p-4 [&_.bg-white]:bg-zinc-950/80 [&_.bg-slate-50]:bg-white/[0.03] [&_.bg-slate-100]:bg-white/[0.06] [&_.border-slate-200]:border-white/10 [&_.border-slate-100]:border-white/10 [&_.text-slate-900]:text-zinc-100 [&_.text-slate-700]:text-zinc-300 [&_.text-slate-600]:text-zinc-400 [&_.text-slate-500]:text-zinc-500 [&_input]:border-white/10 [&_input]:bg-black/60 [&_input]:text-zinc-100 [&_select]:border-white/10 [&_select]:bg-black/60 [&_select]:text-zinc-100"
        >
          <CoRidersTab
            user={user}
            rides={rideRequestsOnly}
            defaultTimeMs={new Date(departureInput).getTime() || scheduleBounds.minMs}
          />
        </RgbPanel>
      ) : !isCaptainRole ? (
        activeRiderRide ? (
          <RgbPanel className="mx-auto max-w-xl" surfaceClassName="space-y-4 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <span className="inline-block rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                  {activeRiderRide.status === 'searching'
                    ? 'Lowest Bids First · You Lock the Ride'
                    : activeRiderRide.status === 'accepted'
                    ? 'Ride Locked · Driver Assigned'
                    : 'Trip Ongoing'}
                </span>
                <h2 className="mt-2 font-display text-lg font-bold text-white">
                  {activeRiderRide.pickupName} → {activeRiderRide.dropName}
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Vehicle:{' '}
                  <strong className="text-zinc-200">
                    {String(activeRiderRide.vehicleType || 'auto').toUpperCase()}
                  </strong>{' '}
                  · {formatTripTime(activeRiderRide.departureTimestamp)}
                </p>
                {(activeRiderRide.offeredFare || 0) > 0 && (
                  <p className="mt-1.5 text-xs text-zinc-300">
                    Your Expected Price:{' '}
                    <strong className={`font-mono text-sm ${ACCENT_GRADIENT_TEXT}`}>
                      {APP_CONFIG.currencySymbol}
                      {(activeRiderRide.offeredFare || 0).toLocaleString('en-IN')}
                    </strong>
                  </p>
                )}
              </div>
              <div className={`px-3 py-1.5 text-right ${insetCard} border-sky-400/30`}>
                <span
                  className={`block text-[10px] font-bold uppercase tracking-wider ${ACCENT_GRADIENT_TEXT}`}
                >
                  OTP
                </span>
                <span className="font-mono text-base font-bold tracking-widest text-white">
                  {activeRiderRide.otp}
                </span>
              </div>
            </div>

            {activeRiderRide.status === 'searching' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className={eyebrow}>Driver Bids ({activeRiderBids.length})</h3>
                  <span className="text-[11px] text-zinc-400">
                    Sorted: Lowest bid first
                  </span>
                </div>

                {activeRiderBids.length === 0 ? (
                  <div className={`p-6 text-center ${insetCard}`}>
                    <p className="text-sm font-semibold text-white">
                      Searching drivers...
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      Drivers have seen your {APP_CONFIG.currencySymbol}
                      {activeRiderRide.offeredFare || 0} expected price—bids will appear here sorted lowest first.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeRiderBids.map((bid, idx) => {
                      const captainDisplayName = bid.captainName || 'Driver';
                      return (
                        <div
                          key={bid.captainId || idx}
                          className={`space-y-3 p-4 ${insetCard} ${
                            idx === 0 ? 'border-sky-400/40' : 'border-white/15'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-zinc-400">Driver Bid Price</span>
                                {idx === 0 && (
                                  <span className="rounded-full border border-sky-400/35 bg-sky-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                                    Lowest Bid
                                  </span>
                                )}
                              </div>
                              <p
                                className={`mt-0.5 font-mono text-2xl font-bold tabular-nums ${ACCENT_GRADIENT_TEXT}`}
                              >
                                {APP_CONFIG.currencySymbol}
                                {(bid.offeredFare || 0).toLocaleString('en-IN')}
                              </p>
                            </div>
                            {bid.etaMinutes && (
                              <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-semibold text-zinc-200">
                                ~{bid.etaMinutes} min
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-sky-400/30 bg-sky-400/10 text-sm font-bold text-white">
                              {captainDisplayName.slice(0, 1).toUpperCase()}
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-bold text-white">
                                  {captainDisplayName}
                                </span>
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                <span className="text-xs text-zinc-300">5.0</span>
                              </div>
                              <p className="text-xs text-zinc-400">
                                {String(bid.vehicleType || 'auto').toUpperCase()} ·{' '}
                                {bid.captainVehicleNumber || '—'} ·{' '}
                                {formatRelativeBidTime(bid.updatedAt || bid.createdAt)}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={() => handleRiderDeclineBid(activeRiderRide, bid)}
                              className={`${ghostBtn} h-11 text-sm text-rose-300 hover:border-rose-400/40`}
                            >
                              <XCircle className="h-4 w-4 text-rose-400" />
                              <span>Decline</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePromptLockBid(activeRiderRide, bid)}
                              className="rgb-flash-btn h-11 cursor-pointer rounded-xl text-sm font-bold transition"
                            >
                              Accept
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleCancelRide(activeRiderRide.id)}
                  className="h-11 w-full cursor-pointer rounded-xl border border-red-400/25 bg-red-500/10 text-sm font-semibold text-red-200 transition hover:border-red-400/45 hover:bg-red-500/15"
                >
                  Cancel Request
                </button>
              </div>
            ) : (
              <div className={`space-y-3 p-4 ${insetCard} border-white/15`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-zinc-400">Locked Fare</p>
                    <p className={`font-mono text-2xl font-bold ${ACCENT_GRADIENT_TEXT}`}>
                      {APP_CONFIG.currencySymbol}
                      {activeRiderRide.fare}
                    </p>
                  </div>
                  {activeRiderRide.captainPhone && (
                    <a
                      href={`tel:${activeRiderRide.captainPhone}`}
                      className="rgb-flash-btn inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold transition"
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
                  <p className="mt-1 text-xs text-zinc-400">
                    Share OTP{' '}
                    <strong className="text-sky-300">{activeRiderRide.otp}</strong> with your driver
                    to start the trip.
                  </p>
                </div>
              </div>
            )}
          </RgbPanel>
        ) : (
          <RgbPanel
            tag="form"
            onSubmit={handleRequestVehicle}
            className="mx-auto max-w-xl"
            surfaceClassName="space-y-4 p-5 sm:p-6"
          >
            <div>
              <p className={`${eyebrow} ${ACCENT_GRADIENT_TEXT}`}>Ride Request</p>
              <h2 className="mt-1 font-display text-xl font-bold text-white">
                Pickup, Drop, Expected Price &amp; Vehicle
              </h2>
            </div>

            <div>
              <label className={labelCls}>Pickup Location</label>
              <input
                type="text"
                required
                value={pickupText}
                onChange={(e) => setPickupText(e.target.value)}
                placeholder="Hostel Name, IIT Ropar format"
                className={`mt-1.5 ${fieldCls}`}
              />
            </div>

            <div>
              <label className={labelCls}>Drop Location</label>
              <input
                type="text"
                required
                value={dropText}
                onChange={(e) => setDropText(e.target.value)}
                placeholder="Type your drop location"
                className={`mt-1.5 ${fieldCls}`}
              />
            </div>

            <div>
              <label className={labelCls}>
                Your Expected Price ({APP_CONFIG.currencySymbol})
              </label>
              <input
                type="number"
                min={10}
                required
                value={riderPriceText}
                onChange={(e) => setRiderPriceText(e.target.value)}
                placeholder="Enter your expected price (e.g., 120)"
                className={`mt-1.5 font-mono text-sm font-bold ${fieldCls}`}
              />
              <p className="mt-1 text-[11px] text-zinc-400">
                Gives drivers an idea of your budget so they can place their bid accordingly.
              </p>
            </div>

            <div>
              <label className={labelCls}>Vehicle Type</label>
              <div className="mt-1.5 grid grid-cols-3 gap-2.5">
                {availableVehicles.map((v) => {
                  const active = vehicleType === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVehicleType(v.id)}
                      className={`flex cursor-pointer flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? 'rgb-flash-btn text-white'
                          : 'border-white/10 bg-black/40 text-zinc-300 hover:border-white/20 hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="text-xs font-bold text-white">{v.label}</span>
                      <span className="mt-0.5 text-[11px] text-zinc-400">
                        {v.capacity} seats
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className={labelCls}>Booking Date &amp; Time</label>
              <input
                type="datetime-local"
                min={scheduleBounds.minInput}
                max={scheduleBounds.maxInput}
                value={departureInput}
                onChange={(e) => setDepartureInput(e.target.value)}
                className={`mt-1.5 ${fieldCls}`}
              />
            </div>

            <label
              className={`flex cursor-pointer items-center justify-between px-4 py-3 text-xs font-medium text-zinc-300 transition hover:border-white/20 ${insetCard}`}
            >
              <span>Allow friends to contact me for same ride to split fares</span>
              <input
                type="checkbox"
                checked={allowSharing}
                onChange={(e) => setAllowSharing(e.target.checked)}
                className="h-4 w-4 rounded accent-sky-400"
              />
            </label>

            <button type="submit" disabled={bookingBusy} className={PRIMARY_BTN_CLS}>
              <Navigation className="h-4 w-4" />
              <span>{bookingBusy ? 'Sending Request...' : 'Request Vehicle'}</span>
            </button>
          </RgbPanel>
        )
      ) : (
        <div className="mx-auto max-w-2xl space-y-4">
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
                    10% Commission Due · Scan QR to Pay
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Scan the QR code below to pay your pending commission and click confirm for Admin approval.
                  </p>
                </div>
              </div>

              <div
                className={`flex items-center justify-between px-4 py-3 ${insetCard} border-amber-400/25`}
              >
                <span className="text-xs font-semibold text-zinc-400">Pending Commission</span>
                <span className="font-mono text-xl font-bold text-amber-300 tabular-nums">
                  {APP_CONFIG.currencySymbol}
                  {pendingAmount}
                </span>
              </div>

              <div className={`flex flex-col items-center justify-center p-5 ${insetCard} border-white/15`}>
                <span className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                  <QrCode className="h-4 w-4" />
                  <span>Commission Payment QR Code</span>
                </span>

                {!qrImageError ? (
                  <div className="rounded-2xl bg-white p-3 shadow-lg">
                    <img
                      src={qrSrc}
                      alt="Commission Payment QR Code"
                      onError={() => setQrImageError(true)}
                      className="h-48 w-48 object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-48 w-48 flex-col items-center justify-center rounded-2xl border border-dashed border-white/25 bg-black/60 p-4 text-center">
                    <QrCode className="h-12 w-12 text-sky-300" />
                    <p className="mt-2 text-xs font-semibold text-white">
                      {APP_CONFIG.currencySymbol}
                      {pendingAmount}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-400">
                      Set QR URL in appConfig if needed
                    </p>
                  </div>
                )}
              </div>

              <button type="submit" disabled={captainBusy} className={PRIMARY_BTN_CLS}>
                <CreditCard className="h-4 w-4" />
                <span>
                  {captainBusy
                    ? 'Submitting...'
                    : `I Have Paid via QR (${APP_CONFIG.currencySymbol}${pendingAmount})`}
                </span>
              </button>
            </RgbPanel>
          ) : activeCaptainRide ? (
            <RgbPanel surfaceClassName="space-y-4 p-6">
              <div>
                <p className={`text-xs font-bold ${ACCENT_GRADIENT_TEXT}`}>
                  {activeCaptainRide.status === 'accepted'
                    ? 'Bid Accepted by Rider · Ride Locked'
                    : 'Trip Ongoing'}
                </p>
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Scheduled: {formatTripTime(activeCaptainRide.departureTimestamp)}</span>
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Rider: {activeCaptainRide.riderName} · {activeCaptainRide.riderPhone} · Accepted
                  Fare{' '}
                  <strong className="text-white">
                    {APP_CONFIG.currencySymbol}
                    {activeCaptainRide.fare}
                  </strong>
                </p>
              </div>

              <div className="space-y-2.5">
                <DriverLocationCard
                  kind="pickup"
                  locationText={activeCaptainRide.pickupName}
                  copyKey={`active-pickup-${activeCaptainRide.id}`}
                  copiedKey={copiedKey}
                  onCopy={handleCopyLocation}
                />
                <DriverLocationCard
                  kind="drop"
                  locationText={activeCaptainRide.dropName}
                  copyKey={`active-drop-${activeCaptainRide.id}`}
                  copiedKey={copiedKey}
                  onCopy={handleCopyLocation}
                />
              </div>

              {activeCaptainRide.status === 'accepted' ? (
                <div className="space-y-3 border-t border-white/10 pt-4">
                  <label className={labelCls}>Enter 4-Digit Rider OTP to Start Trip</label>
                  <input
                    type="text"
                    maxLength={4}
                    inputMode="numeric"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="4-digit OTP"
                    className={`${fieldCls} h-12 text-center font-mono text-lg font-bold tracking-widest`}
                  />
                  <button
                    type="button"
                    disabled={captainBusy || otpInput.length !== 4}
                    onClick={() => handleVerifyOtpAndStart(activeCaptainRide)}
                    className={PRIMARY_BTN_CLS}
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>Verify OTP &amp; Start Ride</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3 border-t border-white/10 pt-4">
                  <p className="text-xs text-zinc-400">
                    Completing calculates a 10% commission (
                    <strong className="text-white">
                      {APP_CONFIG.currencySymbol}
                      {Math.round(activeCaptainRide.fare * 0.1)}
                    </strong>
                    ).
                  </p>
                  <button
                    type="button"
                    disabled={captainBusy}
                    onClick={() => handleCompleteRide(activeCaptainRide)}
                    className={PRIMARY_BTN_CLS}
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
                <div>
                  <p className={`${eyebrow} ${ACCENT_GRADIENT_TEXT}`}>
                    Driver Bid Board ({String(captainVehicleType || 'auto').toUpperCase()})
                  </p>
                  <h2 className="mt-0.5 font-display text-lg font-bold text-white">
                    Open Ride Requests ({searchingRides.length})
                  </h2>
                </div>
                <span className="text-xs text-zinc-400">
                  Tap location for Maps or Copy · Enter bid
                </span>
              </div>

              {searchingRides.length === 0 ? (
                <p className={`p-5 text-center text-xs text-zinc-500 ${insetCard}`}>
                  No open {String(captainVehicleType || 'auto').toUpperCase()} ride requests right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {searchingRides.map((ride) => {
                    const myExistingBid = ride.bids?.[user.uid];
                    const currentBidVal = bidFareByRide[ride.id] ?? '';
                    const currentEtaVal =
                      bidEtaByRide[ride.id] ??
                      (myExistingBid?.etaMinutes ? String(myExistingBid.etaMinutes) : '5');

                    return (
                      <div
                        key={ride.id}
                        className={`space-y-3 p-4 ${insetCard} border-white/15`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="inline-flex items-center gap-1.5 rounded-md border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                              <Calendar className="h-3 w-3" />
                              <span>Time: {formatTripTime(ride.departureTimestamp)}</span>
                            </p>
                            <p className="text-xs text-zinc-400">
                              Rider: {ride.riderName} ·{' '}
                              {String(ride.vehicleType || 'auto').toUpperCase()}
                            </p>
                          </div>
                          {(ride.offeredFare || 0) > 0 && (
                            <div className="rounded-lg border border-sky-400/30 bg-sky-400/10 px-2.5 py-1 text-right shrink-0">
                              <span className="block text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                                Rider Expected
                              </span>
                              <span className="font-mono text-sm font-bold text-white tabular-nums">
                                {APP_CONFIG.currencySymbol}
                                {(ride.offeredFare || 0).toLocaleString('en-IN')}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="space-y-2.5">
                          <DriverLocationCard
                            kind="pickup"
                            locationText={ride.pickupName}
                            copyKey={`search-pickup-${ride.id}`}
                            copiedKey={copiedKey}
                            onCopy={handleCopyLocation}
                          />
                          <DriverLocationCard
                            kind="drop"
                            locationText={ride.dropName}
                            copyKey={`search-drop-${ride.id}`}
                            copiedKey={copiedKey}
                            onCopy={handleCopyLocation}
                          />
                        </div>

                        {myExistingBid && (
                          <p className="text-xs font-semibold text-sky-300">
                            Your current bid: {APP_CONFIG.currencySymbol}
                            {myExistingBid.offeredFare} (Waiting for rider to accept)
                          </p>
                        )}

                        <div className="grid grid-cols-12 gap-2">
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
                            placeholder="Your offer price"
                            className={`col-span-6 font-mono text-sm font-bold ${fieldCls}`}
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
                            className={`col-span-2 px-2 font-mono text-xs font-semibold ${fieldCls}`}
                          />
                          <button
                            type="button"
                            disabled={captainBusy}
                            onClick={() => handleSubmitDriverBid(ride)}
                            className="rgb-flash-btn col-span-4 inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Gavel className="h-3.5 w-3.5" />
                            <span>{myExistingBid ? 'Update' : 'Send'}</span>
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
      )}

      {pendingLockConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <RgbPanel className="w-full max-w-md" surfaceClassName="space-y-5 p-6">
            <div>
              <p className={`${eyebrow} ${ACCENT_GRADIENT_TEXT}`}>Confirm Ride Lock</p>
              <h3 className="mt-1.5 font-display text-lg font-bold text-white">
                Do you want to lock ride at this bid &ldquo;{APP_CONFIG.currencySymbol}
                {(pendingLockConfirm.bid.offeredFare || 0).toLocaleString('en-IN')}&rdquo; price?
              </h3>
              <p className="mt-2 text-xs text-zinc-400">
                Driver:{' '}
                <strong className="text-zinc-200">{pendingLockConfirm.bid.captainName}</strong>{' '}
                ({pendingLockConfirm.bid.captainVehicleNumber}) ·{' '}
                {pendingLockConfirm.ride.pickupName} → {pendingLockConfirm.ride.dropName}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={lockingBid}
                onClick={() => setPendingLockConfirm(null)}
                className={`${ghostBtn} h-11 text-sm text-zinc-200`}
              >
                No
              </button>
              <button
                type="button"
                disabled={lockingBid}
                onClick={handleConfirmLockBid}
                className="rgb-flash-btn h-11 cursor-pointer rounded-xl text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50"
              >
                {lockingBid ? 'Locking...' : 'Yes'}
              </button>
            </div>
          </RgbPanel>
        </div>
      )}
    </div>
  );
};
