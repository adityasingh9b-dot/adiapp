import type {
  CampusLocation,
  EmergencyContact,
  LaundryOrderStatus,
  LaundryServiceItem,
  VehicleConfig,
} from '../types';

const ENV = import.meta.env;

export const APP_CONFIG = {
  appName: ENV.VITE_APP_NAME || 'AdiAPP',
  campusName: ENV.VITE_CAMPUS_NAME || 'IIT Ropar',
  campusSubtitle: 'Rupnagar Campus Community',
  allowedEmailDomain: (ENV.VITE_ALLOWED_EMAIL_DOMAIN || '@iitrpr.ac.in').toLowerCase(),
  mobilePattern: /^[6-9]\d{9}$/,
  storeUrl: ENV.VITE_CAMPUS_STORE_URL || 'https://heerastore.vercel.app',
  currencySymbol: '₹',
  commissionRate: 0.05,
  coRiderWindowMs: 2 * 60 * 60 * 1000, // ±2 hours in milliseconds
  defaultMapCenter: {lat: 30.9686, lng: 76.4733},
  defaultMapZoom: 14,
} as const;

export const FIREBASE_ENV_CONFIG = {
  apiKey: ENV.VITE_FIREBASE_API_KEY || '',
  authDomain: ENV.VITE_FIREBASE_AUTH_DOMAIN || '',
  databaseURL: ENV.VITE_FIREBASE_DATABASE_URL || '',
  projectId: ENV.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: ENV.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: ENV.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: ENV.VITE_FIREBASE_APP_ID || '',
};

export const RTDB_PATHS = {
  users: 'users',
  captains: 'captains',
  laundryCategories: 'laundry/categories',
  laundryServices: 'laundry/services',
  laundryOrders: 'laundry/orders',
  rides: 'rides',
  ambulanceRequests: 'ambulances/requests',
} as const;

export const SESSION_STORAGE_KEYS = {
  activeUser: 'adiapp_active_user_v1',
  activeView: 'adiapp_active_view_v1',
} as const;

export const VEHICLE_TYPES: VehicleConfig[] = [
  {
    id: 'erickshaw',
    label: 'E-Rickshaw',
    baseFare: 20,
    perKmRate: 10,
    capacity: 4,
    etaMinutes: 3,
    description: 'Campus & gate shuttle',
  },
  {
    id: 'auto',
    label: 'Auto',
    baseFare: 30,
    perKmRate: 15,
    capacity: 3,
    etaMinutes: 4,
    description: 'Fast Rupnagar transit',
  },
  {
    id: 'bike',
    label: 'Bike',
    baseFare: 15,
    perKmRate: 9,
    capacity: 1,
    etaMinutes: 2,
    description: 'Solo quick hop',
  },
  {
    id: 'cab',
    label: 'Cab',
    baseFare: 60,
    perKmRate: 22,
    capacity: 4,
    etaMinutes: 6,
    description: 'AC sedan / outstation',
  },
];

export const CAMPUS_LOCATIONS: CampusLocation[] = [
  {
    id: 'iit-main-gate',
    name: 'IIT Ropar Main Gate',
    zone: 'Main Campus',
    lat: 30.9686,
    lng: 76.4733,
  },
  {
    id: 'super-academic-block',
    name: 'Super Academic Block (SAB)',
    zone: 'Main Campus',
    lat: 30.9669,
    lng: 76.4718,
  },
  {
    id: 'hostel-satluj-beas',
    name: 'Satluj & Beas Hostels',
    zone: 'Hostel Zone',
    lat: 30.9712,
    lng: 76.4694,
  },
  {
    id: 'hostel-chenab-ravi',
    name: 'Chenab & Ravi Hostels',
    zone: 'Hostel Zone',
    lat: 30.9724,
    lng: 76.4681,
  },
  {
    id: 'brahmaputra-hostel',
    name: 'Brahmaputra Hostel & Mess',
    zone: 'Hostel Zone',
    lat: 30.9704,
    lng: 76.4668,
  },
  {
    id: 'utility-block',
    name: 'Student Activity & Utility Block',
    zone: 'Main Campus',
    lat: 30.9681,
    lng: 76.4705,
  },
  {
    id: 'rupnagar-railway',
    name: 'Rupnagar Railway Station',
    zone: 'Rupnagar City',
    lat: 30.9622,
    lng: 76.5269,
  },
  {
    id: 'nangal-chowk',
    name: 'Nangal Chowk / Bela Road',
    zone: 'Rupnagar City',
    lat: 30.9663,
    lng: 76.5194,
  },
  {
    id: 'ropar-bus-stand',
    name: 'Rupnagar Bus Stand (ISBT)',
    zone: 'Rupnagar City',
    lat: 30.9678,
    lng: 76.5335,
  },
  {
    id: 'chandigarh-isbt-43',
    name: 'Chandigarh ISBT Sector 43',
    zone: 'Chandigarh / Airport',
    lat: 30.7186,
    lng: 76.7438,
  },
  {
    id: 'chandigarh-airport',
    name: 'Shaheed Bhagat Singh Airport (IXC)',
    zone: 'Chandigarh / Airport',
    lat: 30.6735,
    lng: 76.7885,
  },
];

export const CAMPUS_HOSTELS: string[] = [
  'Satluj Hostel',
  'Beas Hostel',
  'Chenab Hostel',
  'Ravi Hostel',
  'Brahmaputra Hostel',
  'Raavi Wing / Transit',
  'Faculty & Staff Quarters',
  'Super Academic Block',
];

export const PICKUP_SLOTS: string[] = [
  'Morning (08:00 AM – 10:30 AM)',
  'Midday (12:30 PM – 02:30 PM)',
  'Evening (05:00 PM – 07:30 PM)',
  'Express Next Pickup',
];

export const LAUNDRY_ORDER_STATUSES: LaundryOrderStatus[] = [
  'Received',
  'Processing',
  'Out for Delivery',
  'Completed',
];

// Managed dynamically via Admin CRM only
export const DEFAULT_LAUNDRY_CATEGORIES: string[] = [];

// Managed dynamically via Admin CRM only
export const DEFAULT_LAUNDRY_SERVICES: Omit<LaundryServiceItem, 'updatedAt'>[] = [];

export const EMERGENCY_CONTACTS: EmergencyContact[] = [
  {
    id: 'campus-medical',
    title: 'IIT Ropar Medical Unit Ambulance',
    subtitle: '24×7 On-Campus Medical Center & EMT Dispatch',
    phone: '+911881232100',
    availability: '24×7 Campus Dispatch',
    priority: 'primary',
  },
  {
    id: 'national-ambulance',
    title: 'National Ambulance Helpline',
    subtitle: 'Punjab Emergency Medical Response',
    phone: '108',
    availability: '24×7 Toll-Free',
    priority: 'primary',
  },
  {
    id: 'campus-security',
    title: 'IIT Ropar Main Gate Security',
    subtitle: 'Escort & Gate Ambulance Clearance',
    phone: '+911881232111',
    availability: '24×7 Control Room',
    priority: 'secondary',
  },
  {
    id: 'national-sos',
    title: 'Unified Emergency Response',
    subtitle: 'Police, Fire & Medical Emergency',
    phone: '112',
    availability: '24×7 Toll-Free',
    priority: 'secondary',
  },
];

export const AMBULANCE_EMERGENCY_TYPES: string[] = [
  'Medical Emergency',
  'Sports / Road Injury',
  'High Fever / Fainting',
  'Hospital Transfer (Rupnagar)',
];
