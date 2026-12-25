"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { ApiError, usersApi } from "@/lib/api";
import {
  ALL_ROLES,
  MANAGEMENT_ROLES,
  ROLE_BADGE_STYLES,
  ROLE_LABELS,
  ROLES,
  type UserRole,
} from "@/lib/roles";
import type { ManagedUser } from "@/lib/types";

type StatusFilter = "all" | "active" | "inactive";

interface CreateUserFormState {
  name: string;
  email: string;
  phone: string;
  password: string;
  role: UserRole;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) {
    return err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export default function StaffPage() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === ROLES.ADMIN;
  const isManager = currentUser?.role === ROLES.MANAGER;

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Filters (Admin sees full filters; Manager is scoped to Kitchen Staff by API)
  const [roleFilter, setRoleFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  // Create user modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState<CreateUserFormState>({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: ROLES.KITCHEN_STAFF,
  });

  const showSuccess = useCallback((message: string) => {
    setSuccessBanner(message);
    setErrorBanner(null);
  }, []);

  const loadUsers = useCallback(async () => {
    if (!currentUser) return;
    setIsLoading(true);
    try {
      const isActive =
        statusFilter === "all" ? undefined : statusFilter === "active";
      const effectiveRole = isAdmin
        ? (roleFilter as UserRole) || undefined
        : ROLES.KITCHEN_STAFF;

      const data = await usersApi.list({
        role: effectiveRole,
        isActive,
      });
      setUsers(data);
    } catch (err) {
      setErrorBanner(getErrorMessage(err, "Failed to load staff accounts."));
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, isAdmin, roleFilter, statusFilter]);

  useEffect(() => {
    if (!currentUser) return;
    let active = true;

    async function hydrateUsers() {
      try {
        const isActive =
          statusFilter === "all" ? undefined : statusFilter === "active";
        const effectiveRole = isAdmin
          ? (roleFilter as UserRole) || undefined
          : ROLES.KITCHEN_STAFF;

        const data = await usersApi.list({
          role: effectiveRole,
          isActive,
        });
        if (!active) return;
        setUsers(data);
      } catch (err) {
        if (!active) return;
        setErrorBanner(getErrorMessage(err, "Failed to load staff accounts."));
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void hydrateUsers();

    return () => {
      active = false;
    };
  }, [currentUser, isAdmin, roleFilter, statusFilter]);

  function openCreateModal() {
    setCreateForm({
      name: "",
      email: "",
      phone: "",
      password: "",
      role: ROLES.KITCHEN_STAFF,
    });
    setFormError(null);
    setIsCreateModalOpen(true);
  }

  function closeCreateModal() {
    if (isCreating) return;
    setIsCreateModalOpen(false);
    setFormError(null);
  }

  async function handleCreateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const trimmedName = createForm.name.trim();
    const trimmedEmail = createForm.email.trim().toLowerCase();
    const trimmedPhone = createForm.phone.trim();

    if (trimmedName.length < 2) {
      setFormError("Name must be at least 2 characters.");
      return;
    }

    if (!trimmedEmail) {
      setFormError("Email address is required.");
      return;
    }

    if (createForm.password.length < 8) {
      setFormError("Temporary password must be at least 8 characters.");
      return;
    }

    const assignedRole = isAdmin ? createForm.role : ROLES.KITCHEN_STAFF;

    setIsCreating(true);
    try {
      await usersApi.create({
        name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone || undefined,
        password: createForm.password,
        role: assignedRole,
      });
      setIsCreateModalOpen(false);
      showSuccess(
        `Created ${ROLE_LABELS[assignedRole]} account for ${trimmedName}.`
      );
      await loadUsers();
    } catch (err) {
      setFormError(
        getErrorMessage(err, "Unable to create user account. Please try again.")
      );
    } finally {
      setIsCreating(false);
    }
  }

  async function handleRoleChange(targetUser: ManagedUser, nextRole: UserRole) {
    if (!isAdmin || targetUser.role === nextRole) return;
    setBusyUserId(targetUser.id);
    setErrorBanner(null);
    try {
      await usersApi.updateRole(targetUser.id, nextRole);
      showSuccess(
        `Updated ${targetUser.name}'s role to ${ROLE_LABELS[nextRole]}.`
      );
      await loadUsers();
    } catch (err) {
      setErrorBanner(getErrorMessage(err, "Failed to update user role."));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleToggleActive(targetUser: ManagedUser) {
    const isSelf = currentUser?.id === targetUser.id;
    if (isSelf) return;
    if (isManager && targetUser.role !== ROLES.KITCHEN_STAFF) return;

    setBusyUserId(targetUser.id);
    setErrorBanner(null);
    try {
      await usersApi.updateActive(targetUser.id, !targetUser.isActive);
      showSuccess(
        `${targetUser.name} has been ${
          !targetUser.isActive ? "activated" : "deactivated"
        }.`
      );
      await loadUsers();
    } catch (err) {
      setErrorBanner(
        getErrorMessage(err, "Failed to update account status.")
      );
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <AppShell
      title="Staff & Access"
      subtitle="Manage user accounts, role assignments, and account status"
      allowedRoles={MANAGEMENT_ROLES}
    >
      <div className="space-y-6">
        {/* Manager Scope Banner */}
        {isManager ? (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
            <svg
              aria-hidden="true"
              className="h-5 w-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m0 3.75h.008M10.29 3.86l-7.5 13A1.75 1.75 0 004.31 19.5h15.38a1.75 1.75 0 001.52-2.64l-7.5-13a1.75 1.75 0 00-3.42 0z"
              />
            </svg>
            <div>
              <p className="font-medium">
                You can manage Kitchen Staff accounts only.
              </p>
              <p className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                Creating or modifying Admin, Manager, or Customer accounts and
                changing roles requires Admin access.
              </p>
            </div>
          </div>
        ) : null}

        {/* Feedback Banners */}
        {errorBanner ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-medium underline underline-offset-2 hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {successBanner ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
            <span>{successBanner}</span>
            <button
              type="button"
              onClick={() => setSuccessBanner(null)}
              className="text-xs font-medium underline underline-offset-2 hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* Controls Bar */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-xl">
              {isAdmin ? (
                <div>
                  <label
                    htmlFor="staff-role-filter"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Filter by role
                  </label>
                  <select
                    id="staff-role-filter"
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  >
                    <option value="">All roles</option>
                    {ALL_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="staff-status-filter"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Filter by status
                </label>
                <select
                  id="staff-status-filter"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as StatusFilter)
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                >
                  <option value="all">All accounts</option>
                  <option value="active">Active only</option>
                  <option value="inactive">Inactive only</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center justify-center rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-amber-700 transition-colors"
            >
              {isAdmin ? "+ Create User" : "+ Add Kitchen Staff"}
            </button>
          </div>
        </div>

        {/* Users Table */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="flex items-center justify-center py-14 text-sm text-slate-500 dark:text-slate-400 gap-3">
              <div className="h-5 w-5 rounded-full border-2 border-amber-500/30 border-t-amber-600 animate-spin" />
              Loading staff accounts...
            </div>
          ) : users.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No matching accounts found
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Try changing the filters or create a new account.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                <thead className="bg-slate-50 dark:bg-slate-950/60 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Phone</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {users.map((member) => {
                    const isSelf = currentUser?.id === member.id;
                    const isBusy = busyUserId === member.id;
                    const canToggleActive =
                      !isSelf &&
                      (isAdmin ||
                        (isManager && member.role === ROLES.KITCHEN_STAFF));

                    return (
                      <tr
                        key={member.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-5 py-4 align-middle whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {member.name}
                            </span>
                            {isSelf ? (
                              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                You
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-5 py-4 align-middle text-slate-600 dark:text-slate-300">
                          {member.email}
                        </td>
                        <td className="px-5 py-4 align-middle text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {member.phone || "—"}
                        </td>
                        <td className="px-5 py-4 align-middle whitespace-nowrap">
                          {isAdmin && !isSelf ? (
                            <select
                              aria-label={`Change role for ${member.name}`}
                              value={member.role}
                              disabled={isBusy}
                              onChange={(e) =>
                                void handleRoleChange(
                                  member,
                                  e.target.value as UserRole
                                )
                              }
                              className={`rounded-full border px-2.5 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/30 disabled:opacity-50 ${ROLE_BADGE_STYLES[member.role]}`}
                            >
                              {ALL_ROLES.map((role) => (
                                <option
                                  key={role}
                                  value={role}
                                  className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  {ROLE_LABELS[role]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${ROLE_BADGE_STYLES[member.role]}`}
                            >
                              {ROLE_LABELS[member.role]}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4 align-middle whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                              member.isActive
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                                : "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                member.isActive
                                  ? "bg-emerald-500"
                                  : "bg-slate-400"
                              }`}
                            />
                            {member.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="px-5 py-4 align-middle text-right whitespace-nowrap">
                          {isSelf ? (
                            <button
                              type="button"
                              disabled
                              title="You cannot deactivate your own account"
                              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-400 dark:text-slate-500 cursor-not-allowed"
                            >
                              Cannot deactivate self
                            </button>
                          ) : canToggleActive ? (
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(member)}
                              disabled={isBusy}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                                member.isActive
                                  ? "border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40"
                                  : "border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900/60 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                              }`}
                            >
                              {isBusy
                                ? "Updating..."
                                : member.isActive
                                  ? "Deactivate"
                                  : "Activate"}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              Restricted
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Create User Modal */}
      {isCreateModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-modal-title"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
              <h2
                id="create-user-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {isAdmin ? "Create User Account" : "Add Kitchen Staff"}
              </h2>
              <button
                type="button"
                onClick={closeCreateModal}
                disabled={isCreating}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close modal"
              >
                <svg
                  aria-hidden="true"
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <form
              onSubmit={(e) => void handleCreateUser(e)}
              className="p-6 space-y-4"
            >
              {formError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                  {formError}
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="user-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Full Name *
                </label>
                <input
                  id="user-name"
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="e.g. Rohan Sharma"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="user-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Email Address *
                </label>
                <input
                  id="user-email"
                  type="email"
                  required
                  value={createForm.email}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="staff@example.com"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="user-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Phone (optional)
                </label>
                <input
                  id="user-phone"
                  type="tel"
                  value={createForm.phone}
                  onChange={(e) =>
                    setCreateForm((prev) => ({ ...prev, phone: e.target.value }))
                  }
                  placeholder="+91 98765 43210"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="user-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Temporary Password *
                </label>
                <input
                  id="user-password"
                  type="password"
                  required
                  minLength={8}
                  value={createForm.password}
                  onChange={(e) =>
                    setCreateForm((prev) => ({
                      ...prev,
                      password: e.target.value,
                    }))
                  }
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="user-role"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Role
                </label>
                {isAdmin ? (
                  <select
                    id="user-role"
                    value={createForm.role}
                    onChange={(e) =>
                      setCreateForm((prev) => ({
                        ...prev,
                        role: e.target.value as UserRole,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  >
                    {ALL_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-3 py-2 text-sm">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {ROLE_LABELS[ROLES.KITCHEN_STAFF]}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Locked for Manager
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={closeCreateModal}
                  disabled={isCreating}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 transition-colors disabled:opacity-60"
                >
                  {isCreating ? "Creating..." : "Create Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
