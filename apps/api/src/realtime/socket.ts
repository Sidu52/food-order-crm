import type { Server as HttpServer } from "node:http";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { env } from "../config/env";
import type { OrderStatus } from "../constants/orderStatus";
import type { PaymentMethod, PaymentStatus } from "../constants/payment";
import { ROLES, type UserRole } from "../constants/roles";
import { User } from "../modules/users/user.model";

interface AccessTokenPayload extends JwtPayload {
  sub: string;
  role: UserRole;
  type: "access";
}

export interface SocketUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export interface KitchenOrderItemPayload {
  nameSnapshot: string;
  quantity: number;
}

export interface KitchenOrderPayload {
  id: string;
  orderNumber: string;
  items: KitchenOrderItemPayload[];
  notes?: string;
  status: OrderStatus;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface OrderCreatedEmitInput {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  totalPaise: number;
  createdAt: Date | string;
  itemCount: number;
  customerUserId?: string;
}

export interface OrderStatusChangedEmitInput {
  orderId: string;
  orderNumber: string;
  previousStatus: OrderStatus;
  status: OrderStatus;
  updatedAt: Date | string;
  changedByRole: UserRole;
  customerUserId?: string;
}

export interface OrderCreatedEvent {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  totalPaise: number;
  createdAt: Date | string;
  itemCount: number;
}

export interface OrderAwaitingConfirmationEvent {
  orderNumber: string;
  itemCount: number;
  createdAt: Date | string;
}

export interface OrderStatusChangedEvent {
  orderId: string;
  orderNumber: string;
  previousStatus: OrderStatus;
  status: OrderStatus;
  updatedAt: Date | string;
  changedByRole: UserRole;
}

export interface PaymentSubmittedEvent {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  method: PaymentMethod;
  amountPaise: number;
  status: PaymentStatus;
  hasProof: boolean;
  reference?: string;
  submittedByRole: UserRole;
  createdAt: Date | string;
}

export interface PaymentSubmittedEmitInput extends PaymentSubmittedEvent {
  customerUserId?: string;
}

export interface PaymentVerifiedEvent {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  method: PaymentMethod;
  amountPaise: number;
  status: PaymentStatus;
  verifiedByName?: string;
  verifiedAt: Date | string;
}

export interface PaymentVerifiedEmitInput extends PaymentVerifiedEvent {
  customerUserId?: string;
}

export interface PaymentRejectedEvent {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  method: PaymentMethod;
  amountPaise: number;
  status: PaymentStatus;
  rejectionReason: string;
  verifiedAt: Date | string;
}

export interface PaymentRejectedEmitInput extends PaymentRejectedEvent {
  customerUserId?: string;
}

interface ServerToClientEvents {
  "order:created": (payload: OrderCreatedEvent) => void;
  "order:awaiting_confirmation": (payload: OrderAwaitingConfirmationEvent) => void;
  "order:confirmed": (payload: KitchenOrderPayload) => void;
  "order:status_changed": (payload: OrderStatusChangedEvent) => void;
  "payment:submitted": (payload: PaymentSubmittedEvent) => void;
  "payment:verified": (payload: PaymentVerifiedEvent) => void;
  "payment:rejected": (payload: PaymentRejectedEvent) => void;
}

interface AuthenticatedSocketData {
  user: SocketUser;
}

type AppSocket = Socket<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  AuthenticatedSocketData
>;

let io: SocketIOServer<
  Record<string, never>,
  ServerToClientEvents,
  Record<string, never>,
  AuthenticatedSocketData
> | null = null;

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) {
    return cookies;
  }

  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) {
      continue;
    }
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }

  return cookies;
}

function extractSocketAccessToken(socket: AppSocket): string | undefined {
  const cookies = parseCookieHeader(socket.handshake.headers.cookie);
  const cookieToken = cookies[env.COOKIE_ACCESS_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  const authToken = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
  if (typeof authToken === "string" && authToken.trim().length > 0) {
    return authToken.trim();
  }

  return undefined;
}

function roleRoom(role: UserRole): string {
  return `role:${role}`;
}

function userRoom(userId: string): string {
  return `user:${userId}`;
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer<
    Record<string, never>,
    ServerToClientEvents,
    Record<string, never>,
    AuthenticatedSocketData
  >(httpServer, {
    cors: {
      origin: env.FRONTEND_URL,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = extractSocketAccessToken(socket);
    if (!token) {
      next(new Error("UNAUTHORIZED"));
      return;
    }

    let payload: AccessTokenPayload;
    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
      if (
        typeof decoded !== "object" ||
        decoded === null ||
        decoded.type !== "access" ||
        typeof decoded.sub !== "string"
      ) {
        next(new Error("INVALID_TOKEN"));
        return;
      }
      payload = decoded as AccessTokenPayload;
    } catch {
      next(new Error("INVALID_TOKEN"));
      return;
    }

    try {
      const user = await User.findById(payload.sub).select("name email role isActive");
      if (!user || !user.isActive) {
        next(new Error("UNAUTHORIZED"));
        return;
      }

      socket.data.user = {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      };
      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    void socket.join(roleRoom(user.role));
    void socket.join(userRoom(user.id));
  });

  return io;
}

export function emitOrderCreated(payload: OrderCreatedEmitInput): void {
  if (!io) {
    return;
  }

  const { customerUserId, ...eventData } = payload;

  let mgmtEmitter = io.to(roleRoom(ROLES.ADMIN)).to(roleRoom(ROLES.MANAGER));
  if (customerUserId) {
    mgmtEmitter = mgmtEmitter.to(userRoom(customerUserId));
  }
  mgmtEmitter.emit("order:created", eventData);

  // Kitchen receives NO PII and NO prices before confirmation.
  io.to(roleRoom(ROLES.KITCHEN_STAFF)).emit("order:awaiting_confirmation", {
    orderNumber: payload.orderNumber,
    itemCount: payload.itemCount,
    createdAt: payload.createdAt,
  });
}

export function emitOrderConfirmed(
  kitchenOrderPayload: KitchenOrderPayload,
  customerUserId?: string
): void {
  if (!io) {
    return;
  }

  let emitter = io
    .to(roleRoom(ROLES.KITCHEN_STAFF))
    .to(roleRoom(ROLES.ADMIN))
    .to(roleRoom(ROLES.MANAGER));

  if (customerUserId) {
    emitter = emitter.to(userRoom(customerUserId));
  }

  emitter.emit("order:confirmed", kitchenOrderPayload);
}

export function emitOrderStatusChanged(payload: OrderStatusChangedEmitInput): void {
  if (!io) {
    return;
  }

  const { customerUserId, ...eventData } = payload;

  let emitter = io
    .to(roleRoom(ROLES.ADMIN))
    .to(roleRoom(ROLES.MANAGER))
    .to(roleRoom(ROLES.KITCHEN_STAFF));

  if (customerUserId) {
    emitter = emitter.to(userRoom(customerUserId));
  }

  emitter.emit("order:status_changed", eventData);
}

/**
 * Payment events are strictly scoped to ADMIN, MANAGER, and the owning CUSTOMER.
 * KITCHEN_STAFF is NEVER added to payment socket emissions.
 */
function createPaymentEmitter(customerUserId?: string) {
  if (!io) {
    return null;
  }

  let emitter = io.to(roleRoom(ROLES.ADMIN)).to(roleRoom(ROLES.MANAGER));
  if (customerUserId) {
    emitter = emitter.to(userRoom(customerUserId));
  }
  return emitter;
}

export function emitPaymentSubmitted(payload: PaymentSubmittedEmitInput): void {
  const { customerUserId, ...eventData } = payload;
  createPaymentEmitter(customerUserId)?.emit("payment:submitted", eventData);
}

export function emitPaymentVerified(payload: PaymentVerifiedEmitInput): void {
  const { customerUserId, ...eventData } = payload;
  createPaymentEmitter(customerUserId)?.emit("payment:verified", eventData);
}

export function emitPaymentRejected(payload: PaymentRejectedEmitInput): void {
  const { customerUserId, ...eventData } = payload;
  createPaymentEmitter(customerUserId)?.emit("payment:rejected", eventData);
}
