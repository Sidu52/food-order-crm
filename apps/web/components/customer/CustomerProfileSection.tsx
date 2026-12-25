"use client";

import { useMemo, useState, type FormEvent } from "react";
import { customersApi } from "@/lib/api";
import { getErrorMessage } from "@/components/customer/customerUtils";
import type { Customer } from "@/lib/types";

interface ProfileFormState {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  landmark: string;
}

interface ProfileFieldErrors {
  name?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  landmark?: string;
}

interface CustomerProfileSectionProps {
  userEmail?: string;
  userName?: string;
  userPhone?: string;
  profile: Customer | null;
  isLoadingProfile: boolean;
  initialLoadError: string | null;
  onProfileSaved: (updated: Customer) => void;
  onRefreshAuthUser: () => Promise<unknown>;
}

function buildFormStateFromProfile(
  profile: Customer | null,
  userName?: string,
  userPhone?: string
): ProfileFormState {
  return {
    name: profile?.name ?? userName ?? "",
    phone: profile?.phone ?? userPhone ?? "",
    line1: profile?.address?.line1 ?? "",
    line2: profile?.address?.line2 ?? "",
    city: profile?.address?.city ?? "",
    state: profile?.address?.state ?? "",
    postalCode: profile?.address?.postalCode ?? "",
    landmark: profile?.address?.landmark ?? "",
  };
}

export function CustomerProfileSection({
  userEmail,
  userName,
  userPhone,
  profile,
  isLoadingProfile,
  initialLoadError,
  onProfileSaved,
  onRefreshAuthUser,
}: CustomerProfileSectionProps) {
  const baseline = useMemo(
    () => buildFormStateFromProfile(profile, userName, userPhone),
    [profile, userName, userPhone]
  );

  // Track edits relative to the hydrated baseline without resetting state via useEffect
  const [draftOverrides, setDraftOverrides] = useState<Partial<ProfileFormState>>({});
  const form: ProfileFormState = { ...baseline, ...draftOverrides };

  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isDirty = useMemo(() => {
    return (Object.keys(baseline) as Array<keyof ProfileFormState>).some(
      (key) => form[key] !== baseline[key]
    );
  }, [baseline, form]);

  function updateField(key: keyof ProfileFormState, value: string) {
    setSavedMessage(null);
    setSubmitError(null);
    setDraftOverrides((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function handleDiscard() {
    setDraftOverrides({});
    setFieldErrors({});
    setSubmitError(null);
    setSavedMessage(null);
  }

  function validateForm(): boolean {
    const errors: ProfileFieldErrors = {};
    const name = form.name.trim();
    const phone = form.phone.trim();
    const line1 = form.line1.trim();
    const line2 = form.line2.trim();
    const city = form.city.trim();
    const stateVal = form.state.trim();
    const postalCode = form.postalCode.trim();
    const landmark = form.landmark.trim();

    if (name.length < 2 || name.length > 100) {
      errors.name = "Full name must be between 2 and 100 characters.";
    }

    if (phone.length < 6 || phone.length > 20) {
      errors.phone = "Phone number must be between 6 and 20 characters.";
    }

    const hasAnyAddressField = Boolean(
      line1 || line2 || city || stateVal || postalCode || landmark
    );

    if (hasAnyAddressField) {
      if (line1.length < 2 || line1.length > 200) {
        errors.line1 = "Address line 1 is required (2–200 characters).";
      }
      if (city.length < 2 || city.length > 80) {
        errors.city = "City is required (2–80 characters).";
      }
      if (line2.length > 200) {
        errors.line2 = "Address line 2 cannot exceed 200 characters.";
      }
      if (stateVal.length > 80) {
        errors.state = "State cannot exceed 80 characters.";
      }
      if (postalCode.length > 20) {
        errors.postalCode = "PIN / Postal code cannot exceed 20 characters.";
      }
      if (landmark.length > 160) {
        errors.landmark = "Landmark cannot exceed 160 characters.";
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setSavedMessage(null);

    if (!validateForm()) {
      return;
    }

    const line1 = form.line1.trim();
    const line2 = form.line2.trim();
    const city = form.city.trim();
    const stateVal = form.state.trim();
    const postalCode = form.postalCode.trim();
    const landmark = form.landmark.trim();

    const hasAnyAddressField = Boolean(
      line1 || line2 || city || stateVal || postalCode || landmark
    );

    setIsSaving(true);
    try {
      const updated = await customersApi.updateMe({
        name: form.name.trim(),
        phone: form.phone.trim(),
        address: hasAnyAddressField
          ? {
              line1,
              line2: line2 || undefined,
              city,
              state: stateVal || undefined,
              postalCode: postalCode || undefined,
              landmark: landmark || undefined,
            }
          : undefined,
      });
      onProfileSaved(updated);
      setDraftOverrides({});
      setSavedMessage("Profile and delivery address saved.");
      await onRefreshAuthUser();
    } catch (err) {
      setSubmitError(getErrorMessage(err, "Unable to update profile."));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="max-w-2xl mx-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Profile &amp; Delivery Address
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Account email:{" "}
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {userEmail || "—"}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isDirty ? (
            <span className="rounded-full border border-amber-200 bg-amber-50 dark:border-amber-800/70 dark:bg-amber-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              Unsaved changes
            </span>
          ) : profile ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
              Synced
            </span>
          ) : null}
        </div>
      </div>

      {isLoadingProfile ? (
        <div className="py-10 space-y-4 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="h-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
            <div className="h-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
          </div>
          <div className="h-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-10 rounded-xl bg-slate-200 dark:bg-slate-800" />
        </div>
      ) : (
        <form onSubmit={handleSaveProfile} noValidate className="mt-6 space-y-6">
          {initialLoadError && !profile ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-800/70 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
              {initialLoadError} Save your contact details below to set up your
              delivery profile.
            </div>
          ) : null}

          {submitError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200"
            >
              {submitError}
            </div>
          ) : null}

          {savedMessage ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800/70 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200"
            >
              {savedMessage}
            </div>
          ) : null}

          {/* Contact Details */}
          <div className="space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Contact Information
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="profile-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  placeholder="Your full name"
                  aria-invalid={Boolean(fieldErrors.name)}
                  className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                    fieldErrors.name
                      ? "border-rose-400 dark:border-rose-700"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                />
                {fieldErrors.name ? (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {fieldErrors.name}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="profile-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Phone Number <span className="text-rose-500">*</span>
                </label>
                <input
                  id="profile-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  placeholder="+91 98765 43210"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                    fieldErrors.phone
                      ? "border-rose-400 dark:border-rose-700"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                />
                {fieldErrors.phone ? (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {fieldErrors.phone}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          {/* Delivery Address */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Delivery Address
            </h2>

            <div>
              <label
                htmlFor="address-line1"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Address Line 1
              </label>
              <input
                id="address-line1"
                type="text"
                value={form.line1}
                onChange={(e) => updateField("line1", e.target.value)}
                placeholder="House / Flat No., Building, Street"
                aria-invalid={Boolean(fieldErrors.line1)}
                className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                  fieldErrors.line1
                    ? "border-rose-400 dark:border-rose-700"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              />
              {fieldErrors.line1 ? (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.line1}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="address-line2"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Address Line 2 (Optional)
              </label>
              <input
                id="address-line2"
                type="text"
                value={form.line2}
                onChange={(e) => updateField("line2", e.target.value)}
                placeholder="Apartment, Area, Sector"
                aria-invalid={Boolean(fieldErrors.line2)}
                className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                  fieldErrors.line2
                    ? "border-rose-400 dark:border-rose-700"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              />
              {fieldErrors.line2 ? (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.line2}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="address-city"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  City
                </label>
                <input
                  id="address-city"
                  type="text"
                  value={form.city}
                  onChange={(e) => updateField("city", e.target.value)}
                  placeholder="City"
                  aria-invalid={Boolean(fieldErrors.city)}
                  className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                    fieldErrors.city
                      ? "border-rose-400 dark:border-rose-700"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                />
                {fieldErrors.city ? (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {fieldErrors.city}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="address-state"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  State (Optional)
                </label>
                <input
                  id="address-state"
                  type="text"
                  value={form.state}
                  onChange={(e) => updateField("state", e.target.value)}
                  placeholder="State"
                  aria-invalid={Boolean(fieldErrors.state)}
                  className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                    fieldErrors.state
                      ? "border-rose-400 dark:border-rose-700"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                />
                {fieldErrors.state ? (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {fieldErrors.state}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="address-postal"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  PIN Code (Optional)
                </label>
                <input
                  id="address-postal"
                  type="text"
                  value={form.postalCode}
                  onChange={(e) => updateField("postalCode", e.target.value)}
                  placeholder="e.g. 560001"
                  aria-invalid={Boolean(fieldErrors.postalCode)}
                  className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                    fieldErrors.postalCode
                      ? "border-rose-400 dark:border-rose-700"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                />
                {fieldErrors.postalCode ? (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {fieldErrors.postalCode}
                  </p>
                ) : null}
              </div>
            </div>

            <div>
              <label
                htmlFor="address-landmark"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Landmark (Optional)
              </label>
              <input
                id="address-landmark"
                type="text"
                value={form.landmark}
                onChange={(e) => updateField("landmark", e.target.value)}
                placeholder="Near park, opposite metro station..."
                aria-invalid={Boolean(fieldErrors.landmark)}
                className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 ${
                  fieldErrors.landmark
                    ? "border-rose-400 dark:border-rose-700"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              />
              {fieldErrors.landmark ? (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  {fieldErrors.landmark}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            {isDirty ? (
              <button
                type="button"
                onClick={handleDiscard}
                disabled={isSaving}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                Discard
              </button>
            ) : null}

            <button
              type="submit"
              disabled={isSaving}
              className="rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 transition-colors disabled:opacity-60"
            >
              {isSaving ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
