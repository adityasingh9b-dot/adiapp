import {getApp} from 'firebase/app';
import {getMessaging, getToken, isSupported, onMessage} from 'firebase/messaging';
import {doc, getFirestore, setDoc} from 'firebase/firestore';
import {patchNode} from './rtdbService';
import {RTDB_PATHS} from '../config/appConfig';

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;

async function getReadyServiceWorkerRegistration(): Promise<
  ServiceWorkerRegistration | undefined
> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return undefined;
  }

  try {
    return await Promise.race<ServiceWorkerRegistration | undefined>([
      navigator.serviceWorker.ready,
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 3000)),
    ]);
  } catch {
    return undefined;
  }
}

export async function registerAndSaveFcmToken(
  uid: string,
  role?: string
): Promise<string | null> {
  if (typeof window === 'undefined' || !uid) return null;

  try {
    const supported = await isSupported();
    if (!supported || typeof Notification === 'undefined') {
      return null;
    }

    const permission =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();

    if (permission !== 'granted') {
      return null;
    }

    const messaging = getMessaging(getApp());
    const swRegistration = await getReadyServiceWorkerRegistration();

    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY || undefined,
      serviceWorkerRegistration: swRegistration,
    });

    if (!token) return null;

    const now = Date.now();
    const tokenPayload = {
      fcmToken: token,
      fcmUpdatedAt: now,
    };

    const db = getFirestore();
    await setDoc(doc(db, 'users', uid), tokenPayload, {merge: true}).catch(
      () => {}
    );

    await patchNode(`${RTDB_PATHS.users}/${uid}`, tokenPayload).catch(() => {});

    if (role === 'captain') {
      await Promise.all([
        patchNode(`${RTDB_PATHS.rides}/captains/${uid}`, tokenPayload).catch(
          () => {}
        ),
        patchNode(`${RTDB_PATHS.captains}/${uid}`, tokenPayload).catch(
          () => {}
        ),
      ]);
    }

    return token;
  } catch {
    return null;
  }
}

export async function listenForegroundFcm(
  onNotify: (title: string, body: string) => void
): Promise<() => void> {
  if (typeof window === 'undefined') return () => {};
  const supported = await isSupported().catch(() => false);
  if (!supported) return () => {};

  const messaging = getMessaging(getApp());
  return onMessage(messaging, (payload) => {
    const title = payload.notification?.title || 'New Ride';
    const body = payload.notification?.body || '';
    onNotify(title, body);
  });
}
