import {getApp} from 'firebase/app';
import {getMessaging, getToken, isSupported, onMessage} from 'firebase/messaging';
import {doc, getFirestore, setDoc} from 'firebase/firestore';
import {patchNode} from './rtdbService';
import {RTDB_PATHS} from '../config/appConfig';

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;

export async function registerAndSaveFcmToken(
  uid: string,
  role?: string
): Promise<string | null> {
  if (typeof window === 'undefined') return null;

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
    const swRegistration =
      'serviceWorker' in navigator
        ? await navigator.serviceWorker.ready.catch(() => undefined)
        : undefined;

    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY || undefined,
      serviceWorkerRegistration: swRegistration,
    });

    if (!token) return null;

    const db = getFirestore();
    await setDoc(
      doc(db, 'users', uid),
      {fcmToken: token, fcmUpdatedAt: Date.now()},
      {merge: true}
    );

    await patchNode(`${RTDB_PATHS.users}/${uid}`, {
      fcmToken: token,
      fcmUpdatedAt: Date.now(),
    }).catch(() => {});

    if (role === 'captain') {
      await patchNode(`${RTDB_PATHS.captains}/${uid}`, {
        fcmToken: token,
        fcmUpdatedAt: Date.now(),
      }).catch(() => {});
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
    const title = payload.notification?.title || 'New Ride Alert';
    const body = payload.notification?.body || 'A rider posted a new ride offer.';
    onNotify(title, body);
  });
}
