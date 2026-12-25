/**
 * Controlled role definitions, route map, and role-aware navigation.
 *
 * SECURITY NOTE:
 * Role-aware UI navigation is a usability layer only. All authorization,
 * active-account checks, and ownership rules are enforced by the Express API.
 */

export const ROLES = {
  ADMIN: "ADMIN",
  MANAGER: "MANAGER",
  KITCHEN_STAFF: "KITCHEN_STAFF",
  CUSTOMER: "CUSTOMER",
} as const;

export type UserRole = (typeof ROLES)[keyof typeof ROLES];

export const ALL_ROLES = Object.values(ROLES) as readonly UserRole[];

export const MANAGEMENT_ROLES: readonly UserRole[] = [
  ROLES.ADMIN,
  ROLES.MANAGER,
];

export const KITCHEN_ACCESS_ROLES: readonly UserRole[] = [
  ROLES.KITCHEN_STAFF,
  ROLES.ADMIN,
  ROLES.MANAGER,
];

export const CUSTOMER_ACCESS_ROLES: readonly UserRole[] = [ROLES.CUSTOMER];

export const ROUTES = {
  HOME: "/",
  LOGIN: "/login",
  REGISTER: "/register",
  DASHBOARD: "/dashboard",
  ORDERS: "/orders",
  KITCHEN: "/kitchen",
  MENU: "/menu",
  CUSTOMERS: "/customers",
  PAYMENTS: "/payments",
  STAFF: "/staff",
  AUDIT_LOGS: "/audit-logs",
  CUSTOMER_HOME: "/customer",
  CUSTOMER_CART: "/customer/cart",
} as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  [ROLES.ADMIN]: "Admin",
  [ROLES.MANAGER]: "Manager",
  [ROLES.KITCHEN_STAFF]: "Kitchen Staff",
  [ROLES.CUSTOMER]: "Customer",
};

export const ROLE_HOME_ROUTE: Record<UserRole, string> = {
  [ROLES.ADMIN]: ROUTES.DASHBOARD,
  [ROLES.MANAGER]: ROUTES.DASHBOARD,
  [ROLES.KITCHEN_STAFF]: ROUTES.KITCHEN,
  [ROLES.CUSTOMER]: ROUTES.CUSTOMER_HOME,
};

export const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  [ROLES.ADMIN]:
    "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/70",
  [ROLES.MANAGER]:
    "bg-orange-100 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800/70",
  [ROLES.KITCHEN_STAFF]:
    "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/70",
  [ROLES.CUSTOMER]:
    "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
};

export interface NavItem {
  key: string;
  label: string;
  href: string;
  description: string;
  badge?: string;
  comingSoon?: boolean;
}

const NAV_ITEMS = {
  DASHBOARD: {
    key: "dashboard",
    label: "Dashboard",
    href: ROUTES.DASHBOARD,
    description: "Operations overview and session status.",
  },
  ORDERS: {
    key: "orders",
    label: "Orders",
    href: ROUTES.ORDERS,
    description: "Manual order intake, confirmation, and lifecycle tracking.",
  },
  KITCHEN: {
    key: "kitchen",
    label: "Kitchen Queue",
    href: ROUTES.KITCHEN,
    description: "Live preparation queue (Confirmed -> Preparing -> Ready).",
  },
  MENU: {
    key: "menu",
    label: "Menu",
    href: ROUTES.MENU,
    description: "Categories, dishes, pricing, and availability.",
  },
  CUSTOMERS: {
    key: "customers",
    label: "Customers",
    href: ROUTES.CUSTOMERS,
    description: "Customer directory and order history.",
  },
  PAYMENTS: {
    key: "payments",
    label: "Payments",
    href: ROUTES.PAYMENTS,
    description: "Manual cash and UPI payment recording and verification.",
  },
  STAFF: {
    key: "staff",
    label: "Staff & Access",
    href: ROUTES.STAFF,
    description: "User accounts, role assignments, and deactivation.",
  },
  AUDIT_LOGS: {
    key: "audit-logs",
    label: "Audit Logs",
    href: ROUTES.AUDIT_LOGS,
    description: "Immutable activity trail for security and operations.",
  },
  CUSTOMER_HOME: {
    key: "customer-home",
    label: "Profile & Orders",
    href: ROUTES.CUSTOMER_HOME,
    description: "View your profile and track your own orders.",
  },
} as const satisfies Record<string, NavItem>;

export const ROLE_NAV_ITEMS: Record<UserRole, readonly NavItem[]> = {
  [ROLES.ADMIN]: [
    NAV_ITEMS.DASHBOARD,
    NAV_ITEMS.ORDERS,
    NAV_ITEMS.KITCHEN,
    NAV_ITEMS.MENU,
    NAV_ITEMS.CUSTOMERS,
    NAV_ITEMS.PAYMENTS,
    NAV_ITEMS.STAFF,
    NAV_ITEMS.AUDIT_LOGS,
  ],
  [ROLES.MANAGER]: [
    NAV_ITEMS.DASHBOARD,
    NAV_ITEMS.ORDERS,
    NAV_ITEMS.KITCHEN,
    NAV_ITEMS.MENU,
    // NAV_ITEMS.CUSTOMERS,
    NAV_ITEMS.PAYMENTS,
    NAV_ITEMS.STAFF,
  ],
  [ROLES.KITCHEN_STAFF]: [NAV_ITEMS.KITCHEN],
  [ROLES.CUSTOMER]: [NAV_ITEMS.CUSTOMER_HOME],
};

export function getRoleHomeRoute(role: UserRole): string {
  return ROLE_HOME_ROUTE[role];
}

export function isRoleAllowed(
  role: UserRole,
  allowedRoles?: readonly UserRole[]
): boolean {
  if (!allowedRoles || allowedRoles.length === 0) {
    return true;
  }
  return allowedRoles.includes(role);
}
