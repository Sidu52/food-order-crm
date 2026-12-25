import http from "node:http";
import { createApp } from "./app";
import { connectDatabase, disconnectDatabase } from "./config/db";
import { env } from "./config/env";
import { initSocketServer } from "./realtime/socket";

async function startServer(): Promise<void> {
  try {
    await connectDatabase();
    console.log("MongoDB Atlas connection established");

    const app = createApp();
    const httpServer = http.createServer(app);
    initSocketServer(httpServer);

    httpServer.listen(env.PORT, () => {
      console.log(
        `API server listening on http://localhost:${env.PORT}${env.API_PREFIX} (${env.NODE_ENV})`
      );
    });

    const shutdown = async (signal: string) => {
      console.log(`Received ${signal}. Shutting down gracefully...`);
      httpServer.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
  } catch (error) {
    console.error("Failed to start API server:", error);
    await disconnectDatabase();
    process.exit(1);
  }
}

void startServer();
