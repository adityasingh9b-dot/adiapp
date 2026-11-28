export type UserRole = 'rider' | 'captain' | 'admin';

export type AppView =
  | 'home'
  | 'store'
  | 'laundry'
  | 'cabs'
  | 'ambulance'
  | 'admin';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  passwordHash?: string;
  passwordSalt?: string;
  role: UserRole;
  createdAt: number;
  pendingCommission: number;
  canAcceptRides: boolean;
  vehicleType?: VehicleTypeId;
  vehicleNumber?: string;
}

export interface CaptainProfile {
  captainId: string;
  name: string;
  phone: string;
  email: string;
  vehicleType: VehicleTypeId;
  vehicleNumber: string;
  pendingCommission: number;
  canAcceptRides: boolean;
  totalCompletedRides: number;
  totalEarnings: number;
  currentRideId?: string | null;
  location: Coordinates;
  lastUpdated: number;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export type LaundryOrderStatus =
  | 'Received'
  | 'Processing'
  | 'Out for Delivery'
  | 'Completed';

export interface LaundryServiceItem {
  id: string;
  name: string;
  category: string;
  unitLabel: string;
  price: number;
  available: boolean;
  updatedAt: number;
}

export interface LaundryCartItem {
  serviceId: string;
  name: string;
  category: string;
  unitLabel: string;
  unitPrice: number;
  quantity: number;
}

export interface LaundryOrder {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  userEmail: string;
  hostel: string;
  roomNumber: string;
  pickupSlot: string;
  notes?: string;
  items: LaundryCartItem[];
  totalAmount: number;
  status: LaundryOrderStatus;
  createdAt: number;
  updatedAt: number;
}

export type VehicleTypeId = 'auto' | 'erickshaw' | 'bike' | 'cab';

export interface VehicleConfig {
  id: VehicleTypeId;
  label: string;
  baseFare: number;
  perKmRate: number;
  capacity: number;
  etaMinutes: number;
  description: string;
}

export interface CampusLocation {
  id: string;
  name: string;
  zone: string;
  lat: number;
  lng: number;
}

export type RideStatus =
  | 'searching'
  | 'accepted'
  | 'ongoing'
  | 'completed'
  | 'cancelled';

export interface RideBid {
  bidId: string;
  captainId: string;
  captainName: string;
  captainPhone: string;
  captainVehicleNumber: string;
  vehicleType: VehicleTypeId;
  offeredFare: number;
  etaMinutes?: number;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
  updatedAt?: number;
}

export interface CoRiderJoinRequest {
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string;
  seatsRequested: number;
  status: 'pending' | 'accepted' | 'declined';
  requestedAt: number;
}

export interface RideRequest {
  id: string;
  riderId: string;
  riderName: string;
  riderEmail: string;
  riderPhone: string;
  pickupId: string;
  pickupName: string;
  pickupZone: string;
  pickupCoords: Coordinates;
  dropId: string;
  dropName: string;
  dropZone: string;
  dropCoords: Coordinates;
  vehicleType: VehicleTypeId;
  distanceKm: number;
  fare: number;
  offeredFare?: number;
  otp: string;
  status: RideStatus;
  departureTimestamp: number;
  allowSharing: boolean;
  availableSeats: number;
  captainId?: string | null;
  captainName?: string | null;
  captainPhone?: string | null;
  captainVehicleNumber?: string | null;
  captainCoords?: Coordinates | null;
  commissionAmount?: number;
  bids?: Record<string, RideBid>;
  joinRequests?: Record<string, CoRiderJoinRequest>;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
}

export interface AmbulanceRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  emergencyType: string;
  locationText: string;
  coordinates?: Coordinates | null;
  accuracyMeters?: number | null;
  notes?: string;
  status: 'dispatched' | 'enroute' | 'resolved';
  createdAt: number;
  updatedAt: number;
}

export interface EmergencyContact {
  id: string;
  title: string;
  subtitle: string;
  phone: string;
  availability: string;
  priority: 'primary' | 'secondary';
}
