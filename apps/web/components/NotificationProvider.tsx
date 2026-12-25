"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { ORDER_STATUS_LABELS } from "@/lib/orders";
import { PAYMENT_METHOD_LABELS } from "@/lib/payments";
import { ROLES } from "@/lib/roles";
import { disconnectSocket, getSocket, SOCKET_EVENTS } from "@/lib/socket";
import type {
  OrderSocketEvent,
  PaymentSocketEvent,
  SocketOrderAwaitingEvent,
  SocketOrderCreatedEvent,
  SocketOrderStatusChangedEvent,
  SocketPaymentRejectedEvent,
  SocketPaymentSubmittedEvent,
  SocketPaymentVerifiedEvent,
} from "@/lib/types";

type OrderEventListener = (event: OrderSocketEvent) => void;
type PaymentEventListener = (event: PaymentSocketEvent) => void;

type ToastVariant = "info" | "success" | "warning";

interface ToastItem {
  id: string;
  title: string;
  message: string;
  variant: ToastVariant;
}

interface NotificationContextValue {
  isConnected: boolean;
  lastOrderEvent: OrderSocketEvent | null;
  awaitingConfirmationCount: number;
  clearAwaitingConfirmationCount: () => void;
  subscribeOrderEvents: (listener: OrderEventListener) => () => void;
  subscribePaymentEvents: (listener: PaymentEventListener) => () => void;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined
);

const TOAST_TTL_MS = 6000;

const TOAST_STYLES: Record<ToastVariant, string> = {
  info: "border-amber-200 bg-white dark:border-amber-800/70 dark:bg-slate-900 text-slate-900 dark:text-slate-100",
  success:
    "border-emerald-200 bg-white dark:border-emerald-800/70 dark:bg-slate-900 text-slate-900 dark:text-slate-100",
  warning:
    "border-orange-200 bg-white dark:border-orange-800/70 dark:bg-slate-900 text-slate-900 dark:text-slate-100",
};

const TOAST_DOT_STYLES: Record<ToastVariant, string> = {
  info: "bg-amber-500",
  success: "bg-emerald-500",
  warning: "bg-orange-500",
};

function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const context = new AudioCtx();
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(660, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(
      880,
      context.currentTime + 0.12
    );

    gain.gain.setValueAtTime(0.001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.25);

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start();
    oscillator.stop(context.currentTime + 0.26);
    oscillator.onended = () => {
      void context.close().catch(() => undefined);
    };
  } catch {
    // Ignore audio errors when autoplay is blocked or Web Audio is unavailable.
  }
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const isCustomerRoute = pathname?.startsWith("/customer") ?? false;
  const [isConnected, setIsConnected] = useState(false);
  const [lastOrderEvent, setLastOrderEvent] = useState<OrderSocketEvent | null>(
    null
  );
  const [awaitingConfirmationCount, setAwaitingConfirmationCount] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const listenersRef = useRef<Set<OrderEventListener>>(new Set());
  const paymentListenersRef = useRef<Set<PaymentEventListener>>(new Set());
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (title: string, message: string, variant: ToastVariant = "info") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-4), { id, title, message, variant }]);
      playNotificationChime();

      const timer = setTimeout(() => {
        dismissToast(id);
      }, TOAST_TTL_MS);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const subscribeOrderEvents = useCallback((listener: OrderEventListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const subscribePaymentEvents = useCallback(
    (listener: PaymentEventListener) => {
      paymentListenersRef.current.add(listener);
      return () => {
        paymentListenersRef.current.delete(listener);
      };
    },
    []
  );

  const clearAwaitingConfirmationCount = useCallback(() => {
    setAwaitingConfirmationCount(0);
  }, []);

  const emitEvent = useCallback((event: OrderSocketEvent) => {
    setLastOrderEvent(event);
    for (const listener of listenersRef.current) {
      listener(event);
    }
  }, []);

  const emitPaymentEvent = useCallback((event: PaymentSocketEvent) => {
    for (const listener of paymentListenersRef.current) {
      listener(event);
    }
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      disconnectSocket();
      return;
    }

    let socket;
    try {
      socket = getSocket();
    } catch {
      return;
    }

    const handleConnect = () => setIsConnected(true);
    const handleDisconnect = () => setIsConnected(false);

    const handleOrderCreated = (payload: SocketOrderCreatedEvent) => {
      emitEvent({
        type: SOCKET_EVENTS.ORDER_CREATED,
        payload,
        receivedAt: Date.now(),
      });

      if (user.role === ROLES.ADMIN || user.role === ROLES.MANAGER) {
        pushToast(
          "New Order Received",
          `New order ${payload.orderNumber} awaiting payment verification.`,
          "info"
        );
      } else if (user.role === ROLES.CUSTOMER) {
        pushToast(
          "Order Placed",
          `Your order ${payload.orderNumber} is awaiting confirmation.`,
          "success"
        );
      }
    };

    const handleOrderAwaiting = (payload: SocketOrderAwaitingEvent) => {
      emitEvent({
        type: SOCKET_EVENTS.ORDER_AWAITING_CONFIRMATION,
        payload,
        receivedAt: Date.now(),
      });

      if (user.role === ROLES.KITCHEN_STAFF) {
        setAwaitingConfirmationCount((prev) =>
          typeof payload.count === "number" ? payload.count : prev + 1
        );
        pushToast(
          "Order Awaiting Verification",
          payload.orderNumber
            ? `Order ${payload.orderNumber} is awaiting payment confirmation — do not start yet.`
            : "New order awaiting payment confirmation — do not start cooking yet.",
          "warning"
        );
      } else if (user.role === ROLES.ADMIN || user.role === ROLES.MANAGER) {
        pushToast(
          "Payment Verification Pending",
          payload.orderNumber
            ? `Order ${payload.orderNumber} needs payment verification.`
            : "An order is awaiting payment verification.",
          "warning"
        );
      }
    };

    const handleOrderConfirmed = (payload: SocketOrderStatusChangedEvent) => {
      emitEvent({
        type: SOCKET_EVENTS.ORDER_CONFIRMED,
        payload,
        receivedAt: Date.now(),
      });

      if (user.role === ROLES.KITCHEN_STAFF) {
        setAwaitingConfirmationCount((prev) => (prev > 0 ? prev - 1 : 0));
        pushToast(
          "Order Confirmed",
          `Order ${payload.orderNumber} confirmed and sent to kitchen.`,
          "success"
        );
      } else if (user.role === ROLES.CUSTOMER) {
        pushToast(
          "Order Confirmed",
          `Your order ${payload.orderNumber} has been confirmed and sent to the kitchen.`,
          "success"
        );
      } else {
        pushToast(
          "Order Confirmed",
          `Order ${payload.orderNumber} sent to kitchen queue.`,
          "success"
        );
      }
    };

    const handleOrderStatusChanged = (
      payload: SocketOrderStatusChangedEvent
    ) => {
      emitEvent({
        type: SOCKET_EVENTS.ORDER_STATUS_CHANGED,
        payload,
        receivedAt: Date.now(),
      });

      const statusLabel = ORDER_STATUS_LABELS[payload.status] ?? payload.status;

      if (user.role === ROLES.CUSTOMER) {
        pushToast(
          "Order Update",
          `Your order ${payload.orderNumber} is now ${statusLabel}.`,
          payload.status === "READY" || payload.status === "COMPLETED"
            ? "success"
            : "info"
        );
      } else if (
        user.role === ROLES.ADMIN ||
        user.role === ROLES.MANAGER
      ) {
        pushToast(
          "Order Status Updated",
          `Order ${payload.orderNumber} moved to ${statusLabel}.`,
          "info"
        );
      }
    };

    const handlePaymentSubmitted = (payload: SocketPaymentSubmittedEvent) => {
      emitPaymentEvent({
        type: SOCKET_EVENTS.PAYMENT_SUBMITTED,
        payload,
        receivedAt: Date.now(),
      });

      if (user.role === ROLES.ADMIN || user.role === ROLES.MANAGER) {
        const methodLabel =
          PAYMENT_METHOD_LABELS[payload.method] ?? payload.method;
        pushToast(
          "Payment Proof Submitted",
          `Order ${payload.orderNumber} — ${methodLabel}`,
          "info"
        );
      }
    };

    const handlePaymentVerified = (payload: SocketPaymentVerifiedEvent) => {
      emitPaymentEvent({
        type: SOCKET_EVENTS.PAYMENT_VERIFIED,
        payload,
        receivedAt: Date.now(),
      });

      if (user.role === ROLES.CUSTOMER) {
        pushToast(
          "Payment Verified",
          `Payment for order ${payload.orderNumber} has been verified.`,
          "success"
        );
      }
    };

    const handlePaymentRejected = (payload: SocketPaymentRejectedEvent) => {
      emitPaymentEvent({
        type: SOCKET_EVENTS.PAYMENT_REJECTED,
        payload,
        receivedAt: Date.now(),
      });

      if (user.role === ROLES.CUSTOMER) {
        pushToast(
          "Payment Proof Rejected",
          `Order ${payload.orderNumber}: ${payload.rejectionReason}`,
          "warning"
        );
      }
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on(SOCKET_EVENTS.ORDER_CREATED, handleOrderCreated);
    socket.on(SOCKET_EVENTS.ORDER_AWAITING_CONFIRMATION, handleOrderAwaiting);
    socket.on(SOCKET_EVENTS.ORDER_CONFIRMED, handleOrderConfirmed);
    socket.on(SOCKET_EVENTS.ORDER_STATUS_CHANGED, handleOrderStatusChanged);
    socket.on(SOCKET_EVENTS.PAYMENT_SUBMITTED, handlePaymentSubmitted);
    socket.on(SOCKET_EVENTS.PAYMENT_VERIFIED, handlePaymentVerified);
    socket.on(SOCKET_EVENTS.PAYMENT_REJECTED, handlePaymentRejected);

    if (!socket.connected) {
      socket.connect();
    } else {
      queueMicrotask(() => setIsConnected(true));
    }

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off(SOCKET_EVENTS.ORDER_CREATED, handleOrderCreated);
      socket.off(
        SOCKET_EVENTS.ORDER_AWAITING_CONFIRMATION,
        handleOrderAwaiting
      );
      socket.off(SOCKET_EVENTS.ORDER_CONFIRMED, handleOrderConfirmed);
      socket.off(SOCKET_EVENTS.ORDER_STATUS_CHANGED, handleOrderStatusChanged);
      socket.off(SOCKET_EVENTS.PAYMENT_SUBMITTED, handlePaymentSubmitted);
      socket.off(SOCKET_EVENTS.PAYMENT_VERIFIED, handlePaymentVerified);
      socket.off(SOCKET_EVENTS.PAYMENT_REJECTED, handlePaymentRejected);
      disconnectSocket();
      setIsConnected(false);
    };
  }, [user, emitEvent, emitPaymentEvent, pushToast]);

  const effectiveConnected = Boolean(user) && isConnected;
  const effectiveAwaitingCount = user ? awaitingConfirmationCount : 0;

  const value = useMemo<NotificationContextValue>(
    () => ({
      isConnected: effectiveConnected,
      lastOrderEvent,
      awaitingConfirmationCount: effectiveAwaitingCount,
      clearAwaitingConfirmationCount,
      subscribeOrderEvents,
      subscribePaymentEvents,
    }),
    [
      effectiveConnected,
      lastOrderEvent,
      effectiveAwaitingCount,
      clearAwaitingConfirmationCount,
      subscribeOrderEvents,
      subscribePaymentEvents,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
      {toasts.length > 0 ? (
        <div
          aria-live="polite"
          className={`fixed right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 ${
            isCustomerRoute ? "top-20" : "bottom-4"
          }`}
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rounded-xl border p-3.5 shadow-lg transition-all ${TOAST_STYLES[toast.variant]}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TOAST_DOT_STYLES[toast.variant]}`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{toast.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {toast.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismissToast(toast.id)}
                  className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4"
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
            </div>
          ))}
        </div>
      ) : null}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error(
      "useNotifications must be used within a NotificationProvider."
    );
  }
  return context;
}
