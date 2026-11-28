import {APP_CONFIG, VEHICLE_TYPES} from '../config/appConfig';
import type {Coordinates, VehicleTypeId} from '../types';

export function calculateHaversineKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const distance = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  // Apply realistic campus/road detour multiplier (1.25x) with 0.5 km minimum
  return Math.max(0.5, Number((distance * 1.25).toFixed(1)));
}

export function estimateFare(distanceKm: number, vehicleType: VehicleTypeId): number {
  const config =
    VEHICLE_TYPES.find((v) => v.id === vehicleType) || VEHICLE_TYPES[0];
  return Math.round(config.baseFare + distanceKm * config.perKmRate);
}

export function calculateCommission(fare: number): number {
  return Math.round(fare * APP_CONFIG.commissionRate);
}

export function generateFourDigitOtp(): string {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return String(1000 + (array[0] % 9000));
}

export function formatTimeDifference(diffMs: number): string {
  const absMins = Math.round(Math.abs(diffMs) / 60000);
  if (absMins < 3) return 'Same time';
  const sign = diffMs >= 0 ? '+' : '-';
  const hrs = Math.floor(absMins / 60);
  const mins = absMins % 60;
  if (hrs === 0) return `${sign}${mins} min`;
  if (mins === 0) return `${sign}${hrs} hr`;
  return `${sign}${hrs}h ${mins}m`;
}

export function isSameCalendarDay(tsA: number, tsB: number): boolean {
  const a = new Date(tsA);
  const b = new Date(tsB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
