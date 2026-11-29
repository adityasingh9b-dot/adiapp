import type { VercelRequest, VercelResponse } from '@vercel/node';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getMessaging } from 'firebase-admin/messaging';

function initFirebaseAdmin() {
  if (getApps().length > 0) return;

  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const databaseURL =
    process.env.FIREBASE_DATABASE_URL || process.env.VITE_FIREBASE_DATABASE_URL;

  if (!serviceAccountRaw || !databaseURL) {
    throw new Error('Missing Firebase Admin credentials or databaseURL');
  }

  const serviceAccount = JSON.parse(serviceAccountRaw);
  initializeApp({
    credential: cert(serviceAccount),
    databaseURL,
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { vehicleType } = (req.body || {}) as { vehicleType?: string };

  try {
    initFirebaseAdmin();
    const db = getDatabase();

    const [rideCaptainsSnap, rootCaptainsSnap] = await Promise.all([
      db.ref('rides/captains').get(),
      db.ref('captains').get(),
    ]);

    const tokensSet = new Set<string>();

    const collectTokens = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      Object.values(raw as Record<string, Record<string, unknown>>).forEach((cap) => {
        if (!cap || typeof cap !== 'object') return;
        const token = typeof cap.fcmToken === 'string' ? cap.fcmToken.trim() : '';
        if (!token) return;

        if (
          vehicleType &&
          typeof cap.vehicleType === 'string' &&
          cap.vehicleType &&
          cap.vehicleType !== vehicleType
        ) {
          return;
        }

        if (cap.canAcceptRides === false) return;

        tokensSet.add(token);
      });
    };

    collectTokens(rideCaptainsSnap.val());
    collectTokens(rootCaptainsSnap.val());

    const tokens = Array.from(tokensSet);
    if (tokens.length === 0) {
      return res.status(200).json({ ok: true, sent: 0 });
    }

    const messaging = getMessaging();
    const response = await messaging.sendEachForMulticast({
      tokens,
      notification: {
        title: 'New Ride',
      },
      data: {
        type: 'NEW_RIDE',
      },
      android: {
        priority: 'high',
        notification: {
          title: 'New Ride',
          sound: 'default',
        },
      },
      webpush: {
        notification: {
          title: 'New Ride',
        },
      },
    });

    return res.status(200).json({
      ok: true,
      successCount: response.successCount,
      failureCount: response.failureCount,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to send FCM notification',
    });
  }
}
