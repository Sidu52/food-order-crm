"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import { getRoleHomeRoute, ROUTES } from "@/lib/roles";

interface FormErrors {
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const { user, isLoading, error: authError, login, clearError } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoading && user) {
      router.replace(getRoleHomeRoute(user.role));
    }
  }, [isLoading, user, router]);

  function validateForm(): boolean {
    const nextErrors: FormErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextErrors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = "Enter a valid email address.";
    }

    if (!password) {
      nextErrors.password = "Password is required.";
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    clearError();

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const signedInUser = await login({
        email: email.trim().toLowerCase(),
        password,
      });
      router.replace(getRoleHomeRoute(signedInUser.role));
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Unable to sign in right now. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const displayError = submitError ?? authError;

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <section className="hidden lg:flex lg:w-1/2 xl:w-[46%] flex-col justify-between bg-slate-900 text-slate-100 p-12 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(217,119,6,0.22),transparent_55%),radial-gradient(circle_at_bottom_left,rgba(234,88,12,0.14),transparent_50%)]" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-slate-950 font-bold text-base">
            FK
          </span>
          <div>
            <p className="text-base font-semibold tracking-tight">
              Fresh Kitchen
            </p>
            <p className="text-xs text-slate-400">
              Online Ordering &amp; Kitchen Operations
            </p>
          </div>
        </div>

        <div className="relative max-w-md space-y-6">
          <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
            Freshly Prepared to Order
          </span>
          <h1 className="text-3xl xl:text-4xl font-semibold tracking-tight leading-tight">
            Order fresh food or manage kitchen operations in one place.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Sign in with your assigned account to access only the tools permitted
            for your role — from CRM management to live kitchen preparation and
            customer order tracking.
          </p>
          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              { label: "Admin & Manager", value: "Full Ops" },
              { label: "Kitchen Staff", value: "Live Queue" },
              { label: "Customer", value: "Own Orders" },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-800 bg-slate-950/50 p-3"
              >
                <p className="text-xs text-slate-400">{item.label}</p>
                <p className="mt-1 text-sm font-medium text-slate-100">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-slate-500">
          Security notice: All permissions are enforced server-side by the API.
        </p>
      </section>

      {/* Right Sign-In Form */}
      <section className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <div className="flex items-center gap-2.5 lg:hidden mb-8">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-600 text-white font-bold text-sm">
              FK
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Fresh Kitchen
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Online Ordering &amp; Operations
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Sign in
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Enter your email and password to open your workspace.
              </p>
            </div>

            {displayError ? (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              >
                {displayError}
              </div>
            ) : null}

            <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
              <div>
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Email address
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 transition-colors ${
                    fieldErrors.email
                      ? "border-red-400 dark:border-red-700"
                      : "border-slate-300 dark:border-slate-700"
                  }`}
                />
                {fieldErrors.email ? (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.email}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          password: undefined,
                        }));
                      }
                    }}
                    placeholder="Enter your password"
                    aria-invalid={Boolean(fieldErrors.password)}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-16 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 transition-colors ${
                      fieldErrors.password
                        ? "border-red-400 dark:border-red-700"
                        : "border-slate-300 dark:border-slate-700"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {fieldErrors.password ? (
                  <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.password}
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={isSubmitting || isLoading}
                className="w-full rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting ? "Signing in..." : "Sign in"}
              </button>
            </form>

            <div className="mt-6 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3.5">
              <p className="text-sm text-slate-700 dark:text-slate-300">
                New customer?{" "}
                <Link
                  href={ROUTES.REGISTER}
                  className="font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300 underline-offset-2 hover:underline"
                >
                  Create an account with Email OTP
                </Link>
              </p>
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Staff accounts (Manager, Kitchen Staff, Admin) are created
                internally by an Admin or Manager.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
