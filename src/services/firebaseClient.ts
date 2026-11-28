import {getApps, initializeApp, type FirebaseApp} from 'firebase/app';
import {getDatabase, type Database} from 'firebase/database';
import {FIREBASE_ENV_CONFIG} from '../config/appConfig';

export const isFirebaseConfigured = Boolean(
  FIREBASE_ENV_CONFIG.apiKey &&
    FIREBASE_ENV_CONFIG.databaseURL &&
    FIREBASE_ENV_CONFIG.projectId
);

let firebaseApp: FirebaseApp | null = null;
let realtimeDb: Database | null = null;

if (isFirebaseConfigured) {
  try {
    firebaseApp =
      getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_ENV_CONFIG);
    realtimeDb = getDatabase(firebaseApp);
  } catch (error) {
    console.error('Firebase Realtime Database initialization failed:', error);
  }
}

export {firebaseApp, realtimeDb};
