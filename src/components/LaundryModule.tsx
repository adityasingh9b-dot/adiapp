import React, {useEffect, useMemo, useState} from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import {APP_CONFIG, RTDB_PATHS} from '../config/appConfig';
import {
  patchNode,
  pushNode,
  recordMapToArray,
  subscribeNode,
} from '../services/rtdbService';
import type {
  LaundryCartItem,
  LaundryOrder,
  LaundryServiceItem,
  UserProfile,
} from '../types';
import {RgbPanel, cardSoft, fieldCls, insetCard, labelCls, segCls} from './RgbUi';

const ADVANCE_PER_ITEM = 10;
const COMMISSION_UPI_ID = 'acpedwardlivingston-1@okhdfcbank';
const COMMISSION_QR_PATH = '/qr.jpeg';

type LaundryPaymentStatus = 'awaiting_paid_click' | 'pending_approval' | 'approved';

interface ExtendedLaundryOrder extends LaundryOrder {
  advanceAmount?: number;
  advancePerItem?: number;
  paymentStatus?: LaundryPaymentStatus;
  paidClickedAt?: number;
}

interface LaundryModuleProps {
  user: UserProfile;
}

interface LaundryCategoryRecord {
  id: string;
  name: string;
}

async function notifyTelegramLaundryBooked(
  order: Omit<ExtendedLaundryOrder, 'id'>,
  orderId: string
): Promise<void> {
  const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const advanceAmt = order.advanceAmount ?? itemCount * ADVANCE_PER_ITEM;
  const remainingTotal = Math.max(0, (order.totalAmount || 0) - advanceAmt);
  const itemsLine = order.items
    .map((i) => `${i.quantity}x ${i.name} (${i.category})`)
    .join(', ');

  const message = [
    `🧺 *New Laundry Order (#${orderId.slice(-6).toUpperCase()})*`,
    `Customer Name: ${order.userName}`,
    `Phone: ${order.userPhone}`,
    `IIT Ropar, Hostel: ${order.hostel}`,
    `Items: ${itemsLine}`,
    `Total: ${APP_CONFIG.currencySymbol}${remainingTotal}`,
    `Note: ${order.notes || ''}`,
  ].join('\n\n\n');

  try {
    const res = await fetch('/api/notify-laundry', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({text: message}),
    });
    if (!res.ok) {
      console.warn('Telegram laundry alert failed:', await res.text());
    }
  } catch (err) {
    console.error('Failed to send Telegram laundry alert:', err);
  }
}

export const LaundryModule: React.FC<LaundryModuleProps> = ({user}) => {
  const [adminCategories, setAdminCategories] = useState<string[]>([]);
  const [services, setServices] = useState<LaundryServiceItem[]>([]);
  const [orders, setOrders] = useState<ExtendedLaundryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'catalog' | 'orders'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  // Checkout fields (hostel name & note only)
  const [hostel, setHostel] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Active order ID whose QR is currently open (can be closed anytime by user)
  const [activeQrOrderId, setActiveQrOrderId] = useState<string | null>(null);

  useEffect(() => {
    const unsubCategories = subscribeNode<Record<string, LaundryCategoryRecord>>(
      RTDB_PATHS.laundryCategories,
      (data) => {
        const list = recordMapToArray(data)
          .map((c) => c?.name?.trim())
          .filter((name): name is string => Boolean(name));
        setAdminCategories(Array.from(new Set(list)));
      }
    );

    const unsubServices = subscribeNode<Record<string, LaundryServiceItem>>(
      RTDB_PATHS.laundryServices,
      (data) => {
        const list = recordMapToArray(data).filter((s) => s.available !== false);
        setServices(list);
        setLoading(false);
      }
    );

    const unsubOrders = subscribeNode<Record<string, ExtendedLaundryOrder>>(
      RTDB_PATHS.laundryOrders,
      (data) => {
        const all = recordMapToArray(data)
          .filter((o) => o.userId === user.uid)
          .sort((a, b) => b.createdAt - a.createdAt);
        setOrders(all);
      }
    );

    return () => {
      unsubCategories();
      unsubServices();
      unsubOrders();
    };
  }, [user.uid]);

  const activeQrOrder = useMemo(() => {
    if (!activeQrOrderId) return null;
    const found = orders.find((o) => o.id === activeQrOrderId) || null;
    if (!found) return null;
    if (found.paymentStatus === 'approved') return null;
    return found;
  }, [orders, activeQrOrderId]);

  useEffect(() => {
    if (activeQrOrderId && !activeQrOrder) {
      setActiveQrOrderId(null);
    }
  }, [activeQrOrderId, activeQrOrder]);

  // Only show categories explicitly set in Admin CRM
  const categoryTabs = useMemo(() => {
    if (adminCategories.length > 0) return adminCategories;
    const fromItems = Array.from(
      new Set(services.map((s) => s.category?.trim()).filter(Boolean))
    );
    return fromItems;
  }, [adminCategories, services]);

  useEffect(() => {
    if (categoryTabs.length === 0) {
      setSelectedCategory('');
      return;
    }
    if (!categoryTabs.includes(selectedCategory)) {
      setSelectedCategory(categoryTabs[0]);
    }
  }, [categoryTabs, selectedCategory]);

  const activeCategoryItems = useMemo(() => {
    if (!selectedCategory) return [];
    return services.filter(
      (s) => (s.category || '').trim().toLowerCase() === selectedCategory.toLowerCase()
    );
  }, [services, selectedCategory]);

  const cartItems: LaundryCartItem[] = useMemo(() => {
    return services
      .filter((s) => (quantities[s.id] || 0) > 0)
      .map((s) => ({
        serviceId: s.id,
        name: s.name,
        category: s.category,
        unitLabel: s.unitLabel,
        unitPrice: s.price,
        quantity: quantities[s.id],
      }));
  }, [services, quantities]);

  const cartTotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cartItems]
  );

  const totalCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const advanceDue = totalCount * ADVANCE_PER_ITEM;

  const updateQty = (id: string, delta: number) => {
    setFeedback(null);
    setQuantities((prev) => {
      const next = Math.max(0, (prev[id] || 0) + delta);
      if (next === 0) {
        const copy = {...prev};
        delete copy[id];
        return copy;
      }
      return {...prev, [id]: next};
    });
  };

  const handleBookLaundry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartItems.length === 0) return;

    const cleanHostel = hostel.trim();
    if (!cleanHostel) {
      setFeedback('Please enter your hostel name.');
      return;
    }

    const computedAdvance = totalCount * ADVANCE_PER_ITEM;
    setSubmitting(true);
    setFeedback(null);
    try {
      const now = Date.now();
      const orderPayload: Omit<ExtendedLaundryOrder, 'id'> = {
        userId: user.uid,
        userName: user.name,
        userPhone: user.phone,
        userEmail: user.email,
        hostel: cleanHostel,
        notes: notes.trim(),
        items: cartItems,
        totalAmount: cartTotal,
        advanceAmount: computedAdvance,
        advancePerItem: ADVANCE_PER_ITEM,
        paymentStatus: 'awaiting_paid_click',
        status: 'Received',
        createdAt: now,
        updatedAt: now,
      };
      const createdId = await pushNode(RTDB_PATHS.laundryOrders, orderPayload);
      void notifyTelegramLaundryBooked(orderPayload, createdId);
      setQuantities({});
      setHostel('');
      setNotes('');
      setActiveQrOrderId(createdId);
      setFeedback(
        `Scan QR to pay ${APP_CONFIG.currencySymbol}${computedAdvance} advance (${totalCount} items × ${APP_CONFIG.currencySymbol}${ADVANCE_PER_ITEM}) and tap "I Have Paid".`
      );
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Unable to place laundry order.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmUserPaid = async (order: ExtendedLaundryOrder) => {
    if (markingPaid) return;
    setMarkingPaid(true);
    try {
      const now = Date.now();
      await patchNode(`${RTDB_PATHS.laundryOrders}/${order.id}`, {
        paymentStatus: 'pending_approval',
        paidClickedAt: now,
        updatedAt: now,
      });
      setActiveQrOrderId(order.id);
      setFeedback(
        'Order placed! Aap QR hide karke app mein baaki kaam bhi kar sakte hain; My Orders se Pay Now dabakar QR dubara khol sakte hain.'
      );
    } finally {
      setMarkingPaid(false);
    }
  };

  const qrAdvanceAmount = activeQrOrder
    ? activeQrOrder.advanceAmount ??
      activeQrOrder.items.reduce((sum, i) => sum + i.quantity, 0) * ADVANCE_PER_ITEM
    : advanceDue;

  const qrItemCount = activeQrOrder
    ? activeQrOrder.items.reduce((sum, i) => sum + i.quantity, 0)
    : totalCount;

  const isPaidPendingApproval = activeQrOrder?.paymentStatus === 'pending_approval';

  return (
    <div className="space-y-6 [color-scheme:dark]">
      {/* QR Payment Modal — dismissible anytime so user can use other app features */}
      {activeQrOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <RgbPanel
            className="w-full max-w-md"
            surfaceClassName="max-h-[92vh] space-y-4 overflow-y-auto p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">
                  {isPaidPendingApproval
                    ? 'Order Placed · Waiting for Admin Approval'
                    : `Advance Payment · ${APP_CONFIG.currencySymbol}${ADVANCE_PER_ITEM} / Item`}
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-white">
                  {isPaidPendingApproval
                    ? 'Payment Marked · Approval Pending'
                    : 'Scan QR to Pay Advance'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  {isPaidPendingApproval
                    ? 'Aapka order place ho chuka hai. Aap QR hide karke app mein baaki kaam bhi kar sakte hain; admin approval tak My Orders se Pay Now se QR khul sakta hai.'
                    : `Order pickup will be done after advance payment! It'll be compensated from your final bill during drop off.`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveQrOrderId(null)}
                className="cursor-pointer rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                aria-label="Close QR"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className={`space-y-2 px-4 py-3 text-xs ${insetCard}`}>
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Advance Due ({qrItemCount} items)</span>
                <span className="font-mono text-xl font-bold text-emerald-300 tabular-nums">
                  {APP_CONFIG.currencySymbol}
                  {qrAdvanceAmount}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[11px] text-zinc-400">
                <span>Order Total: {APP_CONFIG.currencySymbol}{activeQrOrder.totalAmount}</span>
                <span>Compensated in final bill</span>
              </div>
            </div>

            <div className="flex flex-col items-center space-y-2 rounded-2xl bg-white p-4 text-slate-900">
              <img
                src={COMMISSION_QR_PATH}
                alt="Laundry Advance Payment QR"
                className="h-48 w-48 rounded-xl object-contain"
              />
              <p className="break-all text-center font-mono text-xs font-semibold text-slate-700">
                UPI ID: {COMMISSION_UPI_ID}
              </p>
            </div>

            {isPaidPendingApproval ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-200">
                  <Clock className="h-4 w-4 shrink-0 text-amber-300" />
                  <span>
                    &ldquo;I Have Paid&rdquo; marked. Admin approval ke baad order confirm ho jayega.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveQrOrderId(null)}
                  className="flex h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/15"
                >
                  Hide QR &amp; Continue in App
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setActiveQrOrderId(null)}
                  className="flex h-12 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-bold text-zinc-200 transition hover:bg-white/10 sm:w-auto"
                >
                  Hide QR
                </button>
                <button
                  type="button"
                  disabled={markingPaid}
                  onClick={() => handleConfirmUserPaid(activeQrOrder)}
                  className="rgb-shell-btn flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {markingPaid
                      ? 'Placing Order...'
                      : `I Have Paid ${APP_CONFIG.currencySymbol}${qrAdvanceAmount}`}
                  </span>
                </button>
              </div>
            )}
          </RgbPanel>
        </div>
      )}

      {/* Header & mode switcher */}
      <RgbPanel
        glow={false}
        surfaceClassName="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            Dry Clean &amp; Laundry
          </h1>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/60 p-1 sm:w-72">
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={segCls(activeTab === 'catalog')}
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Services</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={segCls(activeTab === 'orders')}
          >
            <ClipboardList className="h-4 w-4" />
            <span>My Orders ({orders.length})</span>
          </button>
        </div>
      </RgbPanel>

      {feedback && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {activeTab === 'catalog' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: category tabs & product cards */}
          <div className="space-y-5 lg:col-span-7">
            {loading ? (
              <div className={`${cardSoft} p-8 text-center text-sm text-zinc-500`}>
                Loading categories...
              </div>
            ) : categoryTabs.length === 0 ? (
              <div className={`${cardSoft} p-8 text-center text-sm text-zinc-500`}>
                No categories set yet. Add categories and products from Admin CRM.
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {categoryTabs.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={
                        selectedCategory === cat
                          ? 'rgb-shell-btn min-h-[42px] shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold'
                          : 'min-h-[42px] shrink-0 cursor-pointer whitespace-nowrap rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-white/[0.07]'
                      }
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <RgbPanel glow={false} surfaceClassName="space-y-4 p-5">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <h2 className="font-display text-base font-bold text-white">
                      {selectedCategory}
                    </h2>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-xs font-semibold text-zinc-300 tabular-nums">
                      {activeCategoryItems.length}{' '}
                      {activeCategoryItems.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  {activeCategoryItems.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-black/40 p-6 text-center text-xs text-zinc-500">
                      No products added under &ldquo;{selectedCategory}&rdquo; yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {activeCategoryItems.map((item) => {
                        const qty = quantities[item.id] || 0;
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-black/40 p-4 transition hover:border-sky-400/40 hover:bg-white/[0.04]"
                          >
                            <div>
                              <p className="text-sm font-semibold text-white">{item.name}</p>
                              <p className="mt-1 font-mono text-sm font-bold text-sky-300 tabular-nums">
                                {APP_CONFIG.currencySymbol}
                                {item.price}
                                <span className="ml-1 font-sans text-xs font-normal text-zinc-500">
                                  / {item.unitLabel}
                                </span>
                              </p>
                            </div>

                            <div className="flex items-center justify-end">
                              {qty > 0 ? (
                                <div className="flex items-center rounded-xl border border-sky-400/40 bg-sky-500/10">
                                  <button
                                    type="button"
                                    onClick={() => updateQty(item.id, -1)}
                                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-l-xl text-sky-200 transition hover:bg-sky-500/20"
                                    aria-label={`Remove ${item.name}`}
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="w-7 text-center font-mono text-xs font-bold text-white tabular-nums">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updateQty(item.id, 1)}
                                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-r-xl text-sky-200 transition hover:bg-sky-500/20"
                                    aria-label={`Add ${item.name}`}
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => updateQty(item.id, 1)}
                                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-sky-400/50 hover:text-sky-200"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                  <span>Add</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </RgbPanel>
              </>
            )}
          </div>

          {/* Right: pickup bag & checkout */}
          <aside className="lg:col-span-5">
            <div className="sticky top-20">
              <RgbPanel
                tag="form"
                onSubmit={handleBookLaundry}
                surfaceClassName="space-y-5 p-6"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">Pickup Bag</h2>
                    <p className="text-xs text-zinc-500 tabular-nums">
                      {totalCount} {totalCount === 1 ? 'item' : 'items'} selected
                    </p>
                  </div>
                  <p className="font-mono text-xl font-bold text-white tabular-nums">
                    {APP_CONFIG.currencySymbol}
                    {cartTotal}
                  </p>
                </div>

                {cartItems.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/40 p-5 text-center text-xs text-zinc-500">
                    Select a category tab and add products to schedule a pickup.
                  </div>
                ) : (
                  <ul className="space-y-2.5 text-sm">
                    {cartItems.map((ci) => (
                      <li
                        key={ci.serviceId}
                        className="flex items-center justify-between gap-3 text-zinc-300"
                      >
                        <span className="truncate">
                          {ci.quantity}× {ci.name}
                        </span>
                        <span className="shrink-0 font-mono text-xs font-semibold text-white tabular-nums">
                          {APP_CONFIG.currencySymbol}
                          {ci.quantity * ci.unitPrice}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {totalCount > 0 && (
                  <div className={`space-y-1 px-4 py-3 text-xs ${insetCard}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">
                        Advance Payment Amount:
                      </span>
                      <span className="font-mono font-bold text-emerald-300 tabular-nums">
                        {APP_CONFIG.currencySymbol}
                        {advanceDue}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      To be paid before order pickup, for confirming your order! It&apos;ll be compensated from your final bill during drop off.
                    </p>
                  </div>
                )}

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div>
                    <label className={labelCls}>Hostel Name</label>
                    <input
                      type="text"
                      required
                      value={hostel}
                      onChange={(e) => setHostel(e.target.value)}
                      placeholder="Type your hostel name..."
                      className={`mt-1.5 ${fieldCls}`}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Note</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Add a note for pickup..."
                      className={`mt-1.5 ${fieldCls}`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={cartItems.length === 0 || submitting}
                  className="rgb-shell-btn flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {submitting
                      ? 'Generating QR...'
                      : `Place Order · Pay ${APP_CONFIG.currencySymbol}${advanceDue} Advance`}
                  </span>
                </button>
              </RgbPanel>
            </div>
          </aside>
        </div>
      ) : (
        /* My orders tracking */
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className={`${cardSoft} p-10 text-center`}>
              <p className="text-sm font-semibold text-zinc-200">No laundry orders yet</p>
              <p className="mt-1 text-xs text-zinc-500">
                Switch to Services to schedule your first hostel laundry pickup.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const orderItemsCount = order.items.reduce(
                (sum, it) => sum + it.quantity,
                0
              );
              const advAmt =
                order.advanceAmount ?? orderItemsCount * ADVANCE_PER_ITEM;
              const isApproved = order.paymentStatus === 'approved';

              return (
                <RgbPanel key={order.id} glow={false} surfaceClassName="p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-xs font-medium text-zinc-500 tabular-nums">
                        Order #{order.id.slice(-6).toUpperCase()} ·{' '}
                        {new Date(order.createdAt).toLocaleString()}
                      </p>
                      <h3 className="mt-1 font-display text-base font-bold text-white">
                        {order.hostel}
                      </h3>
                      {order.notes && (
                        <p className="mt-0.5 text-xs text-zinc-400">Note: {order.notes}</p>
                      )}
                      <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                        Pay in Advance:
                        <strong className="text-emerald-300">
                          {APP_CONFIG.currencySymbol}
                          {advAmt}
                        </strong>{' '}
                        ·{' '}
                        <span className={isApproved ? 'text-emerald-300' : 'text-amber-300'}>
                          {isApproved
                            ? 'Payment Approved'
                            : 'will be adjusted in final bill'}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <p className="font-mono text-lg font-bold text-white tabular-nums">
                        {APP_CONFIG.currencySymbol}
                        {order.totalAmount}
                      </p>
                      <p className="text-xs font-semibold text-sky-300">
                        Status: {order.status}
                      </p>

                      {!isApproved && (
                        <button
                          type="button"
                          onClick={() => setActiveQrOrderId(order.id)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          <span>Pay Now</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/10 pt-3 text-xs text-zinc-400">
                    {order.items.map((it) => (
                      <span key={it.serviceId}>
                        {it.quantity}× {it.name}
                      </span>
                    ))}
                  </div>
                </RgbPanel>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
