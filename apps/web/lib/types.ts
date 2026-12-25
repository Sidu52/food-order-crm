import type { UserRole } from "./roles";

export interface AuthUser {
  id: string;
  _id?: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  isActive: boolean;
  customerId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface SendOtpPayload {
  email: string;
}

export interface SendOtpResponse {
  message: string;
  expiresInMinutes: number;
}

export interface VerifyOtpRegisterPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
  otp: string;
}

export interface ApiResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorPayload {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface AuthUserEnvelope {
  user: AuthUser;
}

export interface Category {
  id: string;
  _id?: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCategoryPayload {
  name: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface UpdateCategoryPayload {
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface Product {
  id: string;
  _id?: string;
  name: string;
  categoryId: string;
  categoryName?: string;
  description?: string;
  pricePaise: number;
  isAvailable: boolean;
  imageUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductListParams {
  search?: string;
  categoryId?: string;
  isAvailable?: boolean;
}

export interface CreateProductPayload {
  name: string;
  categoryId: string;
  description?: string;
  pricePaise: number;
  isAvailable?: boolean;
  imageUrl?: string;
}

export interface UpdateProductPayload {
  name?: string;
  categoryId?: string;
  description?: string;
  pricePaise?: number;
  isAvailable?: boolean;
  imageUrl?: string;
}

export interface ManagedUser {
  id: string;
  _id?: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserListParams {
  role?: UserRole;
  isActive?: boolean;
}

export interface CreateUserPayload {
  name: string;
  email: string;
  phone?: string;
  password: string;
  role: UserRole;
}

export const ORDER_STATUSES = {
  NEW: "NEW",
  CONFIRMED: "CONFIRMED",
  PREPARING: "PREPARING",
  READY: "READY",
  COMPLETED: "COMPLETED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;

export type OrderStatus = (typeof ORDER_STATUSES)[keyof typeof ORDER_STATUSES];

export interface CustomerAddress {
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode?: string;
  landmark?: string;
}

export interface Customer {
  id: string;
  _id?: string;
  userId?: string;
  name: string;
  phone: string;
  address?: CustomerAddress;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCustomerPayload {
  name: string;
  phone: string;
  address?: CustomerAddress;
}

export interface UpdateCustomerMePayload {
  name?: string;
  phone?: string;
  address?: CustomerAddress;
}

export interface OrderItemSnapshot {
  productId: string;
  nameSnapshot: string;
  unitPricePaiseSnapshot: number;
  quantity: number;
  lineTotalPaise: number;
}

export interface KitchenOrderItemSnapshot {
  nameSnapshot: string;
  quantity: number;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  changedByUserId: string;
  reason?: string;
  changedAt: string;
}

export interface OrderCustomerSummary {
  id?: string;
  _id?: string;
  name: string;
  phone: string;
}

export interface Order {
  id: string;
  _id?: string;
  orderNumber: string;
  customerId: string | OrderCustomerSummary;
  customer?: OrderCustomerSummary | null;
  items: OrderItemSnapshot[];
  subtotalPaise: number;
  chargesPaise: number;
  totalPaise: number;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntry[];
  cancellationReason?: string;
  notes?: string;
  paymentMethod?: PaymentMethod;
  paymentTiming?: PaymentTiming;
  paymentStatus?: PaymentStatus;
  activePaymentId?: string;
  latestPaymentReference?: string;
  latestPaymentRejectionReason?: string;
  paymentVerifiedAt?: string;
  idempotencyKey?: string;
  createdByUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KitchenOrder {
  id: string;
  _id?: string;
  orderNumber: string;
  items: KitchenOrderItemSnapshot[];
  notes?: string;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerOrderHistoryItem {
  id: string;
  _id?: string;
  orderNumber: string;
  status: OrderStatus;
  totalPaise: number;
  itemCount?: number;
  items?: OrderItemSnapshot[];
  createdAt: string;
}

export interface CustomerDetail {
  customer: Customer;
  orders: CustomerOrderHistoryItem[];
}

export interface OrderItemInput {
  productId: string;
  quantity: number;
}

export interface CreateOrderPayload {
  customerId?: string;
  items: OrderItemInput[];
  notes?: string;
  paymentMethod?: PaymentMethod;
  paymentTiming?: PaymentTiming;
  idempotencyKey?: string;
}

export type ConfirmOrderPayload =
  | {
      mode: typeof PAYMENT_CONFIRMATION_MODES.PROCESS_WITHOUT_PAYMENT;
      paymentMethod?: PaymentMethod;
      notes?: string;
    }
  | {
      mode: typeof PAYMENT_CONFIRMATION_MODES.VERIFY_PAYMENT;
      paymentId?: string;
      method?: PaymentMethod;
      reference?: string;
      notes?: string;
    };

export interface UpdateOrderStatusPayload {
  status: OrderStatus;
  reason?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface OrderListParams {
  status?: OrderStatus;
  search?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedOrdersResponse {
  orders: Order[];
  pagination: PaginationMeta;
}

export interface SocketOrderCreatedEvent {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  totalPaise?: number;
  customerName?: string;
  createdAt?: string;
}

export interface SocketOrderAwaitingEvent {
  orderId?: string;
  orderNumber?: string;
  count?: number;
  message?: string;
}

export interface SocketOrderStatusChangedEvent {
  orderId: string;
  orderNumber: string;
  previousStatus?: OrderStatus;
  status: OrderStatus;
  reason?: string;
  updatedAt?: string;
}

export interface OrderSocketEvent {
  type:
    | "order:created"
    | "order:awaiting_confirmation"
    | "order:confirmed"
    | "order:status_changed";
  payload:
    | SocketOrderCreatedEvent
    | SocketOrderAwaitingEvent
    | SocketOrderStatusChangedEvent;
  receivedAt: number;
}

export const PAYMENT_METHODS = {
  CASH: "CASH",
  UPI_MANUAL: "UPI_MANUAL",
} as const;

export type PaymentMethod =
  (typeof PAYMENT_METHODS)[keyof typeof PAYMENT_METHODS];

export const PAYMENT_STATUSES = {
  UNPAID: "UNPAID",
  SUBMITTED: "SUBMITTED",
  VERIFIED: "VERIFIED",
  REJECTED: "REJECTED",
  REFUNDED: "REFUNDED",
} as const;

export type PaymentStatus =
  (typeof PAYMENT_STATUSES)[keyof typeof PAYMENT_STATUSES];

export const PAYMENT_TIMINGS = {
  PREPAID: "PREPAID",
  PAY_AFTER_DELIVERY: "PAY_AFTER_DELIVERY",
} as const;

export type PaymentTiming =
  (typeof PAYMENT_TIMINGS)[keyof typeof PAYMENT_TIMINGS];

export const PAYMENT_CONFIRMATION_MODES = {
  VERIFY_PAYMENT: "VERIFY_PAYMENT",
  PROCESS_WITHOUT_PAYMENT: "PROCESS_WITHOUT_PAYMENT",
} as const;

export type PaymentConfirmationMode =
  (typeof PAYMENT_CONFIRMATION_MODES)[keyof typeof PAYMENT_CONFIRMATION_MODES];

export interface SocketPaymentSubmittedEvent {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  method: PaymentMethod;
  amountPaise: number;
  status: PaymentStatus;
  hasProof: boolean;
  reference?: string;
  submittedByRole: UserRole;
  createdAt: string;
}

export interface SocketPaymentVerifiedEvent {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  method: PaymentMethod;
  amountPaise: number;
  status: PaymentStatus;
  verifiedByName?: string;
  verifiedAt: string;
}

export interface SocketPaymentRejectedEvent {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  method: PaymentMethod;
  amountPaise: number;
  status: PaymentStatus;
  rejectionReason: string;
  verifiedAt: string;
}

export interface PaymentSocketEvent {
  type: "payment:submitted" | "payment:verified" | "payment:rejected";
  payload:
    | SocketPaymentSubmittedEvent
    | SocketPaymentVerifiedEvent
    | SocketPaymentRejectedEvent;
  receivedAt: number;
}

export interface PaymentOrderSummary {
  id?: string;
  _id?: string;
  orderNumber: string;
  totalPaise?: number;
  status?: OrderStatus;
}

export interface PaymentUserSummary {
  id?: string;
  _id?: string;
  name: string;
  email?: string;
  role?: UserRole;
}

export interface PaymentProofMetadata {
  mimeType: string;
  sizeBytes: number;
  originalName: string;
  uploadedAt: string;
}

export interface Payment {
  id: string;
  _id?: string;
  orderId: string | PaymentOrderSummary;
  order?: PaymentOrderSummary | null;
  orderNumber?: string;
  orderTotalPaise?: number;
  orderStatus?: OrderStatus;
  method: PaymentMethod;
  amountPaise: number;
  reference?: string;
  status: PaymentStatus;
  submittedByUserId?: string;
  submittedByRole?: UserRole;
  submittedAt?: string;
  verifiedBy?: string | PaymentUserSummary | null;
  verifiedByUser?: PaymentUserSummary | null;
  verifiedByName?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  notes?: string;
  hasProof?: boolean;
  proofUrl?: string;
  proof?: PaymentProofMetadata;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentPayload {
  method: PaymentMethod;
  amountPaise?: number;
  reference?: string;
  notes?: string;
  markVerified?: boolean;
}

export interface CustomerSubmitPaymentPayload {
  method: PaymentMethod;
  reference?: string;
  notes?: string;
}

export interface VerifyPaymentPayload {
  status: Extract<PaymentStatus, "VERIFIED" | "REJECTED">;
  rejectionReason?: string;
  notes?: string;
}

export interface PaymentListParams {
  status?: PaymentStatus;
  method?: PaymentMethod;
  orderId?: string;
  hasProof?: boolean;
  page?: number;
  limit?: number;
}

export interface PaginatedPaymentsResponse {
  payments: Payment[];
  pagination: PaginationMeta;
}

export interface AuditLogActorSummary {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
  role?: UserRole;
}

export interface AuditLogEntry {
  id: string;
  _id?: string;
  actorUserId: string | AuditLogActorSummary;
  actor?: AuditLogActorSummary | null;
  action: string;
  entityType: string;
  entityId: string;
  safeMetadata?: Record<string, unknown>;
  timestamp: string;
}

export type AuditLogPagination = PaginationMeta;

export interface AuditLogListResponse {
  logs: AuditLogEntry[];
  pagination: AuditLogPagination;
}

export interface AuditLogListParams {
  action?: string;
  entityType?: string;
  entityId?: string;
  page?: number;
  limit?: number;
}

export interface DashboardRecentOrder {
  id: string;
  _id?: string;
  orderNumber: string;
  customerName?: string;
  customer?: OrderCustomerSummary | null;
  customerId?: string | OrderCustomerSummary;
  itemCount?: number;
  totalPaise: number;
  status: OrderStatus;
  createdAt: string;
}

export interface DashboardSummary {
  pendingConfirmationCount: number;
  activeKitchenCount: number;
  todayOrdersCount: number;
  todaySalesPaise: number;
  verifiedPaymentsTodayPaise: number;
  pendingPaymentsCount: number;
  customersCount: number;
  availableMenuItemsCount: number;
  activeStaffCount: number;
  orderStatusBreakdown: Partial<Record<OrderStatus, number>>;
  recentOrders: DashboardRecentOrder[];
}
