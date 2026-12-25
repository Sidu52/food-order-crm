"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { getRoleHomeRoute, ROUTES } from "@/lib/roles";

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (user) {
      router.replace(getRoleHomeRoute(user.role));
    } else {
      router.replace(ROUTES.LOGIN);
    }
  }, [user, isLoading, router]);

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-600 text-white font-bold text-lg shadow-sm">
          FC
        </div>
        <h1 className="mt-5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Food Order CRM
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {isLoading
            ? "Checking your session and routing to your workspace..."
            : user
              ? "Opening your workspace..."
              : "Redirecting to sign in..."}
        </p>
        <div className="mt-6 flex justify-center">
          <div className="h-6 w-6 rounded-full border-2 border-amber-500/30 border-t-amber-600 animate-spin" />
        </div>
        <div className="mt-6">
          <Link
            href={user ? getRoleHomeRoute(user.role) : ROUTES.LOGIN}
            className="text-sm font-medium text-amber-700 hover:text-amber-800 dark:text-amber-400"
          >
            Continue manually &rarr;
          </Link>
        </div>
      </div>
    </main>
  );
}
