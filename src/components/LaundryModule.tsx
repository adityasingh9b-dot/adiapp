import React, {useEffect, useMemo, useState} from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import {APP_CONFIG, RTDB_PATHS} from '../config/appConfig';
import {pushNode, recordMapToArray, subscribeNode} from '../services/rtdbService';
import type {
  LaundryCartItem,
  LaundryOrder,
  LaundryServiceItem,
  UserProfile,
} from '../types';
import {RgbPanel, cardSoft, eyebrow, fieldCls, labelCls, segCls} from './RgbUi';

interface LaundryModuleProps {
  user: UserProfile;
}

interface LaundryCategoryRecord {
  id: string;
  name: string;
}

export const LaundryModule: React.FC<LaundryModuleProps> = ({user}) => {
  const [adminCategories, setAdminCategories] = useState<string[]>([]);
  const [services, setServices] = useState<LaundryServiceItem[]>([]);
  const [orders, setOrders] = useState<LaundryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'catalog' | 'orders'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  // Checkout fields (hostel name & note only)
  const [hostel, setHostel] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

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

    const unsubOrders = subscribeNode<Record<string, LaundryOrder>>(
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

    setSubmitting(true);
    setFeedback(null);
    try {
      const now = Date.now();
      const orderPayload: Omit<LaundryOrder, 'id'> = {
        userId: user.uid,
        userName: user.name,
        userPhone: user.phone,
        userEmail: user.email,
        hostel: cleanHostel,
        notes: notes.trim(),
        items: cartItems,
        totalAmount: cartTotal,
        status: 'Received',
        createdAt: now,
        updatedAt: now,
      };
      await pushNode(RTDB_PATHS.laundryOrders, orderPayload);
      setQuantities({});
      setHostel('');
      setNotes('');
      setActiveTab('orders');
      setFeedback('Laundry pickup booked and synced.');
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Unable to place laundry order.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 [color-scheme:dark]">
      {/* Header & mode switcher */}
      <RgbPanel
        glow={false}
        surfaceClassName="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <p className={eyebrow}>Campus Laundry & Dry Cleaning · Live Rates</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-white">
            Dry Clean & Laundry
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
                      No products added under "{selectedCategory}" yet.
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
                  className="rgb-shell-btn flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {submitting
                      ? 'Booking Pickup...'
                      : `Confirm Pickup · ${APP_CONFIG.currencySymbol}${cartTotal}`}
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
            orders.map((order) => (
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
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="font-mono text-lg font-bold text-white tabular-nums">
                      {APP_CONFIG.currencySymbol}
                      {order.totalAmount}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-sky-300">
                      Status: {order.status}
                    </p>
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
            ))
          )}
        </div>
      )}
    </div>
  );
};
