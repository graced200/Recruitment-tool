import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    globalSetup: ["./tests/global-setup.ts"],
    env: {
      DATABASE_URL: "file:./test.db",
      APP_ENV: "test",
      STORAGE_DIR: "./storage-test",
      FILE_ENCRYPTION_KEY: "dGVzdC1rZXktdGVzdC1rZXktdGVzdC1rZXktMTIzNDU=",
      SESSION_SECRET: "test-session-secret-test-session-secret-0123",
      AUTH_MODE: "mock",
    },
    fileParallelism: false,
  },
});
