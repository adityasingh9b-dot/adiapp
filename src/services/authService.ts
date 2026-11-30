import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {APP_CONFIG, RTDB_PATHS, SESSION_STORAGE_KEYS} from '../config/appConfig';
import type {CaptainProfile, UserProfile, UserRole, VehicleTypeId} from '../types';
import {deleteNode, writeNode} from './rtdbService';
import {registerAndSaveFcmToken} from './fcmService';

const USERS_COLLECTION = 'users';
const ROOT_CAPTAINS_PATH = 'captains';

function getUsersCollection() {
  const db = getFirestore();
  return collection(db, USERS_COLLECTION);
}

function getCaptainRtdbPath(uid: string): string {
  return `${ROOT_CAPTAINS_PATH}/${uid}`;
}

const SEEDED_ADMIN = {
  uid: 'usr_9369250645',
  name: 'Aditya Singh',
  email: '2024mcb1285@iitrpr.ac.in',
  phone: '9369250645',
  password: '#$&!',
  role: 'admin' as UserRole,
};

export function validateCampusEmail(email: string): {valid: boolean; error?: string} {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) {
    return {valid: false, error: 'Enter a valid IIT Ropar email address.'};
  }
  const domain = APP_CONFIG.allowedEmailDomain;
  if (!normalized.endsWith(domain) || normalized.length <= domain.length) {
    return {
      valid: false,
      error: `Registration is restricted strictly to ${domain} email addresses.`,
    };
  }
  const localPart = normalized.slice(0, normalized.length - domain.length);
  if (!/^[a-z0-9._-]+$/i.test(localPart)) {
    return {valid: false, error: 'Email contains unsupported characters.'};
  }
  return {valid: true};
}

export function validateMobileNumber(mobile: string): {valid: boolean; error?: string} {
  const cleaned = mobile.trim();
  if (!APP_CONFIG.mobilePattern.test(cleaned)) {
    return {
      valid: false,
      error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.',
    };
  }
  return {valid: true};
}

function sanitizeKey(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

export async function ensureSeededAdminUser(): Promise<void> {
  const adminRef = doc(getUsersCollection(), SEEDED_ADMIN.uid);
  const snap = await getDoc(adminRef);
  const existing = snap.exists() ? (snap.data() as UserProfile & {password?: string}) : null;

  if (existing?.email === SEEDED_ADMIN.email && existing?.password === SEEDED_ADMIN.password) {
    return;
  }

  const profile: UserProfile & {password: string} = {
    uid: SEEDED_ADMIN.uid,
    name: SEEDED_ADMIN.name,
    email: SEEDED_ADMIN.email,
    phone: SEEDED_ADMIN.phone,
    password: SEEDED_ADMIN.password,
    role: 'admin',
    createdAt: Date.now(),
    pendingCommission: 0,
    canAcceptRides: true,
  };

  await setDoc(adminRef, profile);
}

export interface RegisterInput {
  name: string;
  email: string;
  phone: string;
  password: string;
  role?: UserRole;
  persistLocalSession?: boolean;
}

export async function registerCampusUser(input: RegisterInput): Promise<UserProfile> {
  const trimmedName = input.name.trim();
  if (trimmedName.length < 2) {
    throw new Error('Please enter your full name.');
  }

  const emailCheck = validateCampusEmail(input.email);
  if (!emailCheck.valid) {
    throw new Error(emailCheck.error);
  }

  const phoneCheck = validateMobileNumber(input.phone);
  if (!phoneCheck.valid) {
    throw new Error(phoneCheck.error);
  }

  if (input.password.trim().length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const normalizedPhone = input.phone.trim();
  const uid = `usr_${sanitizeKey(normalizedPhone)}`;
  const usersCol = getUsersCollection();

  const emailSnap = await getDocs(query(usersCol, where('email', '==', normalizedEmail)));
  if (!emailSnap.empty) {
    throw new Error('An account with this email already exists.');
  }

  const phoneSnap = await getDocs(query(usersCol, where('phone', '==', normalizedPhone)));
  if (!phoneSnap.empty) {
    throw new Error('An account with this 10-digit mobile number already exists.');
  }

  const isAdmin =
    normalizedEmail === SEEDED_ADMIN.email || normalizedPhone === SEEDED_ADMIN.phone;

  const profile: UserProfile & {password: string} = {
    uid,
    name: trimmedName,
    email: normalizedEmail,
    phone: normalizedPhone,
    password: input.password,
    role: isAdmin ? 'admin' : input.role || 'rider',
    createdAt: Date.now(),
    pendingCommission: 0,
    canAcceptRides: true,
  };

  await setDoc(doc(usersCol, uid), profile);
  await writeNode(`${RTDB_PATHS.users}/${uid}`, profile).catch(() => {});

  if (input.persistLocalSession !== false) {
    saveLocalUserSession(profile);
  }
  return profile;
}

export interface CreateDriverInput {
  name: string;
  phone: string;
  password: string;
  vehicleType: VehicleTypeId;
  vehicleNumber: string;
  email?: string;
}

export async function createDriverAccount(input: CreateDriverInput): Promise<UserProfile> {
  const trimmedName = input.name.trim();
  const normalizedPhone = input.phone.trim();
  const passkey = input.password.trim();
  const vehicleNumber = input.vehicleNumber.trim().toUpperCase();

  if (trimmedName.length < 2) {
    throw new Error('Enter driver full name.');
  }
  const phoneCheck = validateMobileNumber(normalizedPhone);
  if (!phoneCheck.valid) {
    throw new Error(phoneCheck.error);
  }
  if (passkey.length < 4) {
    throw new Error('Passkey must be at least 4 characters.');
  }
  if (!vehicleNumber) {
    throw new Error('Enter vehicle registration number.');
  }

  const uid = `drv_${sanitizeKey(normalizedPhone)}`;
  const usersCol = getUsersCollection();

  const existingPhone = await getDocs(query(usersCol, where('phone', '==', normalizedPhone)));
  if (!existingPhone.empty) {
    throw new Error('A user or driver with this phone number already exists.');
  }

  const driverEmail =
    input.email?.trim().toLowerCase() || `driver.${normalizedPhone}@iitrpr.ac.in`;
  const now = Date.now();

  const userDoc: UserProfile & {password: string} = {
    uid,
    name: trimmedName,
    email: driverEmail,
    phone: normalizedPhone,
    password: passkey,
    role: 'captain',
    createdAt: now,
    pendingCommission: 0,
    canAcceptRides: true,
    vehicleType: input.vehicleType,
    vehicleNumber,
  };

  const captainDoc: CaptainProfile = {
    captainId: uid,
    name: trimmedName,
    phone: normalizedPhone,
    email: driverEmail,
    vehicleType: input.vehicleType,
    vehicleNumber,
    pendingCommission: 0,
    canAcceptRides: true,
    totalCompletedRides: 0,
    totalEarnings: 0,
    currentRideId: null,
    location: APP_CONFIG.defaultMapCenter,
    lastUpdated: now,
  };

  await setDoc(doc(usersCol, uid), userDoc);
  await writeNode(`${RTDB_PATHS.users}/${uid}`, userDoc);
  await writeNode(getCaptainRtdbPath(uid), captainDoc);

  return userDoc;
}

export async function deleteDriverAccount(driverId: string): Promise<void> {
  if (!driverId) return;
  const db = getFirestore();
  await deleteDoc(doc(db, USERS_COLLECTION, driverId)).catch(() => {});
  await deleteNode(getCaptainRtdbPath(driverId)).catch(() => {});
  await deleteNode(`${RTDB_PATHS.users}/${driverId}`).catch(() => {});
}

export async function loginCampusUser(
  identifier: string,
  password: string
): Promise<UserProfile> {
  const rawId = identifier.trim();
  const cleaned = rawId.toLowerCase();
  if (!cleaned || !password) {
    throw new Error('Enter your mobile number / email and passkey.');
  }

  if (cleaned === SEEDED_ADMIN.email || rawId === SEEDED_ADMIN.phone) {
    await ensureSeededAdminUser();
  }

  const usersCol = getUsersCollection();
  const isPhone = APP_CONFIG.mobilePattern.test(rawId);

  const snap = await getDocs(
    query(usersCol, where(isPhone ? 'phone' : 'email', '==', isPhone ? rawId : cleaned))
  );

  const matched = snap.docs[0]?.data() as (UserProfile & {password?: string}) | undefined;

  if (!matched) {
    throw new Error('Account not found. Please register or contact Admin.');
  }

  if (matched.password !== password) {
    throw new Error('Incorrect passkey / password. Please try again.');
  }

  const finalProfile: UserProfile = {
    ...matched,
    role:
      matched.email?.toLowerCase() === SEEDED_ADMIN.email ||
      matched.phone === SEEDED_ADMIN.phone
        ? 'admin'
        : matched.role || 'rider',
  };

  const fcmToken = await registerAndSaveFcmToken(finalProfile.uid, finalProfile.role);
  const enrichedProfile: UserProfile = fcmToken
    ? {...finalProfile, ...({fcmToken} as Record<string, unknown>)}
    : finalProfile;

  saveLocalUserSession(enrichedProfile);
  return enrichedProfile;
}

export async function restoreSession(): Promise<UserProfile | null> {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEYS.activeUser);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (!parsed?.uid) return null;

    const freshSnap = await getDoc(doc(getUsersCollection(), parsed.uid));
    const profile = freshSnap.exists() ? (freshSnap.data() as UserProfile) : parsed;
    void registerAndSaveFcmToken(profile.uid, profile.role);
    return profile;
  } catch {
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  clearLocalUserSession();
}

function saveLocalUserSession(profile: UserProfile) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SESSION_STORAGE_KEYS.activeUser, JSON.stringify(profile));
}

function clearLocalUserSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSION_STORAGE_KEYS.activeUser);
}

export function stripSensitiveFields(profile: UserProfile): UserProfile {
  return profile;
}
