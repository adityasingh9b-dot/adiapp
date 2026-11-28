import {
  get,
  onValue,
  push,
  ref,
  remove,
  runTransaction,
  set,
  update,
  type DataSnapshot,
} from 'firebase/database';
import { isFirebaseConfigured, realtimeDb } from './firebaseClient';

export type UnsubscribeFn = () => void;

type ListenerEntry = {
  path: string;
  callback: (data: unknown) => void;
};

export interface RideDriverInfo {
  uid: string;
  name: string;
  phone?: string;
  vehicleNumber?: string;
  vehicleType?: string;
  fcmToken?: string;
}

export interface RideRecord {
  id?: string;
  rideId?: string;
  status: 'pending' | 'accepted' | 'ongoing' | 'completed' | 'cancelled';
  driver?: RideDriverInfo | null;
  cancelledBy?: string[];
  pickup?: string;
  destination?: string;
  fare?: number;
  otp?: string;
  createdAt?: number;
  updatedAt?: number;
  acceptedAt?: number;
  [key: string]: unknown;
}

const previewListeners = new Set<ListenerEntry>();
let eventSource: EventSource | null = null;

function ensurePreviewStream() {
  if (typeof window === 'undefined' || eventSource) return;
  try {
    eventSource = new EventSource('/api/rtdb/stream');
    eventSource.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data) as { path?: string; connected?: boolean };
        if (msg.connected) return;
        const changedPath = msg.path || '';
        for (const entry of previewListeners) {
          if (
            !changedPath ||
            changedPath.startsWith(entry.path) ||
            entry.path.startsWith(changedPath)
          ) {
            const fresh = await readNode(entry.path);
            entry.callback(fresh);
          }
        }
      } catch {
        // Ignore malformed SSE packets
      }
    };
    eventSource.onerror = () => {
      // Browser EventSource handles automatic reconnect
    };
  } catch {
    // Ignore if EventSource is unavailable
  }
}

export async function readNode<T = unknown>(dbPath: string): Promise<T | null> {
  if (isFirebaseConfigured && realtimeDb) {
    const snap = await get(ref(realtimeDb, dbPath));
    return snap.exists() ? (snap.val() as T) : null;
  }

  const res = await fetch(`/api/rtdb?path=${encodeURIComponent(dbPath)}`);
  if (!res.ok) {
    throw new Error(`Failed to read ${dbPath}`);
  }
  const json = (await res.json()) as { data?: T | null };
  return json.data ?? null;
}

export async function writeNode<T = unknown>(dbPath: string, value: T): Promise<void> {
  if (isFirebaseConfigured && realtimeDb) {
    await set(ref(realtimeDb, dbPath), value);
    return;
  }

  const res = await fetch('/api/rtdb', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: dbPath, value }),
  });
  if (!res.ok) {
    throw new Error(`Failed to write ${dbPath}`);
  }
}

export async function pushNode<T extends Record<string, unknown>>(
  dbPath: string,
  value: T
): Promise<string> {
  if (isFirebaseConfigured && realtimeDb) {
    const listRef = ref(realtimeDb, dbPath);
    const newRef = push(listRef);
    const key = newRef.key || `-${Date.now().toString(36)}`;
    const payload = {
      ...value,
      id: value.id || key,
      createdAt: value.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    await set(newRef, payload);
    return key;
  }

  const res = await fetch('/api/rtdb', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: dbPath, value }),
  });
  if (!res.ok) {
    throw new Error(`Failed to push to ${dbPath}`);
  }
  const json = (await res.json()) as { key: string };
  return json.key;
}

export async function patchNode(
  dbPath: string,
  updates: Record<string, unknown>
): Promise<void> {
  const payload = {
    ...updates,
    updatedAt: Date.now(),
  };

  if (isFirebaseConfigured && realtimeDb) {
    await update(ref(realtimeDb, dbPath), payload);
    return;
  }

  const res = await fetch('/api/rtdb', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: dbPath, updates: payload }),
  });
  if (!res.ok) {
    throw new Error(`Failed to update ${dbPath}`);
  }
}

export async function deleteNode(dbPath: string): Promise<void> {
  if (isFirebaseConfigured && realtimeDb) {
    await remove(ref(realtimeDb, dbPath));
    return;
  }

  const res = await fetch(`/api/rtdb?path=${encodeURIComponent(dbPath)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(`Failed to delete ${dbPath}`);
  }
}

export async function transactNode<T = unknown>(
  dbPath: string,
  updater: (current: T | null) => T | undefined
): Promise<{ committed: boolean; value: T | null }> {
  if (isFirebaseConfigured && realtimeDb) {
    const result = await runTransaction(ref(realtimeDb, dbPath), (current) => {
      return updater((current as T | null) ?? null);
    });
    return {
      committed: result.committed,
      value: (result.snapshot.val() as T | null) ?? null,
    };
  }

  const current = await readNode<T>(dbPath);
  const next = updater(current);
  if (next === undefined) {
    return { committed: false, value: current };
  }
  await writeNode(dbPath, next);
  return { committed: true, value: next };
}

export function subscribeNode<T = unknown>(
  dbPath: string,
  callback: (data: T | null) => void,
  onError?: (err: Error) => void
): UnsubscribeFn {
  if (isFirebaseConfigured && realtimeDb) {
    const dbRef = ref(realtimeDb, dbPath);
    const unsubscribe = onValue(
      dbRef,
      (snapshot: DataSnapshot) => {
        callback(snapshot.exists() ? (snapshot.val() as T) : null);
      },
      (error) => {
        if (onError) onError(error);
      }
    );
    return unsubscribe;
  }

  ensurePreviewStream();
  const entry: ListenerEntry = {
    path: dbPath,
    callback: (val) => callback((val as T | null) ?? null),
  };
  previewListeners.add(entry);

  readNode<T>(dbPath)
    .then((initial) => callback(initial))
    .catch((err) => {
      if (onError) onError(err instanceof Error ? err : new Error(String(err)));
    });

  return () => {
    previewListeners.delete(entry);
  };
}

export function recordMapToArray<T extends { id?: string }>(
  map: Record<string, T> | null | undefined
): (T & { id: string })[] {
  if (!map || typeof map !== 'object') return [];
  return Object.entries(map)
    .filter(([, value]) => value && typeof value === 'object')
    .map(([key, value]) => ({
      ...value,
      id: value.id || key,
    }));
}

export async function createRideRequest(
  payload: Omit<RideRecord, 'id' | 'rideId' | 'otp' | 'status' | 'driver'>
): Promise<RideRecord> {
  const otp = String(Math.floor(1000 + Math.random() * 9000));
  const rideId = await pushNode('rides', {
    ...payload,
    otp,
    status: 'pending',
    driver: null,
    cancelledBy: [],
  });

  return {
    ...payload,
    id: rideId,
    rideId,
    otp,
    status: 'pending',
    driver: null,
    cancelledBy: [],
  };
}

export async function acceptRideAtomic(
  rideId: string,
  driver: RideDriverInfo
): Promise<{ accepted: boolean; ride: RideRecord | null }> {
  const result = await transactNode<RideRecord>(`rides/${rideId}`, (current) => {
    if (!current) return undefined;
    if (current.status !== 'pending') return undefined;

    return {
      ...current,
      id: current.id || rideId,
      rideId: current.rideId || rideId,
      status: 'accepted',
      driver,
      acceptedAt: Date.now(),
      updatedAt: Date.now(),
    };
  });

  return {
    accepted: result.committed,
    ride: result.value,
  };
}

export async function cancelRideReopenAtomic(
  rideId: string,
  driverUid: string
): Promise<{ reopened: boolean; ride: RideRecord | null }> {
  const result = await transactNode<RideRecord>(`rides/${rideId}`, (current) => {
    if (!current) return undefined;
    if (current.driver?.uid && current.driver.uid !== driverUid) {
      return undefined;
    }

    const existingCancelled = Array.isArray(current.cancelledBy)
      ? current.cancelledBy
      : [];
    const nextCancelled = existingCancelled.includes(driverUid)
      ? existingCancelled
      : [...existingCancelled, driverUid];

    return {
      ...current,
      id: current.id || rideId,
      rideId: current.rideId || rideId,
      status: 'pending',
      driver: null,
      cancelledBy: nextCancelled,
      updatedAt: Date.now(),
    };
  });

  return {
    reopened: result.committed,
    ride: result.value,
  };
}

export async function saveDriverFcmToken(
  driverUid: string,
  fcmToken: string
): Promise<void> {
  await patchNode(`drivers/${driverUid}`, {
    fcmToken,
    isOnline: true,
    fcmUpdatedAt: Date.now(),
  });
}
