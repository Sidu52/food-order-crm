"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { ApiError, authApi } from "@/lib/api";
import { getRoleHomeRoute, ROUTES } from "@/lib/roles";

type Step = "email" | "verify";

interface EmailFormErrors {
  email?: string;
}

interface RegisterFormErrors {
  otp?: string;
  name?: string;
  phone?: string;
  password?: string;
  confirmPassword?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_LENGTH = 6;
const MIN_PASSWORD_LENGTH = 8;
const RESEND_COOLDOWN_SECONDS = 60;
const SMTP_NOT_CONFIGURED_STATUS = 503;

function isSmtpConfigError(err: unknown): boolean {
  if (!(err instanceof ApiError)) {
    return false;
  }
  const normalizedCode = err.code.toUpperCase();
  const normalizedMessage = err.message.toLowerCase();
  return (
    err.status === SMTP_NOT_CONFIGURED_STATUS ||
    normalizedCode.includes("SMTP") ||
    normalizedCode.includes("EMAIL_NOT_CONFIGURED") ||
    normalizedCode.includes("MAIL") ||
    normalizedMessage.includes("smtp") ||
    normalizedMessage.includes("mail server") ||
    normalizedMessage.includes("email delivery is not configured") ||
    normalizedMessage.includes("not configured")
  );
}

export default function RegisterPage() {
  const { user, isLoading, refreshUser, clearError } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [expiresInMinutes, setExpiresInMinutes] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [smtpWarning, setSmtpWarning] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [emailErrors, setEmailErrors] = useState<EmailFormErrors>({});
  const [registerErrors, setRegisterErrors] = useState<RegisterFormErrors>({});

  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (!isLoading && user) {
      router.replace(getRoleHomeRoute(user.role));
    }
  }, [isLoading, user, router]);

  useEffect(() => {
    if (resendCooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  function validateEmailStep(candidate: string): boolean {
    const nextErrors: EmailFormErrors = {};
    const trimmed = candidate.trim();

    if (!trimmed) {
      nextErrors.email = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(trimmed)) {
      nextErrors.email = "Enter a valid email address.";
    }

    setEmailErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function validateRegisterStep(): boolean {
    const nextErrors: RegisterFormErrors = {};
    const trimmedOtp = otp.trim();
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedOtp) {
      nextErrors.otp = "Enter the 6-digit verification code.";
    } else if (trimmedOtp.length !== OTP_LENGTH || !/^\d+$/.test(trimmedOtp)) {
      nextErrors.otp = `Verification code must be exactly ${OTP_LENGTH} digits.`;
    }

    if (!trimmedName) {
      nextErrors.name = "Full name is required.";
    } else if (trimmedName.length < 2) {
      nextErrors.name = "Full name must be at least 2 characters.";
    }

    if (!trimmedPhone) {
      nextErrors.phone = "Phone number is required.";
    } else if (trimmedPhone.replace(/\D/g, "").length < 10) {
      nextErrors.phone = "Enter a valid phone number (at least 10 digits).";
    }

    if (!password) {
      nextErrors.password = "Password is required.";
    } else if (password.length < MIN_PASSWORD_LENGTH) {
      nextErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Please confirm your password.";
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    setRegisterErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function requestOtp(targetEmail: string, isResend = false) {
    setSubmitError(null);
    setStatusMessage(null);
    setSmtpWarning(false);
    clearError();

    setIsSendingOtp(true);
    try {
      const normalizedEmail = targetEmail.trim().toLowerCase();
      const response = await authApi.sendCustomerOtp({
        email: normalizedEmail,
      });
      setVerifiedEmail(normalizedEmail);
      setExpiresInMinutes(response.expiresInMinutes);
      setStatusMessage(
        isResend
          ? `A new verification code has been sent to ${normalizedEmail}.`
          : response.message ||
              `We sent a ${OTP_LENGTH}-digit verification code to ${normalizedEmail}.`
      );
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setStep("verify");
    } catch (err) {
      if (isSmtpConfigError(err)) {
        setSmtpWarning(true);
      }
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError(
          "Unable to send the verification code right now. Please try again."
        );
      }
    } finally {
      setIsSendingOtp(false);
    }
  }

  async function handleSendOtpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateEmailStep(email)) {
      return;
    }
    await requestOtp(email, false);
  }

  async function handleResendOtp() {
    if (resendCooldown > 0 || isSendingOtp) {
      return;
    }
    await requestOtp(verifiedEmail, true);
  }

  function handleChangeEmail() {
    setStep("email");
    setOtp("");
    setStatusMessage(null);
    setSubmitError(null);
    setSmtpWarning(false);
    setRegisterErrors({});
  }

  async function handleVerifySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    clearError();

    if (!validateRegisterStep()) {
      return;
    }

    setIsVerifying(true);
    try {
      await authApi.verifyCustomerOtpAndRegister({
        name: name.trim(),
        email: verifiedEmail,
        phone: phone.trim(),
        password,
        otp: otp.trim(),
      });
      const currentUser = await refreshUser();
      router.replace(
        currentUser ? getRoleHomeRoute(currentUser.role) : ROUTES.CUSTOMER_HOME
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(err.message);
      } else {
        setSubmitError(
          "Unable to create your account right now. Please try again."
        );
      }
    } finally {
      setIsVerifying(false);
    }
  }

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
              Create Your Account
            </p>
          </div>
        </div>

        <div className="relative max-w-md space-y-6">
          <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
            Email OTP Verification
          </span>
          <h1 className="text-3xl xl:text-4xl font-semibold tracking-tight leading-tight">
            Create your customer account in two quick steps.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Verify your email with a one-time passcode to track your own orders,
            view order history, and keep your contact details up to date.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              {
                label: "Step 1",
                value: "Verify Email",
                active: step === "email",
              },
              {
                label: "Step 2",
                value: "Complete Account",
                active: step === "verify",
              },
            ].map((item) => (
              <div
                key={item.label}
                className={`rounded-xl border p-3 transition-colors ${
                  item.active
                    ? "border-amber-500/60 bg-amber-500/10"
                    : "border-slate-800 bg-slate-950/50"
                }`}
              >
                <p
                  className={`text-xs ${
                    item.active ? "text-amber-300" : "text-slate-400"
                  }`}
                >
                  {item.label}
                </p>
                <p className="mt-1 text-sm font-medium text-slate-100">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-slate-500">
          Public registration creates customer accounts only. Staff accounts are
          managed internally by Admin/Manager.
        </p>
      </section>

      {/* Right Registration Form */}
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
                Create Your Account
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {step === "email" ? "Verify your email" : "Complete account"}
                </h2>
                <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-200">
                  Step {step === "email" ? "1" : "2"} of 2
                </span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {step === "email"
                  ? "Enter your email address to receive a 6-digit one-time passcode."
                  : "Enter the verification code we sent and fill in your account details."}
              </p>
            </div>

            {smtpWarning ? (
              <div
                role="status"
                className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200"
              >
                <p className="font-semibold">Email service not configured</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                  SMTP email delivery is not configured on the server yet, so
                  OTP codes cannot be sent right now. Please contact an Admin to
                  enable email delivery.
                </p>
              </div>
            ) : null}

            {submitError ? (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              >
                {submitError}
              </div>
            ) : null}

            {statusMessage && step === "verify" ? (
              <div
                role="status"
                className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                <p>{statusMessage}</p>
                {expiresInMinutes ? (
                  <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
                    Code expires in {expiresInMinutes} minute
                    {expiresInMinutes === 1 ? "" : "s"}.
                  </p>
                ) : null}
              </div>
            ) : null}

            {step === "email" ? (
              <form
                className="mt-6 space-y-5"
                onSubmit={handleSendOtpSubmit}
                noValidate
              >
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
                      if (emailErrors.email) {
                        setEmailErrors({});
                      }
                      if (smtpWarning) {
                        setSmtpWarning(false);
                      }
                    }}
                    placeholder="you@example.com"
                    aria-invalid={Boolean(emailErrors.email)}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 transition-colors ${
                      emailErrors.email
                        ? "border-red-400 dark:border-red-700"
                        : "border-slate-300 dark:border-slate-700"
                    }`}
                  />
                  {emailErrors.email ? (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {emailErrors.email}
                    </p>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={isSendingOtp || isLoading}
                  className="w-full rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {isSendingOtp ? "Sending OTP..." : "Send OTP"}
                </button>
              </form>
            ) : (
              <form
                className="mt-6 space-y-4"
                onSubmit={handleVerifySubmit}
                noValidate
              >
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Target email
                    </p>
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {verifiedEmail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleChangeEmail}
                    className="shrink-0 text-xs font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
                  >
                    Change email
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="otp"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                    >
                      6-digit OTP code
                    </label>
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={resendCooldown > 0 || isSendingOtp}
                      className="text-xs font-medium text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:cursor-not-allowed"
                    >
                      {isSendingOtp
                        ? "Sending..."
                        : resendCooldown > 0
                          ? `Resend OTP in ${resendCooldown}s`
                          : "Resend OTP"}
                    </button>
                  </div>
                  <input
                    id="otp"
                    name="otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={OTP_LENGTH}
                    value={otp}
                    onChange={(e) => {
                      const digitsOnly = e.target.value
                        .replace(/\D/g, "")
                        .slice(0, OTP_LENGTH);
                      setOtp(digitsOnly);
                      if (registerErrors.otp) {
                        setRegisterErrors((prev) => ({
                          ...prev,
                          otp: undefined,
                        }));
                      }
                    }}
                    placeholder="000000"
                    aria-invalid={Boolean(registerErrors.otp)}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-center text-lg font-semibold tracking-[0.4em] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 placeholder:tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 transition-colors ${
                      registerErrors.otp
                        ? "border-red-400 dark:border-red-700"
                        : "border-slate-300 dark:border-slate-700"
                    }`}
                  />
                  {registerErrors.otp ? (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {registerErrors.otp}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="name"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (registerErrors.name) {
                        setRegisterErrors((prev) => ({
                          ...prev,
                          name: undefined,
                        }));
                      }
                    }}
                    placeholder="Priya Sharma"
                    aria-invalid={Boolean(registerErrors.name)}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 transition-colors ${
                      registerErrors.name
                        ? "border-red-400 dark:border-red-700"
                        : "border-slate-300 dark:border-slate-700"
                    }`}
                  />
                  {registerErrors.name ? (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {registerErrors.name}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="phone"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Phone number
                  </label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (registerErrors.phone) {
                        setRegisterErrors((prev) => ({
                          ...prev,
                          phone: undefined,
                        }));
                      }
                    }}
                    placeholder="+91 98765 43210"
                    aria-invalid={Boolean(registerErrors.phone)}
                    className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 transition-colors ${
                      registerErrors.phone
                        ? "border-red-400 dark:border-red-700"
                        : "border-slate-300 dark:border-slate-700"
                    }`}
                  />
                  {registerErrors.phone ? (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {registerErrors.phone}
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
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (registerErrors.password) {
                          setRegisterErrors((prev) => ({
                            ...prev,
                            password: undefined,
                          }));
                        }
                      }}
                      placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                      aria-invalid={Boolean(registerErrors.password)}
                      className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-16 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 transition-colors ${
                        registerErrors.password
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
                  {registerErrors.password ? (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {registerErrors.password}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Confirm password
                  </label>
                  <div className="relative">
                    <input
                      id="confirmPassword"
                      name="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (registerErrors.confirmPassword) {
                          setRegisterErrors((prev) => ({
                            ...prev,
                            confirmPassword: undefined,
                          }));
                        }
                      }}
                      placeholder="Re-enter your password"
                      aria-invalid={Boolean(registerErrors.confirmPassword)}
                      className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-16 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-600 transition-colors ${
                        registerErrors.confirmPassword
                          ? "border-red-400 dark:border-red-700"
                          : "border-slate-300 dark:border-slate-700"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      {showConfirmPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  {registerErrors.confirmPassword ? (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {registerErrors.confirmPassword}
                    </p>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={isVerifying || isLoading}
                  className="w-full rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {isVerifying
                    ? "Creating account..."
                    : "Verify & Create Account"}
                </button>
              </form>
            )}

            <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Already have an account?{" "}
                <Link
                  href={ROUTES.LOGIN}
                  className="font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300 underline-offset-2 hover:underline"
                >
                  Sign in
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
