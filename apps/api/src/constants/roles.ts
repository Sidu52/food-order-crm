export const ROLES = {
  ADMIN: "ADMIN",
  MANAGER: "MANAGER",
  KITCHEN_STAFF: "KITCHEN_STAFF",
  CUSTOMER: "CUSTOMER",
} as const;

export type UserRole = (typeof ROLES)[keyof typeof ROLES];

export const ALL_ROLES = Object.values(ROLES) as readonly UserRole[];

/** Roles allowed to access internal CRM operations (never CUSTOMER). */
export const STAFF_ROLES: readonly UserRole[] = [
  ROLES.ADMIN,
  ROLES.MANAGER,
  ROLES.KITCHEN_STAFF,
];

/** Roles allowed to manage menu, customers, orders, and verify payments. */
export const MANAGEMENT_ROLES: readonly UserRole[] = [
  ROLES.ADMIN,
  ROLES.MANAGER,
];
