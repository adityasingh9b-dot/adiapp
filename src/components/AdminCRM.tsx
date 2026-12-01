import React, {useEffect, useMemo, useState} from 'react';
import {
  Ambulance,
  Car,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  Flame,
  FolderPlus,
  ImagePlus,
  Lock,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Shirt,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  APP_CONFIG,
  LAUNDRY_ORDER_STATUSES,
  RTDB_PATHS,
  VEHICLE_TYPES,
} from '../config/appConfig';
import {createDriverAccount, deleteDriverAccount} from '../services/authService';
import {
  deleteNode,
  patchNode,
  pushNode,
  recordMapToArray,
  subscribeNode,
  writeNode,
} from '../services/rtdbService';
import type {
  AmbulanceRequest,
  CaptainProfile,
  LaundryOrder,
  LaundryOrderStatus,
  LaundryServiceItem,
  RideRequest,
  VehicleTypeId,
} from '../types';

type AdminTab =
  | 'laundry-catalog'
  | 'laundry-orders'
  | 'captains'
  | 'users'
  | 'sos-rides';

type LaundryPaymentStatus = 'awaiting_paid_click' | 'pending_approval' | 'approved';

interface ExtendedLaundryOrder extends LaundryOrder {
  advanceAmount?: number;
  advancePerItem?: number;
  paymentStatus?: LaundryPaymentStatus;
}

interface LaundryCategoryRecord {
  id: string;
  name: string;
  items?: Record<string, LaundryServiceItem>;
  createdAt?: number;
}

interface ExtendedCaptain extends CaptainProfile {
  commissionStatus?: 'clear' | 'locked_unpaid' | 'pending_admin_approval';
  commissionPaymentRef?: string;
  currentRideId?: string | null;
  fcmToken?: string;
}

interface RtdbUserRecord {
  id: string;
  uid?: string;
  name?: string;
  password?: string;
  email?: string;
  phone?: string;
  role?: string;
}

interface TrendingBannerRecord {
  id: string;
  imageUrl: string;
  caption?: string;
  createdAt?: number;
}

const CLOUDINARY_CLOUD_NAME = 'do7jfmqqf';
const CLOUDINARY_UPLOAD_PRESET = 'adiapp';
const ROOT_CAPTAINS_PATH = 'captains';
const TRENDING_BANNER_PATH =
  (RTDB_PATHS as Record<string, string>).trendingBanner || 'trendingBanner';

function getCaptainsRtdbPath(): string {
  return ROOT_CAPTAINS_PATH;
}

function toCategoryKey(category: string): string {
  return category
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

async function uploadLandscapeImageToCloudinary(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
  formData.append('folder', 'trending-banner');

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!res.ok) {
    throw new Error('Landscape image upload nahi ho paayi.');
  }

  const data = (await res.json()) as {secure_url?: string; url?: string};
  const finalUrl = data.secure_url || data.url;
  if (!finalUrl) {
    throw new Error('Cloudinary se image URL nahi mila.');
  }
  return finalUrl;
}

function checkImageDimensions(
  file: File
): Promise<{width: number; height: number; isLandscape: boolean}> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      URL.revokeObjectURL(url);
      resolve({width, height, isLandscape: width > height});
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image dimensions read nahi ho paaye.'));
    };
    img.src = url;
  });
}

async function syncCategoryItemsUnderLaundry(
  allServices: LaundryServiceItem[],
  knownCategories: LaundryCategoryRecord[]
): Promise<void> {
  const catMap: Record<string, LaundryCategoryRecord> = {};

  for (const cat of knownCategories) {
    if (!cat?.name?.trim()) continue;
    const key = cat.id || toCategoryKey(cat.name);
    if (!key) continue;
    catMap[key] = {
      id: key,
      name: cat.name.trim(),
      items: {},
      createdAt: cat.createdAt || Date.now(),
    };
  }

  for (const item of allServices) {
    if (!item || item.available === false) continue;
    const catName = (item.category || '').trim();
    if (!catName) continue;
    const key = toCategoryKey(catName) || 'general';
    if (!catMap[key]) {
      catMap[key] = {
        id: key,
        name: catName,
        items: {},
        createdAt: Date.now(),
      };
    }
    catMap[key].items![item.id] = item;
  }

  await writeNode(RTDB_PATHS.laundryCategories, catMap);
}

function buildWashKiyaCopyText(order: ExtendedLaundryOrder): string {
  const itemsList = Array.isArray(order.items) ? order.items : [];
  const itemCount = itemsList.reduce((sum, i) => sum + (i.quantity || 0), 0);
  const advanceAmt = order.advanceAmount ?? itemCount * 10;
  const remainingTotal = Math.max(0, (order.totalAmount || 0) - advanceAmt);
  const itemsLine = itemsList
    .map((i) => `${i.quantity}x ${i.name} (${i.category})`)
    .join(', ');

  return [
    `Customer Name: ${order.userName || ''}`,
    `Phone: ${order.userPhone || ''}`,
    `IIT Ropar, Hostel: ${order.hostel || ''}`,
    `Items: ${itemsLine}`,
    `Total: ${APP_CONFIG.currencySymbol}${remainingTotal}`,
    `Note: ${order.notes || ''}`,
  ].join('\n\n\n');
}

export const AdminCRM: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AdminTab>('laundry-catalog');
  const [categories, setCategories] = useState<LaundryCategoryRecord[]>([]);
  const [services, setServices] = useState<LaundryServiceItem[]>([]);
  const [orders, setOrders] = useState<ExtendedLaundryOrder[]>([]);
  const [captains, setCaptains] = useState<ExtendedCaptain[]>([]);
  const [usersList, setUsersList] = useState<RtdbUserRecord[]>([]);
  const [trendingSlides, setTrendingSlides] = useState<TrendingBannerRecord[]>([]);
  const [rides, setRides] = useState<RideRequest[]>([]);
  const [sosRequests, setSosRequests] = useState<AmbulanceRequest[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  // Trending Landscape Image Upload state
  const [trendingFile, setTrendingFile] = useState<File | null>(null);
  const [trendingPreview, setTrendingPreview] = useState<string>('');
  const [trendingCaption, setTrendingCaption] = useState('');
  const [trendingDimsError, setTrendingDimsError] = useState<string | null>(null);
  const [uploadingTrending, setUploadingTrending] = useState(false);

  // Users Search & Edit state
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserPassword, setEditUserPassword] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [savingUser, setSavingUser] = useState(false);

  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('');
  const [unitLabel, setUnitLabel] = useState('per pc');
  const [price, setPrice] = useState('50');
  const [busy, setBusy] = useState(false);

  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverPassword, setDriverPassword] = useState('');
  const [driverVehicleType, setDriverVehicleType] = useState<VehicleTypeId>('auto');
  const [driverVehicleNumber, setDriverVehicleNumber] = useState('');
  const [creatingDriver, setCreatingDriver] = useState(false);

  useEffect(() => {
    const unsubCategories = subscribeNode<Record<string, LaundryCategoryRecord>>(
      RTDB_PATHS.laundryCategories,
      (data) => {
        const list = recordMapToArray(data).filter((c) => c && c.name);
        setCategories(list);
      }
    );

    const unsubServices = subscribeNode<Record<string, LaundryServiceItem>>(
      RTDB_PATHS.laundryServices,
      (data) => setServices(recordMapToArray(data))
    );

    const unsubOrders = subscribeNode<Record<string, ExtendedLaundryOrder>>(
      RTDB_PATHS.laundryOrders,
      (data) =>
        setOrders(
          recordMapToArray(data).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        )
    );

    const unsubCaptains = subscribeNode<Record<string, ExtendedCaptain>>(
      getCaptainsRtdbPath(),
      (data) => {
        if (!data || typeof data !== 'object') {
          setCaptains([]);
          return;
        }
        const normalized = recordMapToArray(data)
          .filter((cap) => cap && typeof cap === 'object')
          .map((cap) => ({
            ...cap,
            captainId: cap.captainId || cap.id,
            name: cap.name || 'Driver',
            phone: cap.phone || '',
            vehicleType: (cap.vehicleType || 'auto') as VehicleTypeId,
            vehicleNumber: cap.vehicleNumber || '—',
          }));
        setCaptains(normalized);
      }
    );

    const unsubUsers = subscribeNode<Record<string, RtdbUserRecord>>(
      RTDB_PATHS.users,
      (data) => {
        if (!data || typeof data !== 'object') {
          setUsersList([]);
          return;
        }
        const rows = recordMapToArray(data).filter(
          (u) => u && typeof u === 'object'
        );
        setUsersList(rows);
      }
    );

    const unsubTrending = subscribeNode<Record<string, TrendingBannerRecord>>(
      TRENDING_BANNER_PATH,
      (data) => {
        const slides = recordMapToArray(data)
          .filter((s) => Boolean(s?.imageUrl))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setTrendingSlides(slides);
      }
    );

    const unsubRides = subscribeNode<Record<string, RideRequest>>(
      RTDB_PATHS.rides,
      (data) =>
        setRides(
          recordMapToArray(data).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        )
    );

    const unsubSos = subscribeNode<Record<string, AmbulanceRequest>>(
      RTDB_PATHS.ambulanceRequests,
      (data) =>
        setSosRequests(
          recordMapToArray(data).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        )
    );

    return () => {
      unsubCategories();
      unsubServices();
      unsubOrders();
      unsubCaptains();
      unsubUsers();
      unsubTrending();
      unsubRides();
      unsubSos();
    };
  }, []);

  useEffect(() => {
    if (!trendingFile) {
      setTrendingPreview('');
      setTrendingDimsError(null);
      return;
    }
    const url = URL.createObjectURL(trendingFile);
    setTrendingPreview(url);

    checkImageDimensions(trendingFile)
      .then(({width, height, isLandscape}) => {
        if (!isLandscape) {
          setTrendingDimsError(
            `Selected image is ${width}×${height} (not landscape). Please select a horizontal/landscape image (width > height).`
          );
        } else {
          setTrendingDimsError(null);
        }
      })
      .catch((err) => {
        setTrendingDimsError(
          err instanceof Error ? err.message : 'Unable to check image dimensions.'
        );
      });

    return () => URL.revokeObjectURL(url);
  }, [trendingFile]);

  const handleUploadTrendingImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trendingFile) {
      setFeedback('Please select a landscape image first.');
      return;
    }

    setUploadingTrending(true);
    setFeedback(null);
    try {
      const dims = await checkImageDimensions(trendingFile);
      if (!dims.isLandscape) {
        setTrendingDimsError(
          `Image must be landscape (width > height). Current size: ${dims.width}×${dims.height}.`
        );
        return;
      }

      const imageUrl = await uploadLandscapeImageToCloudinary(trendingFile);
      const record: Omit<TrendingBannerRecord, 'id'> = {
        imageUrl,
        ...(trendingCaption.trim() ? {caption: trendingCaption.trim()} : {}),
        createdAt: Date.now(),
      };
      await pushNode(TRENDING_BANNER_PATH, record);
      setTrendingFile(null);
      setTrendingPreview('');
      setTrendingCaption('');
      setTrendingDimsError(null);
      setFeedback('Landscape Trending image uploaded & live on Home screen.');
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Trending image upload failed.'
      );
    } finally {
      setUploadingTrending(false);
    }
  };

  const handleDeleteTrendingImage = async (slide: TrendingBannerRecord) => {
    if (!slide.id) return;
    await deleteNode(`${TRENDING_BANNER_PATH}/${slide.id}`);
    setFeedback('Deleted Trending image from Home banner.');
  };

  const filteredUsers = useMemo(() => {
    const q = userSearchQuery.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter((u) => {
      const nameVal = String(u.name || '').toLowerCase();
      const passVal = String(u.password || '').toLowerCase();
      const emailVal = String(u.email || '').toLowerCase();
      const phoneVal = String(u.phone || '').toLowerCase();
      return (
        nameVal.includes(q) ||
        passVal.includes(q) ||
        emailVal.includes(q) ||
        phoneVal.includes(q)
      );
    });
  }, [usersList, userSearchQuery]);

  const startEditingUser = (u: RtdbUserRecord) => {
    const targetId = u.uid || u.id;
    setEditingUserId(targetId);
    setEditUserName(u.name || '');
    setEditUserPassword(u.password || '');
    setEditUserEmail(u.email || '');
    setEditUserPhone(u.phone || '');
  };

  const cancelEditingUser = () => {
    setEditingUserId(null);
    setEditUserName('');
    setEditUserPassword('');
    setEditUserEmail('');
    setEditUserPhone('');
  };

  const handleSaveUserEdit = async (e: React.FormEvent, u: RtdbUserRecord) => {
    e.preventDefault();
    const targetId = u.uid || u.id;
    if (!targetId) return;

    setSavingUser(true);
    setFeedback(null);
    try {
      await patchNode(`${RTDB_PATHS.users}/${targetId}`, {
        name: editUserName.trim(),
        password: editUserPassword,
        email: editUserEmail.trim(),
        phone: editUserPhone.trim(),
      });
      setFeedback(`Updated user "${editUserName.trim() || targetId}" in RTDB.`);
      cancelEditingUser();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Unable to update user record.'
      );
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteUserRecord = async (u: RtdbUserRecord) => {
    const targetId = u.uid || u.id;
    if (!targetId) return;
    const confirmed = window.confirm(
      `Delete user "${u.name || targetId}" (${u.phone || u.email || ''}) from RTDB?`
    );
    if (!confirmed) return;

    await deleteNode(`${RTDB_PATHS.users}/${targetId}`);
    if (editingUserId === targetId) {
      cancelEditingUser();
    }
    setFeedback(`Deleted user "${u.name || targetId}" from RTDB.`);
  };

  const rideRequestsOnly = useMemo(
    () =>
      rides.filter(
        (r) =>
          Boolean(r) &&
          typeof r === 'object' &&
          'pickupName' in r &&
          'dropName' in r &&
          'fare' in r
      ),
    [rides]
  );

  const liveRides = useMemo(
    () =>
      rideRequestsOnly.filter(
        (r) =>
          r.status === 'accepted' ||
          r.status === 'ongoing' ||
          r.status === 'searching'
      ),
    [rideRequestsOnly]
  );

  const completedRides = useMemo(
    () => rideRequestsOnly.filter((r) => r.status === 'completed'),
    [rideRequestsOnly]
  );

  const categoryNames = useMemo(() => {
    const set = new Set<string>();
    categories.forEach((c) => {
      if (c.name?.trim()) set.add(c.name.trim());
    });
    return Array.from(set);
  }, [categories]);

  useEffect(() => {
    if (!itemCategory && categoryNames.length > 0) {
      setItemCategory(categoryNames[0]);
    }
  }, [categoryNames, itemCategory]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCategoryName.trim();
    if (!cleanName) return;

    const key = toCategoryKey(cleanName);
    if (!key) return;

    setAddingCategory(true);
    setFeedback(null);
    try {
      const record: LaundryCategoryRecord = {
        id: key,
        name: cleanName,
        items: {},
        createdAt: Date.now(),
      };
      await writeNode(`${RTDB_PATHS.laundryCategories}/${key}`, record);
      setItemCategory(cleanName);
      setNewCategoryName('');
      setFeedback(`Category "${cleanName}" saved under laundry/categories.`);
    } finally {
      setAddingCategory(false);
    }
  };

  const handleDeleteCategory = async (cat: LaundryCategoryRecord) => {
    const key = cat.id || toCategoryKey(cat.name);
    if (!key) return;
    await deleteNode(`${RTDB_PATHS.laundryCategories}/${key}`);
    if (itemCategory === cat.name) {
      setItemCategory('');
    }
    setFeedback(`Removed category "${cat.name}".`);
  };

  const resetCatalogForm = () => {
    setEditingId(null);
    setItemName('');
    setItemCategory(categoryNames[0] || '');
    setUnitLabel('per pc');
    setPrice('50');
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCategory = itemCategory.trim();
    const numericPrice = Number(price);

    if (!resolvedCategory) {
      setFeedback('Please add or select a category first.');
      return;
    }
    if (!itemName.trim() || Number.isNaN(numericPrice) || numericPrice <= 0) {
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      let updatedServices = [...services];

      if (editingId) {
        const patchPayload: Partial<LaundryServiceItem> = {
          name: itemName.trim(),
          category: resolvedCategory,
          unitLabel: unitLabel.trim() || 'per pc',
          price: numericPrice,
          updatedAt: Date.now(),
        };
        await patchNode(`${RTDB_PATHS.laundryServices}/${editingId}`, patchPayload);
        updatedServices = updatedServices.map((s) =>
          s.id === editingId ? {...s, ...patchPayload} : s
        );
        setFeedback(`Updated "${itemName.trim()}" in ${resolvedCategory}.`);
      } else {
        const newItemBase: Omit<LaundryServiceItem, 'id'> = {
          name: itemName.trim(),
          category: resolvedCategory,
          unitLabel: unitLabel.trim() || 'per pc',
          price: numericPrice,
          available: true,
          updatedAt: Date.now(),
        };
        const id = await pushNode(RTDB_PATHS.laundryServices, newItemBase);
        const fullItem: LaundryServiceItem = {...newItemBase, id};
        await writeNode(`${RTDB_PATHS.laundryServices}/${id}`, fullItem);
        updatedServices.push(fullItem);
        setFeedback(`Added "${itemName.trim()}" to ${resolvedCategory}.`);
      }

      await syncCategoryItemsUnderLaundry(updatedServices, categories);
      resetCatalogForm();
    } finally {
      setBusy(false);
    }
  };

  const handleEditClick = (item: LaundryServiceItem) => {
    setEditingId(item.id);
    setItemName(item.name);
    setItemCategory(item.category);
    setUnitLabel(item.unitLabel);
    setPrice(String(item.price));
  };

  const handleDeleteService = async (item: LaundryServiceItem) => {
    await deleteNode(`${RTDB_PATHS.laundryServices}/${item.id}`);
    const remaining = services.filter((s) => s.id !== item.id);
    await syncCategoryItemsUnderLaundry(remaining, categories);
    setFeedback(`Deleted "${item.name}".`);
  };

  const handleApproveOrderPayment = async (order: ExtendedLaundryOrder) => {
    await patchNode(`${RTDB_PATHS.laundryOrders}/${order.id}`, {
      paymentStatus: 'approved',
      status: order.status === 'Received' ? 'Confirmed' : order.status,
      updatedAt: Date.now(),
    });
    setFeedback(
      `Approved payment & confirmed Order #${order.id.slice(-6).toUpperCase()}. QR unlocked for user.`
    );
  };

  const handleCopyForWashKiya = async (order: ExtendedLaundryOrder) => {
    const text = buildWashKiyaCopyText(order);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback ignored if clipboard blocked
    }
    setCopiedOrderId(order.id);
    setFeedback(
      `Copied Order #${order.id.slice(-6).toUpperCase()} details for Wash Kiya.`
    );
    window.setTimeout(() => {
      setCopiedOrderId((prev) => (prev === order.id ? null : prev));
    }, 2000);
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    status: LaundryOrderStatus
  ) => {
    await patchNode(`${RTDB_PATHS.laundryOrders}/${orderId}`, {
      status,
      updatedAt: Date.now(),
    });
    setFeedback(`Order #${orderId.slice(-6).toUpperCase()} marked ${status}.`);
  };

  const handleRegisterDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingDriver(true);
    setFeedback(null);
    try {
      const created = await createDriverAccount({
        name: driverName,
        phone: driverPhone,
        password: driverPassword,
        vehicleType: driverVehicleType,
        vehicleNumber: driverVehicleNumber,
      });
      setDriverName('');
      setDriverPhone('');
      setDriverPassword('');
      setDriverVehicleNumber('');
      setFeedback(
        `Driver registered under captains: ${created.name} (${created.phone}) · Login with Phone + Passkey.`
      );
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Unable to register driver account.'
      );
    } finally {
      setCreatingDriver(false);
    }
  };

  const handleDeleteDriver = async (captain: ExtendedCaptain) => {
    const capId = captain.captainId || captain.id;
    if (!capId) return;
    await deleteDriverAccount(capId);
    setFeedback(`Deleted driver account: ${captain.name} (${captain.phone}).`);
  };

  const handleUnlockCaptain = async (captain: ExtendedCaptain) => {
    const capId = captain.captainId || captain.id;
    if (!capId) return;
    await patchNode(`${getCaptainsRtdbPath()}/${capId}`, {
      pendingCommission: 0,
      canAcceptRides: true,
      commissionStatus: 'clear',
      lastUpdated: Date.now(),
    });
    await patchNode(`${RTDB_PATHS.users}/${capId}`, {
      pendingCommission: 0,
      canAcceptRides: true,
      commissionStatus: 'clear',
    });
    setFeedback(
      `10% commission approved & unlocked Captain ${captain.name}. New rides enabled.`
    );
  };

  const handleToggleDriverLock = async (
    captain: ExtendedCaptain,
    lockAccount: boolean
  ) => {
    const capId = captain.captainId || captain.id;
    if (!capId) return;
    await patchNode(`${getCaptainsRtdbPath()}/${capId}`, {
      canAcceptRides: !lockAccount,
      commissionStatus: lockAccount ? 'locked_unpaid' : 'clear',
      lastUpdated: Date.now(),
    });
    await patchNode(`${RTDB_PATHS.users}/${capId}`, {
      canAcceptRides: !lockAccount,
      commissionStatus: lockAccount ? 'locked_unpaid' : 'clear',
    });
    setFeedback(
      lockAccount
        ? `Locked driver ${captain.name} (${captain.phone}).`
        : `Unlocked driver ${captain.name} (${captain.phone}).`
    );
  };

  const handleDeleteRide = async (ride: RideRequest) => {
    const confirmed = window.confirm(
      `Delete ${ride.status.toUpperCase()} ride (${ride.pickupName} → ${ride.dropName})?`
    );
    if (!confirmed) return;

    await deleteNode(`${RTDB_PATHS.rides}/${ride.id}`);
    if (ride.captainId) {
      await patchNode(`${getCaptainsRtdbPath()}/${ride.captainId}`, {
        currentRideId: null,
        lastUpdated: Date.now(),
      });
    }
    setFeedback(
      `Deleted ride ${ride.pickupName} → ${ride.dropName}${
        ride.otp ? ` (OTP: ${ride.otp})` : ''
      }.`
    );
  };

  const handleUpdateSosStatus = async (
    reqId: string,
    status: AmbulanceRequest['status']
  ) => {
    await patchNode(`${RTDB_PATHS.ambulanceRequests}/${reqId}`, {
      status,
      updatedAt: Date.now(),
    });
    setFeedback(`SOS request updated to ${status}.`);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-slate-200 bg-slate-900 p-6 text-white shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-blue-300">
                IIT Ropar Campus Operations
              </p>
              <h1 className="font-display text-2xl font-bold">Admin CRM</h1>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-800 p-1 sm:flex sm:flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('laundry-catalog')}
              className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'laundry-catalog'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Laundry Setup
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('laundry-orders')}
              className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'laundry-orders'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Orders ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('captains')}
              className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'captains'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Rides &amp; Drivers ({captains.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'users'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Users ({usersList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sos-rides')}
              className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'sos-rides'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              SOS &amp; Rides
            </button>
          </div>
        </div>
      </section>

      {feedback && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Top Trending Landscape Images Manager (visible above main tabs) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Home Top Trending Banner (Landscape Images)
              </h2>
              <p className="text-xs text-slate-500">
                Upload landscape images (width &gt; height) to auto-slide above &ldquo;Hello, name&rdquo; on Home.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-700">
            {trendingSlides.length} active
          </span>
        </div>

        <form
          onSubmit={handleUploadTrendingImage}
          className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end"
        >
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700">
              Landscape Image File
            </label>
            <label className="mt-1.5 flex h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-xs text-slate-700 hover:border-blue-600">
              <span className="flex items-center gap-2 truncate">
                <ImagePlus className="h-4 w-4 shrink-0 text-blue-700" />
                <span className="truncate">
                  {trendingFile ? trendingFile.name : 'Choose landscape photo (JPG, PNG, WEBP)'}
                </span>
              </span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setTrendingFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700">
              Optional Label / Caption
            </label>
            <input
              type="text"
              value={trendingCaption}
              onChange={(e) => setTrendingCaption(e.target.value)}
              placeholder="e.g., Campus Fest / AdiMart Sale"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={uploadingTrending || !trendingFile || Boolean(trendingDimsError)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{uploadingTrending ? 'Uploading...' : 'Upload Landscape'}</span>
            </button>
          </div>
        </form>

        {trendingDimsError && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700">
            {trendingDimsError}
          </p>
        )}

        {trendingPreview && !trendingDimsError && (
          <div className="max-w-xs overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
            <img
              src={trendingPreview}
              alt="Landscape preview"
              className="aspect-video w-full object-cover"
            />
          </div>
        )}

        {trendingSlides.length > 0 && (
          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
            {trendingSlides.map((slide) => (
              <div
                key={slide.id}
                className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900"
              >
                <img
                  src={slide.imageUrl}
                  alt={slide.caption || 'Trending slide'}
                  className="aspect-video w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => handleDeleteTrendingImage(slide)}
                  className="absolute right-2.5 top-2.5 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-red-600/90 text-white shadow hover:bg-red-700 cursor-pointer"
                  aria-label="Delete trending image"
                  title="Delete Image"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                {slide.caption && (
                  <div className="border-t border-slate-800 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 truncate">
                    {slide.caption}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {activeTab === 'users' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <Users className="h-5 w-5 text-blue-700" />
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Registered Users ({filteredUsers.length} / {usersList.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Live data from RTDB ({RTDB_PATHS.users}) · Search, Edit, or Delete any user.
                </p>
              </div>
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                placeholder="Search by Name, Password, Email, Phone..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              No users match your search.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Password</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => {
                    const rowId = u.uid || u.id;
                    const isEditing = editingUserId === rowId;

                    if (isEditing) {
                      return (
                        <tr key={rowId} className="bg-blue-50/40">
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={editUserName}
                              onChange={(e) => setEditUserName(e.target.value)}
                              placeholder="Name"
                              className="h-9 w-full min-w-[130px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={editUserPassword}
                              onChange={(e) => setEditUserPassword(e.target.value)}
                              placeholder="Password"
                              className="h-9 w-full min-w-[120px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={editUserEmail}
                              onChange={(e) => setEditUserEmail(e.target.value)}
                              placeholder="Email"
                              className="h-9 w-full min-w-[160px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="text"
                              value={editUserPhone}
                              onChange={(e) => setEditUserPhone(e.target.value)}
                              placeholder="Phone"
                              className="h-9 w-full min-w-[120px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingUser}
                                onClick={(e) => handleSaveUserEdit(e, u)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                              >
                                <Save className="h-3.5 w-3.5" />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                onClick={cancelEditingUser}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={rowId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {u.name || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-800">
                          {u.password || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {u.email || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-800">
                          {u.phone || '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEditingUser(u)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                              title="Edit User"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUserRecord(u)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                              title="Delete User"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'laundry-catalog' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <form
              onSubmit={handleAddCategory}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center gap-2">
                <FolderPlus className="h-5 w-5 text-blue-700" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Categories ({categoryNames.length})
                </h2>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category name (e.g., Wash & Iron)"
                  className="h-11 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={addingCategory}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add</span>
                </button>
              </div>

              {categories.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {categories.map((cat) => (
                    <span
                      key={cat.id || cat.name}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      <span>{cat.name}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label={`Remove category ${cat.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </form>

            <form
              onSubmit={handleSaveService}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {editingId ? 'Edit Product' : 'Add Product to Category'}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetCatalogForm}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Select Category
                </label>
                <select
                  required
                  value={itemCategory}
                  onChange={(e) => setItemCategory(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                >
                  {categoryNames.length === 0 ? (
                    <option value="">Add a category above first</option>
                  ) : (
                    categoryNames.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Product / Service Name
                </label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g., Shirt, Hoodie, Bedsheet"
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Unit Label
                  </label>
                  <input
                    type="text"
                    required
                    value={unitLabel}
                    onChange={(e) => setUnitLabel(e.target.value)}
                    placeholder="per pc / per kg"
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Price ({APP_CONFIG.currencySymbol})
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white tabular-nums"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || categoryNames.length === 0}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{editingId ? 'Save Product' : 'Add Product'}</span>
              </button>
            </form>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Configured Products ({services.length})
              </h2>
              <Shirt className="h-5 w-5 text-slate-400" />
            </div>

            {services.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                No products added yet. Create a category and add products on the left.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {services.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {item.category} · {APP_CONFIG.currencySymbol}
                        {item.price} / {item.unitLabel}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleEditClick(item)}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        aria-label={`Edit ${item.name}`}
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteService(item)}
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                        aria-label={`Delete ${item.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'laundry-orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center">
              <ClipboardList className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                No incoming laundry orders yet
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const itemsList = Array.isArray(order.items) ? order.items : [];
              const itemCount = itemsList.reduce((sum, i) => sum + (i.quantity || 0), 0);
              const advAmt = order.advanceAmount ?? itemCount * 10;
              const isApproved = order.paymentStatus === 'approved';
              const isPendingApproval =
                order.paymentStatus === 'pending_approval' ||
                order.paymentStatus === 'awaiting_paid_click';

              return (
                <div
                  key={order.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs text-slate-500 tabular-nums">
                        #{order.id.slice(-6).toUpperCase()} · {order.userName} ({order.userPhone})
                      </p>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                        {order.hostel}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {itemsList.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      </p>
                      {order.notes && (
                        <p className="mt-0.5 text-xs text-slate-500">Note: {order.notes}</p>
                      )}
                      <p className="mt-1 text-xs font-semibold tabular-nums">
                        <span className="text-emerald-700">
                          Advance: {APP_CONFIG.currencySymbol}
                          {advAmt} ({itemCount} items)
                        </span>{' '}
                        ·{' '}
                        <span className={isApproved ? 'text-emerald-700' : 'text-amber-700'}>
                          {isApproved ? 'Approved' : 'Pending Approval'}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {APP_CONFIG.currencySymbol}
                        {order.totalAmount}
                      </span>

                      {!isApproved && isPendingApproval && (
                        <button
                          type="button"
                          onClick={() => handleApproveOrderPayment(order)}
                          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve the Payment</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopyForWashKiya(order)}
                        className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        {copiedOrderId === order.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-700" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy for Wash Kiya</span>
                          </>
                        )}
                      </button>

                      <select
                        value={order.status}
                        onChange={(e) =>
                          handleUpdateOrderStatus(
                            order.id,
                            e.target.value as LaundryOrderStatus
                          )
                        }
                        className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none focus:border-blue-600"
                      >
                        {LAUNDRY_ORDER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'captains' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleRegisterDriver}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 lg:col-span-5"
            >
              <div className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-blue-700" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Register Driver Account
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Driver signs in on the main login screen with 10-digit Phone + Passkey.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Driver Full Name
                </label>
                <input
                  type="text"
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="e.g., Ramesh Kumar"
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    10-Digit Phone
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    inputMode="numeric"
                    value={driverPhone}
                    onChange={(e) =>
                      setDriverPhone(e.target.value.replace(/\D/g, ''))
                    }
                    placeholder="9876543210"
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Passkey / Password
                  </label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={driverPassword}
                    onChange={(e) => setDriverPassword(e.target.value)}
                    placeholder="Min 4 chars"
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Vehicle Type
                  </label>
                  <select
                    value={driverVehicleType}
                    onChange={(e) =>
                      setDriverVehicleType(e.target.value as VehicleTypeId)
                    }
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                  >
                    {VEHICLE_TYPES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Vehicle Number
                  </label>
                  <input
                    type="text"
                    required
                    value={driverVehicleNumber}
                    onChange={(e) =>
                      setDriverVehicleNumber(e.target.value.toUpperCase())
                    }
                    placeholder="PB-12-RPR-108"
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingDriver}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                <span>{creatingDriver ? 'Creating Driver...' : 'Register Driver'}</span>
              </button>
            </form>

            <div className="space-y-4 lg:col-span-7">
              {captains.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center">
                  <Car className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    No Drivers registered yet under captains
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {captains.map((cap, idx) => {
                    const capId = cap.captainId || cap.id || `cap_${idx}`;
                    const vehicleLabel = String(cap.vehicleType || 'auto').toUpperCase();
                    const locked =
                      !cap.canAcceptRides ||
                      (cap.pendingCommission || 0) > 0 ||
                      cap.commissionStatus === 'locked_unpaid';
                    const awaitingAdmin =
                      cap.commissionStatus === 'pending_admin_approval';

                    return (
                      <div
                        key={capId}
                        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-xs text-slate-500">
                              {vehicleLabel} · {cap.vehicleNumber || '—'}
                            </p>
                            <h3 className="mt-0.5 font-display text-base font-bold text-slate-900">
                              {cap.name || 'Driver'}
                            </h3>
                            <p className="font-mono text-xs text-slate-600">
                              {cap.phone || '—'}
                            </p>
                            {cap.fcmToken && (
                              <p className="mt-0.5 text-[10px] font-medium text-emerald-700">
                                FCM Token Active
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[11px] font-bold ${
                                awaitingAdmin
                                  ? 'text-blue-700'
                                  : locked
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {awaitingAdmin
                                ? 'APPROVAL DUE'
                                : locked
                                  ? 'LOCKED'
                                  : 'ACTIVE'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteDriver(cap)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                              aria-label={`Delete driver ${cap.name}`}
                              title="Delete Driver"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {cap.commissionPaymentRef && (
                          <p className="rounded-xl bg-blue-50 px-3 py-1.5 font-mono text-[11px] text-blue-900">
                            Ref: {cap.commissionPaymentRef}
                          </p>
                        )}

                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs tabular-nums">
                          <div>
                            <p className="text-slate-500">Rides</p>
                            <p className="font-mono font-bold text-slate-900">
                              {cap.totalCompletedRides || 0}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">Earnings</p>
                            <p className="font-mono font-bold text-slate-900">
                              {APP_CONFIG.currencySymbol}
                              {cap.totalEarnings || 0}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-500">10% Due</p>
                            <p className="font-mono font-bold text-amber-700">
                              {APP_CONFIG.currencySymbol}
                              {cap.pendingCommission || 0}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col gap-2">
                          {((cap.pendingCommission || 0) > 0 || awaitingAdmin) && (
                            <button
                              type="button"
                              onClick={() => handleUnlockCaptain(cap)}
                              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              <Unlock className="h-4 w-4" />
                              <span>Approve 10% &amp; Unlock Driver</span>
                            </button>
                          )}

                          {cap.canAcceptRides !== false ? (
                            <button
                              type="button"
                              onClick={() => handleToggleDriverLock(cap, true)}
                              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              <span>Lock Driver Account</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleToggleDriverLock(cap, false)}
                              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                            >
                              <Unlock className="h-3.5 w-3.5" />
                              <span>Unlock Driver Account</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Live Rides ({liveRides.length})
                </h2>
                <span className="text-xs text-slate-500">
                  OTP / Active Rides
                </span>
              </div>

              {liveRides.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No active or OTP-stuck live rides right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {liveRides.map((ride) => (
                    <div
                      key={ride.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-amber-900">
                            {ride.status}
                          </span>
                          <span className="font-mono font-bold text-blue-800">
                            OTP: {ride.otp || '—'}
                          </span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {APP_CONFIG.currencySymbol}
                            {ride.fare}
                          </span>
                        </div>
                        <p className="truncate font-bold text-slate-900">
                          {ride.pickupName} → {ride.dropName}
                        </p>
                        <p className="text-slate-500">
                          Rider: {ride.riderName}
                          {ride.captainName ? ` · Captain: ${ride.captainName}` : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteRide(ride)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer shrink-0"
                        title="Delete Ride"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Completed Rides ({completedRides.length})
                </h2>
                <span className="text-xs text-slate-500">
                  Fare &amp; 10% Commission
                </span>
              </div>

              {completedRides.length === 0 ? (
                <p className="text-xs text-slate-500">No completed rides yet.</p>
              ) : (
                <div className="space-y-3">
                  {completedRides.map((ride) => {
                    const fee =
                      ride.commissionAmount ?? Math.round((ride.fare || 0) * 0.1);
                    return (
                      <div
                        key={ride.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900">
                            {ride.pickupName} → {ride.dropName}
                          </p>
                          <p className="mt-0.5 text-slate-500">
                            Rider: {ride.riderName}
                            {ride.captainName
                              ? ` · Captain: ${ride.captainName}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right font-mono tabular-nums">
                            <p className="font-bold text-slate-900">
                              {APP_CONFIG.currencySymbol}
                              {ride.fare}
                            </p>
                            <p className="text-[11px] font-semibold text-emerald-700">
                              10%: {APP_CONFIG.currencySymbol}
                              {fee}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteRide(ride)}
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                            aria-label={`Delete completed ride ${ride.id}`}
                            title="Delete Ride"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {activeTab === 'sos-rides' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                24×7 Ambulance SOS Alerts ({sosRequests.length})
              </h2>
              <Ambulance className="h-5 w-5 text-red-600" />
            </div>

            {sosRequests.length === 0 ? (
              <p className="text-xs text-slate-500">No SOS alerts recorded.</p>
            ) : (
              <div className="space-y-3">
                {sosRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-slate-200 p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {req.emergencyType} — {req.userName}
                        </p>
                        <p className="text-xs text-slate-600">
                          {req.locationText} · {req.userPhone}
                        </p>
                        {req.coordinates && (
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                            GPS: {req.coordinates.lat}, {req.coordinates.lng}
                          </p>
                        )}
                      </div>
                      <select
                        value={req.status}
                        onChange={(e) =>
                          handleUpdateSosStatus(
                            req.id,
                            e.target.value as AmbulanceRequest['status']
                          )
                        }
                        className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900"
                      >
                        <option value="dispatched">Dispatched</option>
                        <option value="enroute">En Route</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Recent Campus Rides ({rideRequestsOnly.length})
              </h2>
              <Car className="h-5 w-5 text-blue-700" />
            </div>

            {rideRequestsOnly.length === 0 ? (
              <p className="text-xs text-slate-500">No rides booked yet.</p>
            ) : (
              <div className="space-y-3">
                {rideRequestsOnly.slice(0, 8).map((ride) => (
                  <div
                    key={ride.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">
                        {ride.pickupName} → {ride.dropName}
                      </p>
                      <p className="mt-0.5 text-slate-500">
                        Rider: {ride.riderName}
                        {ride.captainName ? ` · Captain: ${ride.captainName}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {APP_CONFIG.currencySymbol}
                        {ride.fare}
                      </span>
                      <p className="text-[11px] font-semibold uppercase text-slate-500">
                        {ride.status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
```[cite: 24, 25]
