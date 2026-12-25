import { env } from "./env";
import type {
  ApiErrorPayload,
  ApiResponse,
  AuditLogEntry,
  AuditLogListParams,
  AuditLogListResponse,
  AuditLogPagination,
  AuthUser,
  AuthUserEnvelope,
  Category,
  ConfirmOrderPayload,
  CreateCategoryPayload,
  CreateCustomerPayload,
  CreateOrderPayload,
  CreatePaymentPayload,
  CreateProductPayload,
  CreateUserPayload,
  Customer,
  CustomerDetail,
  CustomerOrderHistoryItem,
  CustomerSubmitPaymentPayload,
  DashboardRecentOrder,
  DashboardSummary,
  LoginPayload,
  ManagedUser,
  Order,
  OrderListParams,
  PaginatedOrdersResponse,
  PaginatedPaymentsResponse,
  PaginationMeta,
  Payment,
  PaymentListParams,
  Product,
  ProductListParams,
  SendOtpPayload,
  SendOtpResponse,
  UpdateCategoryPayload,
  UpdateCustomerMePayload,
  UpdateOrderStatusPayload,
  UpdateProductPayload,
  UserListParams,
  VerifyOtpRegisterPayload,
  VerifyPaymentPayload,
} from "./types";
import type { UserRole } from "./roles";

export const API_ENDPOINTS = {
  AUTH_LOGIN: "/auth/login",
  AUTH_LOGOUT: "/auth/logout",
  AUTH_REFRESH: "/auth/refresh",
  AUTH_ME: "/auth/me",
  AUTH_CUSTOMER_SEND_OTP: "/auth/customer/send-otp",
  AUTH_CUSTOMER_VERIFY_OTP: "/auth/customer/verify-otp",
  CATEGORIES: "/categories",
  PRODUCTS: "/products",
  USERS: "/users",
  CUSTOMERS: "/customers",
  CUSTOMERS_ME: "/customers/me",
  ORDERS: "/orders",
  PAYMENTS: "/payments",
  AUDIT_LOGS: "/audit-logs",
  DASHBOARD_SUMMARY: "/dashboard/summary",
} as const;

export const HTTP_STATUS = {
  NO_CONTENT: 204,
  UNAUTHORIZED: 401,
} as const;

const NO_REFRESH_PATHS: readonly string[] = [
  API_ENDPOINTS.AUTH_LOGIN,
  API_ENDPOINTS.AUTH_REFRESH,
  API_ENDPOINTS.AUTH_CUSTOMER_SEND_OTP,
  API_ENDPOINTS.AUTH_CUSTOMER_VERIFY_OTP,
];

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let inFlightRefresh: Promise<boolean> | null = null;

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isApiErrorPayload(value: unknown): value is ApiErrorPayload {
  return (
    isObjectRecord(value) &&
    value.success === false &&
    isObjectRecord(value.error) &&
    typeof value.error.message === "string"
  );
}

function isApiSuccessPayload<T>(value: unknown): value is ApiResponse<T> {
  return isObjectRecord(value) && value.success === true && "data" in value;
}

async function parseResponseBody(response: Response): Promise<unknown> {
  if (response.status === HTTP_STATUS.NO_CONTENT) {
    return null;
  }

  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function buildApiError(response: Response, body: unknown): ApiError {
  if (isApiErrorPayload(body)) {
    return new ApiError(
      body.error.message,
      response.status,
      body.error.code || "API_ERROR",
      body.error.details
    );
  }

  return new ApiError(
    response.statusText || "Request failed",
    response.status,
    "API_ERROR"
  );
}

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${env.apiUrl}${normalizedPath}`;
}

async function performRefresh(): Promise<boolean> {
  try {
    const response = await fetch(buildUrl(API_ENDPOINTS.AUTH_REFRESH), {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
    });
    return response.ok;
  } catch {
    return false;
  }
}

function refreshSessionOnce(): Promise<boolean> {
  if (!inFlightRefresh) {
    inFlightRefresh = performRefresh().finally(() => {
      inFlightRefresh = null;
    });
  }
  return inFlightRefresh;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  allowRefresh = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  const hasJsonBody =
    options.body !== undefined && !(options.body instanceof FormData);
  if (hasJsonBody && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path), {
      ...options,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError(
      "Unable to reach the server. Please verify the API is running and try again.",
      0,
      "NETWORK_ERROR"
    );
  }

  const canAttemptRefresh =
    allowRefresh &&
    response.status === HTTP_STATUS.UNAUTHORIZED &&
    !NO_REFRESH_PATHS.includes(path);

  if (canAttemptRefresh) {
    const refreshed = await refreshSessionOnce();
    if (refreshed) {
      return apiRequest<T>(path, options, false);
    }
  }

  const body = await parseResponseBody(response);

  if (!response.ok) {
    throw buildApiError(response, body);
  }

  if (isApiSuccessPayload<T>(body)) {
    return body.data;
  }

  return body as T;
}

function extractAuthUser(payload: AuthUser | AuthUserEnvelope): AuthUser {
  if ("user" in payload) {
    return payload.user;
  }
  return payload;
}

function buildQueryString(
  params: Record<string, string | number | boolean | undefined>
): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

function extractList<T>(payload: unknown, key: string): T[] {
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  if (isObjectRecord(payload) && Array.isArray(payload[key])) {
    return payload[key] as T[];
  }
  return [];
}

function extractItem<T>(payload: unknown, key: string): T {
  if (isObjectRecord(payload) && key in payload && payload[key] !== undefined) {
    return payload[key] as T;
  }
  return payload as T;
}

function normalizeId<T extends { id?: string; _id?: string }>(
  item: T
): T & { id: string } {
  const resolvedId = item.id ?? item._id ?? "";
  return { ...item, id: resolvedId };
}

function extractPagination(
  data: unknown,
  itemCount: number,
  fallbackPage = 1,
  fallbackLimit = 25
): PaginationMeta {
  const paginationSource =
    isObjectRecord(data) && isObjectRecord(data.pagination)
      ? (data.pagination as Partial<PaginationMeta>)
      : {};

  const total =
    typeof paginationSource.total === "number"
      ? paginationSource.total
      : itemCount;
  const limit =
    typeof paginationSource.limit === "number" && paginationSource.limit > 0
      ? paginationSource.limit
      : fallbackLimit;
  const page =
    typeof paginationSource.page === "number" && paginationSource.page > 0
      ? paginationSource.page
      : fallbackPage;
  const totalPages =
    typeof paginationSource.totalPages === "number" &&
    paginationSource.totalPages > 0
      ? paginationSource.totalPages
      : Math.max(1, Math.ceil(total / limit));

  return { page, limit, total, totalPages };
}

export const authApi = {
  async login(payload: LoginPayload): Promise<AuthUser> {
    const data = await apiRequest<AuthUser | AuthUserEnvelope>(
      API_ENDPOINTS.AUTH_LOGIN,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      false
    );
    return extractAuthUser(data);
  },

  async logout(): Promise<void> {
    await apiRequest<void>(
      API_ENDPOINTS.AUTH_LOGOUT,
      {
        method: "POST",
      },
      false
    );
  },

  async me(): Promise<AuthUser> {
    const data = await apiRequest<AuthUser | AuthUserEnvelope>(
      API_ENDPOINTS.AUTH_ME,
      {
        method: "GET",
      }
    );
    return extractAuthUser(data);
  },

  async refresh(): Promise<void> {
    await apiRequest<void>(
      API_ENDPOINTS.AUTH_REFRESH,
      {
        method: "POST",
      },
      false
    );
  },

  async sendCustomerOtp(payload: SendOtpPayload): Promise<SendOtpResponse> {
    return apiRequest<SendOtpResponse>(
      API_ENDPOINTS.AUTH_CUSTOMER_SEND_OTP,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      false
    );
  },

  async verifyCustomerOtpAndRegister(
    payload: VerifyOtpRegisterPayload
  ): Promise<AuthUser> {
    const data = await apiRequest<AuthUser | AuthUserEnvelope>(
      API_ENDPOINTS.AUTH_CUSTOMER_VERIFY_OTP,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      false
    );
    return extractAuthUser(data);
  },
};

export const categoriesApi = {
  async list(activeOnly?: boolean): Promise<Category[]> {
    const query = buildQueryString({
      activeOnly: activeOnly !== undefined ? activeOnly : undefined,
    });
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.CATEGORIES}${query}`,
      {
        method: "GET",
      }
    );
    return extractList<Category>(data, "categories").map(normalizeId);
  },

  async create(payload: CreateCategoryPayload): Promise<Category> {
    const data = await apiRequest<unknown>(API_ENDPOINTS.CATEGORIES, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return normalizeId(extractItem<Category>(data, "category"));
  },

  async update(
    id: string,
    payload: UpdateCategoryPayload
  ): Promise<Category> {
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.CATEGORIES}/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    return normalizeId(extractItem<Category>(data, "category"));
  },
};

export const productsApi = {
  async list(params?: ProductListParams): Promise<Product[]> {
    const query = buildQueryString({
      search: params?.search?.trim(),
      categoryId: params?.categoryId,
      available: params?.isAvailable,
    });
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.PRODUCTS}${query}`, {
      method: "GET",
    });
    return extractList<Product>(data, "products").map(normalizeId);
  },

  async create(payload: CreateProductPayload): Promise<Product> {
    const data = await apiRequest<unknown>(API_ENDPOINTS.PRODUCTS, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return normalizeId(extractItem<Product>(data, "product"));
  },

  async update(id: string, payload: UpdateProductPayload): Promise<Product> {
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.PRODUCTS}/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    return normalizeId(extractItem<Product>(data, "product"));
  },

  async archive(id: string): Promise<void> {
    await apiRequest<void>(`${API_ENDPOINTS.PRODUCTS}/${id}`, {
      method: "DELETE",
    });
  },
};

export const usersApi = {
  async list(params?: UserListParams): Promise<ManagedUser[]> {
    const query = buildQueryString({
      role: params?.role,
      active: params?.isActive,
    });
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.USERS}${query}`, {
      method: "GET",
    });
    return extractList<ManagedUser>(data, "users").map(normalizeId);
  },

  async create(payload: CreateUserPayload): Promise<ManagedUser> {
    const data = await apiRequest<unknown>(API_ENDPOINTS.USERS, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return normalizeId(extractItem<ManagedUser>(data, "user"));
  },

  async updateRole(id: string, role: UserRole): Promise<ManagedUser> {
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.USERS}/${id}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    });
    return normalizeId(extractItem<ManagedUser>(data, "user"));
  },

  async updateActive(id: string, isActive: boolean): Promise<ManagedUser> {
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.USERS}/${id}/active`,
      {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }
    );
    return normalizeId(extractItem<ManagedUser>(data, "user"));
  },
};

export const customersApi = {
  async getMe(): Promise<Customer> {
    const data = await apiRequest<unknown>(API_ENDPOINTS.CUSTOMERS_ME, {
      method: "GET",
    });
    return normalizeId(extractItem<Customer>(data, "customer"));
  },

  async updateMe(payload: UpdateCustomerMePayload): Promise<Customer> {
    const data = await apiRequest<unknown>(API_ENDPOINTS.CUSTOMERS_ME, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    return normalizeId(extractItem<Customer>(data, "customer"));
  },

  async list(search?: string): Promise<Customer[]> {
    const query = buildQueryString({
      search: search?.trim(),
    });
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.CUSTOMERS}${query}`,
      {
        method: "GET",
      }
    );
    return extractList<Customer>(data, "customers").map(normalizeId);
  },

  async create(payload: CreateCustomerPayload): Promise<Customer> {
    const data = await apiRequest<unknown>(API_ENDPOINTS.CUSTOMERS, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return normalizeId(extractItem<Customer>(data, "customer"));
  },

  async getById(id: string): Promise<CustomerDetail> {
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.CUSTOMERS}/${id}`, {
      method: "GET",
    });
    if (isObjectRecord(data) && "customer" in data) {
      const customerRecord = isObjectRecord(data.customer) ? data.customer : {};
      const customer = normalizeId(customerRecord as unknown as Customer);
      const rawOrders = Array.isArray(customerRecord.recentOrders)
        ? customerRecord.recentOrders
        : Array.isArray(data.recentOrders)
          ? data.recentOrders
          : Array.isArray(data.orders)
            ? data.orders
            : [];
      const orders = (rawOrders as CustomerOrderHistoryItem[]).map(normalizeId);
      return { customer, orders };
    }
    const fallbackRecord = isObjectRecord(data) ? data : {};
    const rawOrders = Array.isArray(fallbackRecord.recentOrders)
      ? fallbackRecord.recentOrders
      : Array.isArray(fallbackRecord.orders)
        ? fallbackRecord.orders
        : [];
    return {
      customer: normalizeId(data as Customer),
      orders: (rawOrders as CustomerOrderHistoryItem[]).map(normalizeId),
    };
  },
};

export const ordersApi = {
  async list<T extends { id?: string; _id?: string } = Order>(
    params?: OrderListParams
  ): Promise<Array<T & { id: string }>> {
    const query = buildQueryString({
      status: params?.status,
      search: params?.search?.trim(),
      page: params?.page,
      limit: params?.limit,
    });
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.ORDERS}${query}`, {
      method: "GET",
    });
    return extractList<T>(data, "orders").map(normalizeId);
  },

  async listPaginated(
    params?: OrderListParams
  ): Promise<PaginatedOrdersResponse> {
    const query = buildQueryString({
      status: params?.status,
      search: params?.search?.trim(),
      page: params?.page,
      limit: params?.limit,
    });
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.ORDERS}${query}`, {
      method: "GET",
    });
    const orders = extractList<Order>(data, "orders").map(normalizeId);
    const pagination = extractPagination(
      data,
      orders.length,
      params?.page ?? 1,
      params?.limit ?? 25
    );
    return { orders, pagination };
  },

  async getById(id: string): Promise<Order> {
    const data = await apiRequest<unknown>(`${API_ENDPOINTS.ORDERS}/${id}`, {
      method: "GET",
    });
    return normalizeId(extractItem<Order>(data, "order"));
  },

  async create(payload: CreateOrderPayload): Promise<Order> {
    const data = await apiRequest<unknown>(API_ENDPOINTS.ORDERS, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return normalizeId(extractItem<Order>(data, "order"));
  },

  async updateStatus(
    id: string,
    payload: UpdateOrderStatusPayload
  ): Promise<Order> {
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.ORDERS}/${id}/status`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
    return normalizeId(extractItem<Order>(data, "order"));
  },

  async confirm(id: string, payload: ConfirmOrderPayload): Promise<Order> {
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.ORDERS}/${id}/confirm`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    return normalizeId(extractItem<Order>(data, "order"));
  },
};

export const paymentsApi = {
  async list(params?: PaymentListParams): Promise<Payment[]> {
    const query = buildQueryString({
      status: params?.status,
      method: params?.method,
      orderId: params?.orderId,
      hasProof: params?.hasProof,
      page: params?.page,
      limit: params?.limit,
    });
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.PAYMENTS}${query}`,
      {
        method: "GET",
      }
    );
    return extractList<Payment>(data, "payments").map(normalizeId);
  },

  async listPaginated(
    params?: PaymentListParams
  ): Promise<PaginatedPaymentsResponse> {
    const query = buildQueryString({
      status: params?.status,
      method: params?.method,
      orderId: params?.orderId,
      hasProof: params?.hasProof,
      page: params?.page,
      limit: params?.limit,
    });
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.PAYMENTS}${query}`,
      {
        method: "GET",
      }
    );
    const payments = extractList<Payment>(data, "payments").map(normalizeId);
    const pagination = extractPagination(
      data,
      payments.length,
      params?.page ?? 1,
      params?.limit ?? 25
    );
    return { payments, pagination };
  },

  async listForOrder(orderId: string): Promise<Payment[]> {
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.ORDERS}/${orderId}${API_ENDPOINTS.PAYMENTS}`,
      {
        method: "GET",
      }
    );
    return extractList<Payment>(data, "payments").map(normalizeId);
  },

  async submitCustomerPayment(
    orderId: string,
    payload: FormData | CustomerSubmitPaymentPayload
  ): Promise<Payment> {
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.ORDERS}/${orderId}${API_ENDPOINTS.PAYMENTS}/submit`,
      {
        method: "POST",
        body: payload instanceof FormData ? payload : JSON.stringify(payload),
      }
    );
    return normalizeId(extractItem<Payment>(data, "payment"));
  },

  async recordForOrder(
    orderId: string,
    payload: FormData | CreatePaymentPayload
  ): Promise<Payment> {
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.ORDERS}/${orderId}${API_ENDPOINTS.PAYMENTS}`,
      {
        method: "POST",
        body: payload instanceof FormData ? payload : JSON.stringify(payload),
      }
    );
    return normalizeId(extractItem<Payment>(data, "payment"));
  },

  getProofUrl(paymentId: string): string {
    return `${env.apiUrl}${API_ENDPOINTS.PAYMENTS}/${paymentId}/proof`;
  },

  async verify(
    paymentId: string,
    payload: VerifyPaymentPayload
  ): Promise<Payment> {
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.PAYMENTS}/${paymentId}/verify`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
    return normalizeId(extractItem<Payment>(data, "payment"));
  },
};

export const auditLogsApi = {
  async list(params?: AuditLogListParams): Promise<AuditLogListResponse> {
    const query = buildQueryString({
      action: params?.action?.trim(),
      entityType: params?.entityType?.trim(),
      entityId: params?.entityId?.trim(),
      page: params?.page,
      limit: params?.limit,
    });
    const data = await apiRequest<unknown>(
      `${API_ENDPOINTS.AUDIT_LOGS}${query}`,
      {
        method: "GET",
      }
    );

    const rawLogs = Array.isArray(data)
      ? (data as AuditLogEntry[])
      : isObjectRecord(data) && Array.isArray(data.logs)
        ? (data.logs as AuditLogEntry[])
        : isObjectRecord(data) && Array.isArray(data.auditLogs)
          ? (data.auditLogs as AuditLogEntry[])
          : [];

    return {
      logs: rawLogs.map(normalizeId),
      pagination: extractPagination(
        data,
        rawLogs.length,
        params?.page ?? 1,
        params?.limit ?? 20
      ),
    };
  },
};

export const dashboardApi = {
  async getSummary(): Promise<DashboardSummary> {
    const data = await apiRequest<unknown>(API_ENDPOINTS.DASHBOARD_SUMMARY, {
      method: "GET",
    });
    const payload =
      isObjectRecord(data) && isObjectRecord(data.summary) ? data.summary : data;
    const record = isObjectRecord(payload) ? payload : {};

    const recentRaw = Array.isArray(record.recentOrders)
      ? (record.recentOrders as DashboardRecentOrder[])
      : [];

    return {
      pendingConfirmationCount:
        typeof record.pendingConfirmationCount === "number"
          ? record.pendingConfirmationCount
          : 0,
      activeKitchenCount:
        typeof record.activeKitchenCount === "number"
          ? record.activeKitchenCount
          : 0,
      todayOrdersCount:
        typeof record.todayOrdersCount === "number"
          ? record.todayOrdersCount
          : 0,
      todaySalesPaise:
        typeof record.todaySalesPaise === "number" ? record.todaySalesPaise : 0,
      verifiedPaymentsTodayPaise:
        typeof record.verifiedPaymentsTodayPaise === "number"
          ? record.verifiedPaymentsTodayPaise
          : 0,
      pendingPaymentsCount:
        typeof record.pendingPaymentsCount === "number"
          ? record.pendingPaymentsCount
          : 0,
      customersCount:
        typeof record.totalCustomersCount === "number"
          ? record.totalCustomersCount
          : typeof record.customersCount === "number"
            ? record.customersCount
            : 0,
      availableMenuItemsCount:
        typeof record.availableProductsCount === "number"
          ? record.availableProductsCount
          : typeof record.availableMenuItemsCount === "number"
            ? record.availableMenuItemsCount
            : 0,
      activeStaffCount:
        typeof record.activeStaffCount === "number"
          ? record.activeStaffCount
          : 0,
      orderStatusBreakdown: isObjectRecord(record.ordersByStatus)
        ? (record.ordersByStatus as DashboardSummary["orderStatusBreakdown"])
        : isObjectRecord(record.orderStatusBreakdown)
          ? (record.orderStatusBreakdown as DashboardSummary["orderStatusBreakdown"])
          : {},
      recentOrders: recentRaw.map(normalizeId),
    };
  },
};
