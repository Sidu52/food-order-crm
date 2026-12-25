"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/components/AuthProvider";
import {
  MAX_CART_ITEM_QTY,
  MAX_UTR_LENGTH,
  type CustomerPaymentMethod,
} from "./customerUtils";

const CART_STORAGE_KEY = "food_order_crm_customer_cart_v1";

interface CartState {
  items: Record<string, number>;
  notes: string;
  paymentMethod: CustomerPaymentMethod;
  utrReference: string;
}

interface PersistedCartPayload extends CartState {
  userId: string;
}

export interface ReorderEntry {
  productId: string;
  quantity: number;
}

interface CustomerCartContextValue {
  items: Record<string, number>;
  notes: string;
  paymentMethod: CustomerPaymentMethod;
  utrReference: string;
  totalCount: number;
  isHydrated: boolean;
  updateQuantity: (productId: string, delta: number) => void;
  setQuantity: (productId: string, qty: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  setNotes: (notes: string) => void;
  setPaymentMethod: (method: CustomerPaymentMethod) => void;
  setUtrReference: (utr: string) => void;
  mergeReorderItems: (entries: ReorderEntry[]) => void;
}

const DEFAULT_CART_STATE: CartState = {
  items: {},
  notes: "",
  paymentMethod: "UPI_MANUAL",
  utrReference: "",
};

const CustomerCartContext = createContext<CustomerCartContextValue | undefined>(
  undefined
);

function clampQuantity(qty: number): number {
  if (!Number.isFinite(qty)) return 0;
  const floored = Math.floor(qty);
  if (floored <= 0) return 0;
  return Math.min(MAX_CART_ITEM_QTY, floored);
}

function sanitizeItemsMap(raw: unknown): Record<string, number> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  const clean: Record<string, number> = {};
  for (const [productId, value] of Object.entries(raw)) {
    if (typeof productId === "string" && productId.trim() && typeof value === "number") {
      const clamped = clampQuantity(value);
      if (clamped > 0) {
        clean[productId] = clamped;
      }
    }
  }
  return clean;
}

function clearPersistedCart(): void {
  try {
    window.localStorage.removeItem(CART_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function readPersistedCart(userId: string): CartState {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return DEFAULT_CART_STATE;

    const parsed = JSON.parse(raw) as Partial<PersistedCartPayload>;
    if (!parsed || parsed.userId !== userId) {
      clearPersistedCart();
      return DEFAULT_CART_STATE;
    }

    return {
      items: sanitizeItemsMap(parsed.items),
      notes: typeof parsed.notes === "string" ? parsed.notes : "",
      paymentMethod:
        parsed.paymentMethod === "CASH" || parsed.paymentMethod === "UPI_MANUAL"
          ? parsed.paymentMethod
          : "UPI_MANUAL",
      utrReference:
        typeof parsed.utrReference === "string"
          ? parsed.utrReference.slice(0, MAX_UTR_LENGTH)
          : "",
    };
  } catch {
    clearPersistedCart();
    return DEFAULT_CART_STATE;
  }
}

function writePersistedCart(userId: string, state: CartState): void {
  try {
    const payload: PersistedCartPayload = {
      userId,
      ...state,
    };
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function CustomerCartProvider({ children }: { children: ReactNode }) {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [cartState, setCartState] = useState<CartState>(DEFAULT_CART_STATE);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthLoading) return;
    let active = true;

    queueMicrotask(() => {
      if (!active) return;
      if (!user) {
        clearPersistedCart();
        setCartState(DEFAULT_CART_STATE);
        setHydratedUserId(null);
        return;
      }

      const restored = readPersistedCart(user.id);
      setCartState(restored);
      setHydratedUserId(user.id);
    });

    return () => {
      active = false;
    };
  }, [user, isAuthLoading]);

  useEffect(() => {
    if (!user || hydratedUserId !== user.id) return;
    writePersistedCart(user.id, cartState);
  }, [user, hydratedUserId, cartState]);

  const setQuantity = useCallback((productId: string, qty: number) => {
    const clamped = clampQuantity(qty);
    setCartState((prev) => {
      if (clamped <= 0) {
        if (!(productId in prev.items)) return prev;
        const nextItems = { ...prev.items };
        delete nextItems[productId];
        return { ...prev, items: nextItems };
      }
      return {
        ...prev,
        items: { ...prev.items, [productId]: clamped },
      };
    });
  }, []);

  const updateQuantity = useCallback((productId: string, delta: number) => {
    setCartState((prev) => {
      const current = prev.items[productId] ?? 0;
      const clamped = clampQuantity(current + delta);
      if (clamped <= 0) {
        if (!(productId in prev.items)) return prev;
        const nextItems = { ...prev.items };
        delete nextItems[productId];
        return { ...prev, items: nextItems };
      }
      return {
        ...prev,
        items: { ...prev.items, [productId]: clamped },
      };
    });
  }, []);

  const removeItem = useCallback((productId: string) => {
    setCartState((prev) => {
      if (!(productId in prev.items)) return prev;
      const nextItems = { ...prev.items };
      delete nextItems[productId];
      return { ...prev, items: nextItems };
    });
  }, []);

  const clearCart = useCallback(() => {
    setCartState((prev) => ({
      ...prev,
      items: {},
      notes: "",
      utrReference: "",
    }));
  }, []);

  const setNotes = useCallback((notes: string) => {
    setCartState((prev) => ({ ...prev, notes }));
  }, []);

  const setPaymentMethod = useCallback((paymentMethod: CustomerPaymentMethod) => {
    setCartState((prev) => ({ ...prev, paymentMethod }));
  }, []);

  const setUtrReference = useCallback((utrReference: string) => {
    setCartState((prev) => ({
      ...prev,
      utrReference: utrReference.slice(0, MAX_UTR_LENGTH),
    }));
  }, []);

  const mergeReorderItems = useCallback((entries: ReorderEntry[]) => {
    if (entries.length === 0) return;
    setCartState((prev) => {
      const nextItems = { ...prev.items };
      for (const entry of entries) {
        const current = nextItems[entry.productId] ?? 0;
        const clamped = clampQuantity(current + entry.quantity);
        if (clamped > 0) {
          nextItems[entry.productId] = clamped;
        }
      }
      return { ...prev, items: nextItems };
    });
  }, []);

  const totalCount = useMemo(() => {
    let total = 0;
    for (const qty of Object.values(cartState.items)) {
      total += qty;
    }
    return total;
  }, [cartState.items]);

  const isHydrated = Boolean(user && hydratedUserId === user.id);

  const value = useMemo<CustomerCartContextValue>(
    () => ({
      items: cartState.items,
      notes: cartState.notes,
      paymentMethod: cartState.paymentMethod,
      utrReference: cartState.utrReference,
      totalCount,
      isHydrated,
      updateQuantity,
      setQuantity,
      removeItem,
      clearCart,
      setNotes,
      setPaymentMethod,
      setUtrReference,
      mergeReorderItems,
    }),
    [
      cartState.items,
      cartState.notes,
      cartState.paymentMethod,
      cartState.utrReference,
      totalCount,
      isHydrated,
      updateQuantity,
      setQuantity,
      removeItem,
      clearCart,
      setNotes,
      setPaymentMethod,
      setUtrReference,
      mergeReorderItems,
    ]
  );

  return (
    <CustomerCartContext.Provider value={value}>
      {children}
    </CustomerCartContext.Provider>
  );
}

export function useCustomerCart(): CustomerCartContextValue {
  const context = useContext(CustomerCartContext);
  if (!context) {
    throw new Error(
      "useCustomerCart must be used within a CustomerCartProvider."
    );
  }
  return context;
}
