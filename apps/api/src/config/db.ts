import mongoose from "mongoose";
import { env } from "./env";

export const DB_READY_STATES: Record<number, string> = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

export async function connectDatabase(): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.MONGODB_URI);
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function getDatabaseStatus(): {
  connected: boolean;
  state: string;
  host?: string;
  name?: string;
} {
  const { readyState, host, name } = mongoose.connection;
  return {
    connected: readyState === 1,
    state: DB_READY_STATES[readyState] ?? "unknown",
    ...(readyState === 1 ? { host, name } : {}),
  };
}
