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

  // Checkout fields (Hostel Name & Note only)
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
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Campus Laundry & Dry Cleaning · Live Rates
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900">
            Dry Clean & Laundry
          </h1>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:w-72">
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer ${
              activeTab === 'catalog'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className="h-4 w-4" />
            <span>Services</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            <span>My Orders ({orders.length})</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{feedback}</span>
        </div>
      )}

      {activeTab === 'catalog' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Category Tabs & Product Cards */}
          <div className="space-y-5 lg:col-span-7">
            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Loading categories...
              </div>
            ) : categoryTabs.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No categories set yet. Add categories and products from Admin CRM.
              </div>
            ) : (
              <>
                {/* Category Tabs */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {categoryTabs.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[42px] rounded-xl px-4 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Selected Category Card Container */}
                <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h2 className="font-display text-base font-bold text-slate-900">
                      {selectedCategory}
                    </h2>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                      {activeCategoryItems.length}{' '}
                      {activeCategoryItems.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  {activeCategoryItems.length === 0 ? (
                    <div className="rounded-2xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                      No products added under "{selectedCategory}" yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {activeCategoryItems.map((item) => {
                        const qty = quantities[item.id] || 0;
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-blue-300 hover:bg-white"
                          >
                            <div>
                              <p className="text-sm font-semibold text-slate-900">
                                {item.name}
                              </p>
                              <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
                                {APP_CONFIG.currencySymbol}
                                {item.price}
                                <span className="ml-1 font-sans text-xs font-normal text-slate-500">
                                  / {item.unitLabel}
                                </span>
                              </p>
                            </div>

                            <div className="flex items-center justify-end">
                              {qty > 0 ? (
                                <div className="flex items-center rounded-xl border border-blue-200 bg-blue-50">
                                  <button
                                    type="button"
                                    onClick={() => updateQty(item.id, -1)}
                                    className="flex h-9 w-9 items-center justify-center text-blue-800 hover:bg-blue-100 rounded-l-xl cursor-pointer"
                                    aria-label={`Remove ${item.name}`}
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="w-7 text-center font-mono text-xs font-bold text-blue-900 tabular-nums">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updateQty(item.id, 1)}
                                    className="flex h-9 w-9 items-center justify-center text-blue-800 hover:bg-blue-100 rounded-r-xl cursor-pointer"
                                    aria-label={`Add ${item.name}`}
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => updateQty(item.id, 1)}
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-blue-600 hover:text-blue-700 cursor-pointer"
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
                </section>
              </>
            )}
          </div>

          {/* Right: Pickup Bag & Booking Checkout */}
          <aside className="lg:col-span-5">
            <form
              onSubmit={handleBookLaundry}
              className="sticky top-20 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Pickup Bag
                  </h2>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {totalCount} {totalCount === 1 ? 'item' : 'items'} selected
                  </p>
                </div>
                <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {APP_CONFIG.currencySymbol}
                  {cartTotal}
                </p>
              </div>

              {cartItems.length === 0 ? (
                <div className="rounded-2xl bg-slate-50 p-5 text-center text-xs text-slate-500">
                  Select a category tab and add products to schedule a pickup.
                </div>
              ) : (
                <ul className="space-y-2.5 text-sm">
                  {cartItems.map((ci) => (
                    <li
                      key={ci.serviceId}
                      className="flex items-center justify-between gap-3 text-slate-700"
                    >
                      <span className="truncate">
                        {ci.quantity}× {ci.name}
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                        {APP_CONFIG.currencySymbol}
                        {ci.quantity * ci.unitPrice}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Hostel Name
                  </label>
                  <input
                    type="text"
                    required
                    value={hostel}
                    onChange={(e) => setHostel(e.target.value)}
                    placeholder="Type your hostel name..."
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Note
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add a note for pickup..."
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={cartItems.length === 0 || submitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  {submitting
                    ? 'Booking Pickup...'
                    : `Confirm Pickup · ${APP_CONFIG.currencySymbol}${cartTotal}`}
                </span>
              </button>
            </form>
          </aside>
        </div>
      ) : (
        /* My Orders Tracking Tab */
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No laundry orders yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Switch to Services to schedule your first hostel laundry pickup.
              </p>
            </div>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-500 tabular-nums">
                      Order #{order.id.slice(-6).toUpperCase()} ·{' '}
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                    <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                      {order.hostel}
                    </h3>
                    {order.notes && (
                      <p className="mt-0.5 text-xs text-slate-600">
                        Note: {order.notes}
                      </p>
                    )}
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                      {APP_CONFIG.currencySymbol}
                      {order.totalAmount}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-blue-700">
                      Status: {order.status}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  {order.items.map((it) => (
                    <span key={it.serviceId}>
                      {it.quantity}× {it.name}
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
