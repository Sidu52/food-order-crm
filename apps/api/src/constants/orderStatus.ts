import { ROLES, type UserRole } from "./roles";

export const ORDER_STATUS = {
  NEW: "NEW",
  CONFIRMED: "CONFIRMED",
  PREPARING: "PREPARING",
  READY: "READY",
  COMPLETED: "COMPLETED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

export const ALL_ORDER_STATUSES = Object.values(
  ORDER_STATUS
) as readonly OrderStatus[];

/**
 * Allowed status transitions paired with the roles permitted to trigger them.
 * Enforces strict role separation on the server.
 */
export const ALLOWED_ORDER_TRANSITIONS: Readonly<
  Record<
    OrderStatus,
    ReadonlyArray<{ next: OrderStatus; allowedRoles: readonly UserRole[] }>
  >
> = {
  [ORDER_STATUS.NEW]: [
    { next: ORDER_STATUS.CONFIRMED, allowedRoles: [ROLES.ADMIN, ROLES.MANAGER] },
    { next: ORDER_STATUS.REJECTED, allowedRoles: [ROLES.ADMIN, ROLES.MANAGER] },
    { next: ORDER_STATUS.CANCELLED, allowedRoles: [ROLES.ADMIN, ROLES.MANAGER] },
  ],
  [ORDER_STATUS.CONFIRMED]: [
    {
      next: ORDER_STATUS.PREPARING,
      allowedRoles: [ROLES.KITCHEN_STAFF, ROLES.ADMIN, ROLES.MANAGER],
    },
    { next: ORDER_STATUS.CANCELLED, allowedRoles: [ROLES.ADMIN, ROLES.MANAGER] },
  ],
  [ORDER_STATUS.PREPARING]: [
    {
      next: ORDER_STATUS.READY,
      allowedRoles: [ROLES.KITCHEN_STAFF, ROLES.ADMIN, ROLES.MANAGER],
    },
  ],
  [ORDER_STATUS.READY]: [
    { next: ORDER_STATUS.COMPLETED, allowedRoles: [ROLES.ADMIN, ROLES.MANAGER] },
  ],
  [ORDER_STATUS.COMPLETED]: [],
  [ORDER_STATUS.REJECTED]: [],
  [ORDER_STATUS.CANCELLED]: [],
};

export const TERMINAL_ORDER_STATUSES: readonly OrderStatus[] = [
  ORDER_STATUS.COMPLETED,
  ORDER_STATUS.REJECTED,
  ORDER_STATUS.CANCELLED,
];

export const REASON_REQUIRED_STATUSES: readonly OrderStatus[] = [
  ORDER_STATUS.REJECTED,
  ORDER_STATUS.CANCELLED,
];
