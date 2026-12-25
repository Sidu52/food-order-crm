"use client";

import { io, type Socket } from "socket.io-client";
import { env } from "./env";

export const SOCKET_EVENTS = {
  ORDER_CREATED: "order:created",
  ORDER_AWAITING_CONFIRMATION: "order:awaiting_confirmation",
  ORDER_CONFIRMED: "order:confirmed",
  ORDER_STATUS_CHANGED: "order:status_changed",
  PAYMENT_SUBMITTED: "payment:submitted",
  PAYMENT_VERIFIED: "payment:verified",
  PAYMENT_REJECTED: "payment:rejected",
} as const;

let socketInstance: Socket | null = null;

function getSocketOrigin(): string {
  return new URL(env.apiUrl).origin;
}

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(getSocketOrigin(), {
      withCredentials: true,
      autoConnect: false,
      transports: ["websocket", "polling"],
    });
  }
  return socketInstance;
}

export function disconnectSocket(): void {
  if (socketInstance && socketInstance.connected) {
    socketInstance.disconnect();
  }
}
