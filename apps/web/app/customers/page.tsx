"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { ApiError, customersApi } from "@/lib/api";
import { formatPaiseToInr } from "@/lib/currency";
import {
  formatDateTime,
  ORDER_STATUS_BADGE_STYLES,
  ORDER_STATUS_LABELS,
} from "@/lib/orders";
import { MANAGEMENT_ROLES } from "@/lib/roles";
import type {
  Customer,
  CustomerAddress,
  CustomerDetail,
} from "@/lib/types";

function formatAddress(address?: CustomerAddress): string {
  if (!address) return "—";
  return [address.line1, address.line2, address.city, address.state, address.postalCode]
    .filter(Boolean)
    .join(", ");
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<CustomerDetail | null>(
    null
  );
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [stateValue, setStateValue] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [landmark, setLandmark] = useState("");

  const loadCustomers = useCallback(async (query: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await customersApi.list(query);
      setCustomers(list);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load customers."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCustomers(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, loadCustomers]);

  function resetCreateForm() {
    setName("");
    setPhone("");
    setLine1("");
    setLine2("");
    setCity("");
    setStateValue("");
    setPostalCode("");
    setLandmark("");
    setFormError(null);
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedName || !trimmedPhone) {
      setFormError("Customer name and phone number are required.");
      return;
    }

    const hasAddressInput = Boolean(
      line1.trim() || line2.trim() || city.trim() || stateValue.trim() || postalCode.trim() || landmark.trim()
    );

    if (hasAddressInput && (!line1.trim() || !city.trim())) {
      setFormError("Address line 1 and city are required when adding an address.");
      return;
    }

    setIsSubmitting(true);
    try {
      await customersApi.create({
        name: trimmedName,
        phone: trimmedPhone,
        address: hasAddressInput
          ? {
              line1: line1.trim(),
              line2: line2.trim() || undefined,
              city: city.trim(),
              state: stateValue.trim() || undefined,
              postalCode: postalCode.trim() || undefined,
              landmark: landmark.trim() || undefined,
            }
          : undefined,
      });
      setCreateOpen(false);
      resetCreateForm();
      await loadCustomers(search);
    } catch (err) {
      setFormError(getErrorMessage(err, "Failed to create customer."));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSelectCustomer(customerId: string) {
    setIsDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const detail = await customersApi.getById(customerId);
      setSelectedDetail(detail);
    } catch (err) {
      setDetailError(getErrorMessage(err, "Unable to load customer details."));
    } finally {
      setIsDetailLoading(false);
    }
  }

  return (
    <AppShell
      title="Customers"
      subtitle="Customer directory, profiles, and linked order history"
      allowedRoles={MANAGEMENT_ROLES}
    >
      <div className="space-y-5">
        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by customer name or phone..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              resetCreateForm();
              setCreateOpen(true);
            }}
            className="inline-flex items-center justify-center rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-amber-700 transition-colors"
          >
            + Add Customer
          </button>
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        ) : null}

        {/* Table + Detail split */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          <section className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">City / Address</th>
                    <th className="px-4 py-3">Added</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        Loading customers...
                      </td>
                    </tr>
                  ) : customers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        No customers found.
                      </td>
                    </tr>
                  ) : (
                    customers.map((customer) => {
                      const isSelected =
                        selectedDetail?.customer.id === customer.id;
                      return (
                        <tr
                          key={customer.id}
                          onClick={() => void handleSelectCustomer(customer.id)}
                          className={`cursor-pointer transition-colors hover:bg-amber-50/50 dark:hover:bg-amber-950/20 ${
                            isSelected ? "bg-amber-50/80 dark:bg-amber-950/30" : ""
                          }`}
                        >
                          <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                            {customer.name}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {customer.phone}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                            {formatAddress(customer.address)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatDateTime(customer.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                void handleSelectCustomer(customer.id);
                              }}
                              className="text-xs font-medium text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
                            >
                              View History
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Customer Profile & Order History */}
          <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Customer Profile & Orders
            </h2>

            {isDetailLoading ? (
              <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
                Loading customer details...
              </p>
            ) : detailError ? (
              <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                {detailError}
              </p>
            ) : !selectedDetail ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                Select a customer row to inspect their contact details and order
                history.
              </p>
            ) : (
              <div className="mt-4 space-y-5">
                <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  <div className="py-2.5">
                    <dt className="text-xs text-slate-500 dark:text-slate-400">
                      Name
                    </dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">
                      {selectedDetail.customer.name}
                    </dd>
                  </div>
                  <div className="py-2.5">
                    <dt className="text-xs text-slate-500 dark:text-slate-400">
                      Phone
                    </dt>
                    <dd className="font-medium text-slate-900 dark:text-slate-100">
                      {selectedDetail.customer.phone}
                    </dd>
                  </div>
                  <div className="py-2.5">
                    <dt className="text-xs text-slate-500 dark:text-slate-400">
                      Address
                    </dt>
                    <dd className="text-slate-700 dark:text-slate-300">
                      {formatAddress(selectedDetail.customer.address)}
                    </dd>
                  </div>
                </dl>

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Order History ({selectedDetail.orders.length})
                  </h3>

                  {selectedDetail.orders.length === 0 ? (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      No orders placed yet.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2.5">
                      {selectedDetail.orders.map((order) => (
                        <li
                          key={order.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {order.orderNumber}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${ORDER_STATUS_BADGE_STYLES[order.status]}`}
                            >
                              {ORDER_STATUS_LABELS[order.status]}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                            <span>{order.itemCount ?? order.items?.length ?? 0} item(s)</span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatPaiseToInr(order.totalPaise)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {formatDateTime(order.createdAt)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* Create Customer Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Create Customer
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span className="sr-only">Close</span>
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              {formError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Phone *
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="e.g. +919876543210"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Address (Optional)
                </p>
                <input
                  value={line1}
                  onChange={(event) => setLine1(event.target.value)}
                  placeholder="Address line 1"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                />
                <input
                  value={line2}
                  onChange={(event) => setLine2(event.target.value)}
                  placeholder="Address line 2 (optional)"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder="City"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                  />
                  <input
                    value={stateValue}
                    onChange={(event) => setStateValue(event.target.value)}
                    placeholder="State"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                  />
                  <input
                    value={postalCode}
                    onChange={(event) => setPostalCode(event.target.value)}
                    placeholder="PIN Code"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                  />
                </div>
                <input
                  value={landmark}
                  onChange={(event) => setLandmark(event.target.value)}
                  placeholder="Landmark (optional)"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {isSubmitting ? "Saving..." : "Create Customer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
