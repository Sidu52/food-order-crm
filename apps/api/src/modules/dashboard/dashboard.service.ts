import { env } from "../../config/env";
import {
  ALL_ORDER_STATUSES,
  ORDER_STATUS,
  type OrderStatus,
} from "../../constants/orderStatus";
import { PAYMENT_STATUS } from "../../constants/payment";
import { ROLES, STAFF_ROLES } from "../../constants/roles";
import type { AuthenticatedUser } from "../../types/express";
import { Customer } from "../customers/customer.model";
import { Order } from "../orders/order.model";
import { Payment } from "../payments/payment.model";
import { Product } from "../products/product.model";
import { User } from "../users/user.model";

export interface RecentOrderSummary {
  id: string;
  orderNumber: string;
  customerName: string;
  status: OrderStatus;
  totalPaise: number;
  createdAt: string;
}

export interface DashboardSummary {
  ordersByStatus: Record<OrderStatus, number>;
  totalOrdersCount: number;
  pendingConfirmationCount: number;
  activeKitchenCount: number;
  todayOrdersCount: number;
  todaySalesPaise: number;
  verifiedPaymentsTodayPaise: number;
  pendingPaymentsCount: number;
  totalCustomersCount: number;
  availableProductsCount: number;
  activeStaffCount: number;
  recentOrders: RecentOrderSummary[];
}

interface PopulatedCustomerName {
  name: string;
}

function isPopulatedCustomerName(value: unknown): value is PopulatedCustomerName {
  return typeof value === "object" && value !== null && "name" in value;
}

const RECENT_ORDERS_LIMIT = 5;

function getStartOfToday(timeZone: string = env.APP_TIMEZONE): Date {
  const now = new Date();
  const partsFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const getParts = (date: Date): Record<string, number> => {
    const map: Record<string, number> = {};
    for (const part of partsFormatter.formatToParts(date)) {
      if (part.type !== "literal") {
        map[part.type] = Number(part.value);
      }
    }
    return map;
  };

  const nowParts = getParts(now);
  const localMidnightAsUtcMs = Date.UTC(
    nowParts.year ?? now.getUTCFullYear(),
    (nowParts.month ?? now.getUTCMonth() + 1) - 1,
    nowParts.day ?? now.getUTCDate(),
    0,
    0,
    0,
    0
  );

  const probe = new Date(localMidnightAsUtcMs);
  const probeParts = getParts(probe);
  const probeAsUtcMs = Date.UTC(
    probeParts.year ?? probe.getUTCFullYear(),
    (probeParts.month ?? probe.getUTCMonth() + 1) - 1,
    probeParts.day ?? probe.getUTCDate(),
    probeParts.hour ?? probe.getUTCHours(),
    probeParts.minute ?? probe.getUTCMinutes(),
    probeParts.second ?? probe.getUTCSeconds(),
    0
  );

  const offsetMs = probeAsUtcMs - localMidnightAsUtcMs;
  return new Date(localMidnightAsUtcMs - offsetMs);
}

export async function getDashboardSummary(
  actor: AuthenticatedUser
): Promise<DashboardSummary> {
  const startOfToday = getStartOfToday();

  const staffRoleFilter =
    actor.role === ROLES.MANAGER ? [ROLES.KITCHEN_STAFF] : STAFF_ROLES;

  const [
    orderStatusAgg,
    todaySalesAgg,
    verifiedPaymentsAgg,
    pendingPaymentsCount,
    totalCustomersCount,
    availableProductsCount,
    activeStaffCount,
    recentOrdersDocs,
  ] = await Promise.all([
    Order.aggregate<{ _id: OrderStatus; count: number }>([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Order.aggregate<{ todayOrdersCount: number; todaySalesPaise: number }>([
      { $match: { createdAt: { $gte: startOfToday } } },
      {
        $group: {
          _id: null,
          todayOrdersCount: { $sum: 1 },
          todaySalesPaise: {
            $sum: {
              $cond: [
                {
                  $in: [
                    "$status",
                    [ORDER_STATUS.REJECTED, ORDER_STATUS.CANCELLED],
                  ],
                },
                0,
                "$totalPaise",
              ],
            },
          },
        },
      },
    ]),
    Payment.aggregate<{ verifiedPaymentsTodayPaise: number }>([
      {
        $match: {
          status: PAYMENT_STATUS.VERIFIED,
          verifiedAt: { $gte: startOfToday },
        },
      },
      {
        $group: {
          _id: null,
          verifiedPaymentsTodayPaise: { $sum: "$amountPaise" },
        },
      },
    ]),
    Order.countDocuments({
      status: { $nin: [ORDER_STATUS.REJECTED, ORDER_STATUS.CANCELLED] },
      paymentStatus: {
        $in: [
          PAYMENT_STATUS.UNPAID,
          PAYMENT_STATUS.SUBMITTED,
          PAYMENT_STATUS.REJECTED,
        ],
      },
    }),
    Customer.countDocuments({}),
    Product.countDocuments({ isAvailable: true }),
    User.countDocuments({
      role: { $in: staffRoleFilter },
      isActive: true,
    }),
    Order.find({})
      .sort({ createdAt: -1 })
      .limit(RECENT_ORDERS_LIMIT)
      .populate("customerId", "name"),
  ]);

  const ordersByStatus = ALL_ORDER_STATUSES.reduce<Record<OrderStatus, number>>(
    (acc, status) => {
      acc[status] = 0;
      return acc;
    },
    {} as Record<OrderStatus, number>
  );

  let totalOrdersCount = 0;
  for (const row of orderStatusAgg) {
    if (row._id in ordersByStatus) {
      ordersByStatus[row._id] = row.count;
      totalOrdersCount += row.count;
    }
  }

  const pendingConfirmationCount = ordersByStatus[ORDER_STATUS.NEW];
  const activeKitchenCount =
    ordersByStatus[ORDER_STATUS.CONFIRMED] +
    ordersByStatus[ORDER_STATUS.PREPARING] +
    ordersByStatus[ORDER_STATUS.READY];

  const todayStats = todaySalesAgg[0];
  const verifiedStats = verifiedPaymentsAgg[0];

  const recentOrders: RecentOrderSummary[] = recentOrdersDocs.map((order) => {
    const rawCustomer = order.customerId as unknown;
    return {
      id: order._id.toString(),
      orderNumber: order.orderNumber,
      customerName: isPopulatedCustomerName(rawCustomer)
        ? rawCustomer.name
        : "Unknown Customer",
      status: order.status,
      totalPaise: order.totalPaise,
      createdAt: order.createdAt.toISOString(),
    };
  });

  return {
    ordersByStatus,
    totalOrdersCount,
    pendingConfirmationCount,
    activeKitchenCount,
    todayOrdersCount: todayStats?.todayOrdersCount ?? 0,
    todaySalesPaise: todayStats?.todaySalesPaise ?? 0,
    verifiedPaymentsTodayPaise: verifiedStats?.verifiedPaymentsTodayPaise ?? 0,
    pendingPaymentsCount,
    totalCustomersCount,
    availableProductsCount,
    activeStaffCount,
    recentOrders,
  };
}
