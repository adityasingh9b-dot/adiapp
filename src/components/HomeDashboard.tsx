import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {LucideIcon} from 'lucide-react';
import {
  Ambulance,
  ArrowUpRight,
  Car,
  Check,
  ChevronRight,
  Copy,
  ImagePlus,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {APP_CONFIG, RTDB_PATHS} from '../config/appConfig';
import {
  pushNode,
  recordMapToArray,
  subscribeNode,
  writeNode,
} from '../services/rtdbService';
import type {
  AppView,
  CaptainProfile,
  LaundryOrder,
  RideRequest,
  UserProfile,
} from '../types';
import {RgbPanel, cardSoft, eyebrow, fieldCls, insetCard, labelCls} from './RgbUi';

const CLOUDINARY_CLOUD_NAME = 'do7jfmqqf';
const CLOUDINARY_UPLOAD_PRESET = 'adiapp';
const LOST_AND_FOUND_PATH =
  (RTDB_PATHS as Record<string, string>).lostAndFound || 'lostAndFound';
const TRENDING_BANNER_PATH =
  (RTDB_PATHS as Record<string, string>).trendingBanner || 'trendingBanner';

type PostCategoryType = 'lost' | 'found' | 'sale';

interface TrendingBannerSlide {
  id: string;
  imageUrl: string;
  caption?: string;
  createdAt?: number;
}

interface LostFoundItem {
  id: string;
  type: PostCategoryType;
  title: string;
  description: string;
  price?: number;
  negotiable?: boolean;
  imageUrl: string;
  contactPhone: string;
  postedByUid: string;
  postedByName: string;
  createdAt: number;
}

interface HomeDashboardProps {
  user: UserProfile;
  onNavigate: (view: AppView) => void;
  activeRide: RideRequest | null;
  myLaundryOrders: LaundryOrder[];
  captainProfile: CaptainProfile | null;
  openSosCount: number;
}

interface ServiceTileProps {
  onClick: () => void;
  icon: LucideIcon;
  iconClassName: string;
  trailing: LucideIcon;
  kicker: string;
  title: string;
  body: string;
  danger?: boolean;
}

async function uploadToCloudinary(file: File, folder: string): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
  formData.append('folder', folder);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!res.ok) {
    throw new Error('Photo upload nahi ho paayi. Dobara try karo.');
  }

  const data = (await res.json()) as {secure_url?: string; url?: string};
  const finalUrl = data.secure_url || data.url;
  if (!finalUrl) {
    throw new Error('Cloudinary se image URL nahi mila.');
  }
  return finalUrl;
}

const ServiceTile: React.FC<ServiceTileProps> = ({
  onClick,
  icon: Icon,
  iconClassName,
  trailing: Trailing,
  kicker,
  title,
  body,
  danger = false,
}) => (
  <RgbPanel
    tag="button"
    type="button"
    onClick={onClick}
    glow={false}
    className="group w-full cursor-pointer text-left transition duration-300 hover:-translate-y-0.5"
    surfaceClassName="flex h-full flex-col justify-between p-5"
  >
    <div className="flex items-start justify-between gap-4">
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] ${iconClassName}`}
      >
        <Icon className="h-6 w-6" />
      </div>
      <Trailing
        className={`h-5 w-5 transition group-hover:translate-x-0.5 ${
          danger ? 'text-red-400' : 'text-zinc-500 group-hover:text-white'
        }`}
      />
    </div>
    <div className="mt-5">
      <p className={`text-xs font-medium ${danger ? 'text-red-300' : 'text-zinc-500'}`}>
        {kicker}
      </p>
      <h3 className="mt-1 font-display text-lg font-bold text-white">{title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-zinc-400">{body}</p>
    </div>
  </RgbPanel>
);

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  user,
  onNavigate,
  activeRide,
  myLaundryOrders,
  captainProfile,
  openSosCount,
}) => {
  const firstName = user.name.split(' ')[0] || user.name;
  const activeOrdersCount = myLaundryOrders.filter(
    (o) => o.status !== 'Completed'
  ).length;

  // Top Trending Landscape Images state (view-only for users)
  const [trendingSlides, setTrendingSlides] = useState<TrendingBannerSlide[]>([]);
  const trendingRef = useRef<HTMLDivElement | null>(null);

  // Lost, Found & Sale state
  const [lostFoundItems, setLostFoundItems] = useState<LostFoundItem[]>([]);
  const [filterType, setFilterType] = useState<'all' | PostCategoryType>('all');
  const [selectedItem, setSelectedItem] = useState<LostFoundItem | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Create post modal state
  const [showPostModal, setShowPostModal] = useState(false);
  const [postType, setPostType] = useState<PostCategoryType>('lost');
  const [itemTitle, setItemTitle] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [isNegotiable, setIsNegotiable] = useState(true);
  const [contactPhone, setContactPhone] = useState(user.phone || '');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>('');
  const [submittingPost, setSubmittingPost] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  // Auto-slide + left swipe strip state for Lost/Found/Sale
  const stripRef = useRef<HTMLDivElement | null>(null);
  const pointerDownXRef = useRef<number | null>(null);
  const pointerDownScrollLeftRef = useRef<number>(0);
  const movedDuringDragRef = useRef<boolean>(false);
  const pausedRef = useRef<boolean>(false);

  useEffect(() => {
    const unsubTrending = subscribeNode<Record<string, TrendingBannerSlide>>(
      TRENDING_BANNER_PATH,
      (data) => {
        const list = recordMapToArray(data)
          .filter((s) => Boolean(s?.imageUrl))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setTrendingSlides(list);
      }
    );

    const unsubLostFound = subscribeNode<Record<string, LostFoundItem>>(
      LOST_AND_FOUND_PATH,
      (data) => {
        const list = recordMapToArray(data).sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        );
        setLostFoundItems(list);
      }
    );

    return () => {
      unsubTrending();
      unsubLostFound();
    };
  }, []);

  // Auto-slide for top Trending landscape image strip
  useEffect(() => {
    if (trendingSlides.length <= 1 || showPostModal || selectedItem) return;

    const timer = window.setInterval(() => {
      const el = trendingRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 4) return;
      const step = Math.max(260, el.clientWidth * 0.8);
      if (el.scrollLeft + step >= maxScroll) {
        el.scrollTo({left: 0, behavior: 'smooth'});
      } else {
        el.scrollBy({left: step, behavior: 'smooth'});
      }
    }, 3000);

    return () => window.clearInterval(timer);
  }, [trendingSlides.length, showPostModal, selectedItem]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview('');
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const filteredItems = useMemo(() => {
    if (filterType === 'all') return lostFoundItems;
    return lostFoundItems.filter((item) => item.type === filterType);
  }, [lostFoundItems, filterType]);

  // Continuous auto-slide left with wrap-around for Lost/Found/Sale
  useEffect(() => {
    if (filteredItems.length <= 1 || showPostModal || selectedItem) return;

    const timer = window.setInterval(() => {
      const el = stripRef.current;
      if (!el || pausedRef.current) return;

      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 4) return;

      if (el.scrollLeft + 260 >= maxScroll) {
        el.scrollTo({left: 0, behavior: 'smooth'});
      } else {
        el.scrollBy({left: 260, behavior: 'smooth'});
      }
    }, 2800);

    return () => window.clearInterval(timer);
  }, [filteredItems.length, showPostModal, selectedItem]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stripRef.current;
    if (!el) return;
    pausedRef.current = true;
    pointerDownXRef.current = e.clientX;
    pointerDownScrollLeftRef.current = el.scrollLeft;
    movedDuringDragRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stripRef.current;
    if (!el || pointerDownXRef.current === null) return;
    const dx = e.clientX - pointerDownXRef.current;
    if (Math.abs(dx) > 6) {
      movedDuringDragRef.current = true;
    }
    el.scrollLeft = pointerDownScrollLeftRef.current - dx * 1.15;
  };

  const handlePointerUp = () => {
    pointerDownXRef.current = null;
    window.setTimeout(() => {
      pausedRef.current = false;
    }, 1200);
  };

  const handleOpenPostModal = () => {
    setPostError(null);
    setPostType(filterType === 'all' ? 'lost' : filterType);
    setItemTitle('');
    setItemDescription('');
    setItemPrice('');
    setIsNegotiable(true);
    setContactPhone(user.phone || '');
    setImageFile(null);
    setShowPostModal(true);
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostError(null);

    const cleanTitle = itemTitle.trim();
    const cleanDesc = itemDescription.trim();
    const cleanPhone = contactPhone.trim();
    const parsedPrice = Number(itemPrice);

    if (!imageFile) {
      setPostError('Item ki photo select karo.');
      return;
    }
    if (!cleanTitle) {
      setPostError('Item ka naam likho.');
      return;
    }
    if (!cleanDesc) {
      setPostError('Item ki brief description likho.');
      return;
    }
    if (
      postType === 'sale' &&
      (!itemPrice.trim() || Number.isNaN(parsedPrice) || parsedPrice < 0)
    ) {
      setPostError('Sale item ke liye valid price (₹) likho.');
      return;
    }
    if (!cleanPhone) {
      setPostError('Contact number likho taaki log contact kar sakein.');
      return;
    }

    setSubmittingPost(true);
    try {
      const imageUrl = await uploadToCloudinary(imageFile, 'lost-and-found');
      const payload: Omit<LostFoundItem, 'id'> = {
        type: postType,
        title: cleanTitle,
        description: cleanDesc,
        ...(postType === 'sale'
          ? {
              price: Math.round(parsedPrice),
              negotiable: isNegotiable,
            }
          : {}),
        imageUrl,
        contactPhone: cleanPhone,
        postedByUid: user.uid,
        postedByName: user.name,
        createdAt: Date.now(),
      };

      await pushNode(LOST_AND_FOUND_PATH, payload);
      setShowPostModal(false);
    } catch (err) {
      setPostError(
        err instanceof Error ? err.message : 'Post publish nahi ho paayi.'
      );
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleDeletePost = async (item: LostFoundItem) => {
    await writeNode(`${LOST_AND_FOUND_PATH}/${item.id}`, null);
    if (selectedItem?.id === item.id) {
      setSelectedItem(null);
    }
  };

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const getBadgeStyle = (type: PostCategoryType) => {
    if (type === 'lost') {
      return 'border border-rose-400/40 bg-rose-500/80 text-white';
    }
    if (type === 'found') {
      return 'border border-emerald-400/40 bg-emerald-500/80 text-white';
    }
    return 'border border-amber-400/40 bg-amber-500/85 text-black';
  };

  return (
    <div className="space-y-6">
      {/* Top Trending Landscape Images Strip (view-only for users) */}
      {trendingSlides.length > 0 && (
        <section aria-label="Trending Updates">
          <RgbPanel surfaceClassName="p-2.5 sm:p-3">
            <div
              ref={trendingRef}
              className="flex snap-x snap-mandatory gap-3 overflow-x-auto select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {trendingSlides.map((slide) => (
                <div
                  key={slide.id}
                  className="relative aspect-video w-full max-w-[540px] shrink-0 snap-start overflow-hidden rounded-2xl border border-white/10 bg-black/70"
                >
                  <img
                    src={slide.imageUrl}
                    alt={slide.caption || 'Trending'}
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                  <span className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-black/75 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-white backdrop-blur-md">
                    <span aria-hidden="true">🔴</span>
                    <span>Trending</span>
                  </span>
                </div>
              ))}
            </div>
          </RgbPanel>
        </section>
      )}

      {/* Hero greeting & account summary */}
      <RgbPanel surfaceClassName="p-6 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Hello, {firstName}
            </h1>

            <p
              className={`${eyebrow} mt-1.5 flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2`}
            >
              <span className="lowercase">{user.email?.toLowerCase()}</span>
              <span className="hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span>{user.phone}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className="rgb-shell-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              <Car className="h-4 w-4" />
              <span>Book Ride</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('laundry')}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-2.5 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              <Shirt className="h-4 w-4" />
              <span>Laundry</span>
            </button>
          </div>
        </div>

        {/* Live context metrics */}
        <div className="mt-6 grid grid-cols-1 gap-3 border-t border-white/10 pt-5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('cabs')}
            className={`${cardSoft} flex cursor-pointer items-center justify-between px-4 py-3 text-left transition hover:border-sky-400/40 hover:bg-white/[0.06]`}
          >
            <div>
              <p className={eyebrow}>Active Ride</p>
              <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
                {activeRide
                  ? `${activeRide.status.toUpperCase()} · OTP ${activeRide.otp}`
                  : 'No active trip'}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-zinc-500" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('laundry')}
            className={`${cardSoft} flex cursor-pointer items-center justify-between px-4 py-3 text-left transition hover:border-sky-400/40 hover:bg-white/[0.06]`}
          >
            <div>
              <p className={eyebrow}>Laundry Orders</p>
              <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
                {activeOrdersCount} in progress · {myLaundryOrders.length} total
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-zinc-500" />
          </button>

          {user.role === 'captain' && captainProfile ? (
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className={`flex cursor-pointer items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
                captainProfile.canAcceptRides
                  ? 'border-emerald-400/30 bg-emerald-500/10 hover:bg-emerald-500/15'
                  : 'border-amber-400/30 bg-amber-500/10 hover:bg-amber-500/15'
              }`}
            >
              <div>
                <p className="text-xs font-medium text-zinc-400">Captain Commission Status</p>
                <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
                  {captainProfile.canAcceptRides
                    ? 'Unlocked · Ready for rides'
                    : `Locked · ${APP_CONFIG.currencySymbol}${captainProfile.pendingCommission} due`}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('cabs')}
              className={`${cardSoft} flex cursor-pointer items-center justify-between px-4 py-3 text-left transition hover:border-sky-400/40 hover:bg-white/[0.06]`}
            >
              <div>
                <p className={eyebrow}>Co-Rider Window</p>
                <p className="mt-0.5 text-sm font-bold text-white">Match rides within ±2 hours</p>
              </div>
              <Users className="h-4 w-4 text-sky-300" />
            </button>
          )}
        </div>
      </RgbPanel>

      {/* Lost, Found & Sale Auto-Sliding Left-Swipe Banner */}
      <section aria-label="Lost, Found and Campus Sale">
        <RgbPanel surfaceClassName="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/10 text-amber-300">
                <Search className="h-4 w-4" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-base font-bold text-white sm:text-lg">
                    Lost, Found &amp; Sale
                  </h2>
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Live Feed
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Campus Lost &amp; Found + Buy/Sell · Auto-sliding ON
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-xl border border-white/10 bg-black/50 p-0.5 text-xs">
                {(['all', 'lost', 'found', 'sale'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilterType(tab)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold capitalize transition ${
                      filterType === tab
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleOpenPostModal}
                className="rgb-shell-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Post Item</span>
              </button>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className={`mt-4 flex flex-col items-center justify-center p-6 text-center ${insetCard}`}>
              <p className="text-sm font-semibold text-zinc-200">
                No {filterType === 'all' ? 'items' : `${filterType} items`} found
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {filterType === 'sale'
                  ? 'Kuch bechna chahte ho (cycle, books, kettle, electronics)? Post Item par click karo!'
                  : 'Lost, Found ya Campus Sale ke liye koi item post karna ho toh yahan add karo!'}
              </p>
            </div>
          ) : (
            <div
              ref={stripRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onMouseEnter={() => {
                pausedRef.current = true;
              }}
              onMouseLeave={() => {
                pausedRef.current = false;
              }}
              className="mt-4 flex touch-pan-x snap-x snap-mandatory gap-3.5 overflow-x-auto pb-2 select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    if (!movedDuringDragRef.current) {
                      setSelectedItem(item);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedItem(item);
                    }
                  }}
                  className={`w-64 shrink-0 snap-start cursor-pointer overflow-hidden transition hover:border-sky-400/40 ${insetCard}`}
                >
                  <div className="relative h-36 w-full overflow-hidden bg-black/60">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                    <span
                      className={`absolute left-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-md ${getBadgeStyle(
                        item.type
                      )}`}
                    >
                      {item.type}
                    </span>

                    {item.type === 'sale' && typeof item.price === 'number' && (
                      <span className="absolute bottom-2 right-2 rounded-lg border border-amber-400/40 bg-black/80 px-2 py-0.5 font-mono text-xs font-bold text-amber-300 backdrop-blur-md">
                        {APP_CONFIG.currencySymbol}
                        {item.price}
                        {item.negotiable ? ' · Nego' : ''}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate font-display text-sm font-bold text-white">
                        {item.title}
                      </h3>
                    </div>
                    <p className="line-clamp-2 text-xs leading-relaxed text-zinc-400">
                      {item.description}
                    </p>
                    <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px]">
                      <span className="font-mono font-semibold text-sky-300">
                        {item.contactPhone}
                      </span>
                      <span className="font-semibold text-zinc-300">
                        {item.type === 'sale' ? 'Buy / Contact →' : 'Contact →'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </RgbPanel>
      </section>

      {/* Core service tiles */}
      <section aria-label="Campus Services">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-lg font-bold text-white">Campus Services</h2>
          <span className="text-xs text-zinc-500">Tap any service to open</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ServiceTile
            onClick={() => onNavigate('store')}
            icon={ShoppingBag}
            iconClassName="text-amber-300"
            trailing={ArrowUpRight}
            kicker="Daily Grocery needs"
            title="~AdiMart 🛒"
            body="Shop your daily essentials from variety of available products, delivered before 100mins!"
          />
          <ServiceTile
            onClick={() => onNavigate('laundry')}
            icon={Shirt}
            iconClassName="text-emerald-300"
            trailing={ChevronRight}
            kicker="Wash · Steam Iron · Dry Cleaning"
            title="Dry Clean & Laundry"
            body="Wash shoes, dry clean blankets / coats, and many more! (requires an advanced payment of Rs.10/item to avoid fake orders & will be compensated from final payment)"
          />
          <ServiceTile
            onClick={() => onNavigate('cabs')}
            icon={Car}
            iconClassName="text-sky-300"
            trailing={ChevronRight}
            kicker="book ride with college mates"
            title="Ride Booking"
            body="Book Autos, Bikes, or Cabs with OTP verification and split fares with your co-riders! (requires booking 1 day before the journey date)"
          />
          <ServiceTile
            onClick={() => onNavigate('ambulance')}
            icon={Ambulance}
            iconClassName="text-red-300"
            trailing={ChevronRight}
            danger
            kicker="Priority Medical Response · 24×7 Active"
            title="24×7 Emergency Ambulance"
            body="One-tap campus ambulance calling and instant SOS dispatch with live GPS coordinates."
          />
        </div>
      </section>

      {/* Admin CRM hub (admin only) */}
      {user.role === 'admin' && (
        <RgbPanel surfaceClassName="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-500/10 text-sky-300">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-sky-300">Admin CRM · Active Session</p>
              <h2 className="mt-0.5 font-display text-xl font-bold text-white">
                Campus Operations &amp; Management Console
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Manage laundry prices &amp; categories, fulfill orders, settle captain 5% commissions, and monitor{' '}
                <span className="font-semibold tabular-nums text-white">{openSosCount}</span> open SOS alerts.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="rgb-shell-btn inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <span>Open Admin CRM</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </RgbPanel>
      )}

      {/* Create Lost, Found & Sale Post Modal */}
      {showPostModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <RgbPanel
            tag="form"
            onSubmit={handleCreatePost}
            className="w-full max-w-md"
            surfaceClassName="max-h-[90vh] space-y-4 overflow-y-auto p-5 sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className={eyebrow}>Lost, Found &amp; Sale</p>
                <h3 className="mt-0.5 font-display text-lg font-bold text-white">
                  {postType === 'sale'
                    ? 'List Item for Sale'
                    : 'Post Lost or Found Item'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="cursor-pointer rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {postError && (
              <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-200">
                {postError}
              </div>
            )}

            <div>
              <label className={labelCls}>Category</label>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setPostType('lost')}
                  className={`h-10 cursor-pointer rounded-xl border text-xs font-bold uppercase tracking-wider transition ${
                    postType === 'lost'
                      ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                      : 'border-white/10 bg-black/40 text-zinc-400 hover:text-white'
                  }`}
                >
                  Lost
                </button>
                <button
                  type="button"
                  onClick={() => setPostType('found')}
                  className={`h-10 cursor-pointer rounded-xl border text-xs font-bold uppercase tracking-wider transition ${
                    postType === 'found'
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-black/40 text-zinc-400 hover:text-white'
                  }`}
                >
                  Found
                </button>
                <button
                  type="button"
                  onClick={() => setPostType('sale')}
                  className={`h-10 cursor-pointer rounded-xl border text-xs font-bold uppercase tracking-wider transition ${
                    postType === 'sale'
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                      : 'border-white/10 bg-black/40 text-zinc-400 hover:text-white'
                  }`}
                >
                  Sale
                </button>
              </div>
            </div>

            <div>
              <label className={labelCls}>Photo</label>
              <label
                className={`mt-1.5 flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-white/20 bg-black/40 p-3 text-center transition hover:border-sky-400/50`}
              >
                {imagePreview ? (
                  <img
                    src={imagePreview}
                    alt="Preview"
                    className="h-36 w-full rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 py-4 text-zinc-400">
                    <ImagePlus className="h-6 w-6 text-sky-300" />
                    <span className="text-xs font-semibold text-zinc-200">
                      Tap to upload item photo
                    </span>
                    <span className="text-[11px] text-zinc-500">JPG, PNG, WEBP</span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div>
              <label className={labelCls}>Item Name</label>
              <input
                type="text"
                required
                value={itemTitle}
                onChange={(e) => setItemTitle(e.target.value)}
                placeholder={
                  postType === 'sale'
                    ? 'e.g. Hero Cycle / Scientific Calculator / Kettle'
                    : 'e.g. Black AirPods / ID Card / Water Bottle'
                }
                className={`mt-1.5 ${fieldCls}`}
              />
            </div>

            {postType === 'sale' && (
              <div className="space-y-2.5 rounded-xl border border-amber-400/20 bg-amber-500/[0.05] p-3">
                <div>
                  <label className={labelCls}>
                    Expected Price ({APP_CONFIG.currencySymbol})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    required
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    placeholder="e.g. 1500"
                    className={`mt-1.5 font-mono ${fieldCls}`}
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-2 pt-1 text-xs font-medium text-zinc-200">
                  <span className="flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-amber-300" />
                    Price Negotiable
                  </span>
                  <input
                    type="checkbox"
                    checked={isNegotiable}
                    onChange={(e) => setIsNegotiable(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                </label>
              </div>
            )}

            <div>
              <label className={labelCls}>Description</label>
              <textarea
                rows={2}
                required
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                placeholder={
                  postType === 'sale'
                    ? 'Condition, kitna purana hai, hostel pickup details etc.'
                    : 'Kahan mila ya khoya, color/mark etc.'
                }
                className={`mt-1.5 ${fieldCls}`}
              />
            </div>

            <div>
              <label className={labelCls}>Contact Number</label>
              <input
                type="tel"
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Apna phone number likhein"
                className={`mt-1.5 font-mono ${fieldCls}`}
              />
            </div>

            <button
              type="submit"
              disabled={submittingPost}
              className="rgb-shell-btn flex h-11 w-full cursor-pointer items-center justify-center rounded-xl text-sm font-bold disabled:opacity-50"
            >
              {submittingPost
                ? 'Uploading & Posting...'
                : postType === 'sale'
                  ? 'Publish Sale Listing'
                  : 'Publish Post'}
            </button>
          </RgbPanel>
        </div>
      )}

      {/* Item Detail & Contact Modal (Full Uncropped Image View) */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <RgbPanel
            className="w-full max-w-lg"
            surfaceClassName="max-h-[92vh] space-y-4 overflow-y-auto p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      selectedItem.type === 'lost'
                        ? 'border border-rose-400/40 bg-rose-500/20 text-rose-200'
                        : selectedItem.type === 'found'
                          ? 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                          : 'border border-amber-400/40 bg-amber-500/20 text-amber-200'
                    }`}
                  >
                    {selectedItem.type}
                  </span>

                  {selectedItem.type === 'sale' &&
                    typeof selectedItem.price === 'number' && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-200">
                        {APP_CONFIG.currencySymbol}
                        {selectedItem.price}
                        <span className="font-sans text-[10px] font-semibold text-amber-300/90">
                          · {selectedItem.negotiable ? 'Negotiable' : 'Fixed Price'}
                        </span>
                      </span>
                    )}
                </div>

                <h3 className="mt-1.5 font-display text-lg font-bold text-white">
                  {selectedItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="cursor-pointer rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex max-h-[60vh] w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/80">
              <img
                src={selectedItem.imageUrl}
                alt={selectedItem.title}
                className="max-h-[60vh] w-full object-contain"
              />
            </div>

            <p className="text-sm leading-relaxed text-zinc-300">
              {selectedItem.description}
            </p>

            <div className={`flex items-center justify-between px-4 py-3 ${insetCard}`}>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  {selectedItem.type === 'sale' ? 'Seller' : 'Contact'} ({selectedItem.postedByName})
                </p>
                <p className="font-mono text-sm font-bold text-white">
                  {selectedItem.contactPhone}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleCopyPhone(selectedItem.contactPhone)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                {copiedPhone ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <a
                href={`tel:${selectedItem.contactPhone}`}
                className="rgb-shell-btn flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-bold"
              >
                <Phone className="h-4 w-4" />
                <span>Call {selectedItem.contactPhone}</span>
              </a>

              {(selectedItem.postedByUid === user.uid || user.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => handleDeletePost(selectedItem)}
                  className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </RgbPanel>
        </div>
      )}
    </div>
  );
};
