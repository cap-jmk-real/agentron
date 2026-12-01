/**
 * Exercises next-ws dev upgrade proxy and /api/sandbox-shell UPGRADE handler.
 * Spawns a real `next dev` process (same path as local UI dev).
 */
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import WebSocket from "ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_ROOT = path.resolve(__dirname, "../..");

const SERVER_READY_MS = process.platform === "win32" ? 180_000 : 120_000;
const WS_CASE_MS = 20_000;

function pickPort(): number {
  const worker =
    parseInt(process.env.VITEST_POOL_ID ?? process.env.VITEST_WORKER_ID ?? "0", 10) || 0;
  return 33_000 + (worker % 800);
}

async function waitForHttpReady(baseUrl: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/sandbox-shell`, {
        signal: AbortSignal.timeout(3000),
      });
      if (res.status === 426) return;
      lastError = new Error(`unexpected status ${res.status}`);
    } catch (e) {
      lastError = e;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Next dev not ready at ${baseUrl}: ${String(lastError)}`);
}

function collectProcessOutput(proc: ChildProcess): { lines: string[] } {
  const lines: string[] = [];
  const push = (chunk: Buffer | string) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.trim()) lines.push(line);
    }
  };
  proc.stdout?.on("data", push);
  proc.stderr?.on("data", push);
  return { lines };
}

async function wsCase(
  url: string,
  opts: {
    onOpen?: (ws: WebSocket) => void;
    expectMessage?: (raw: string) => void;
  }
): Promise<{ closeCode: number; closeReason: string }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      try {
        ws.terminate();
      } catch {
        /* ignore */
      }
      reject(new Error(`WebSocket timeout for ${url}`));
    }, WS_CASE_MS);

    ws.on("open", () => {
      opts.onOpen?.(ws);
    });
    ws.on("message", (data) => {
      opts.expectMessage?.(typeof data === "string" ? data : data.toString("utf8"));
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ws.on("close", (code, reason) => {
      clearTimeout(timer);
      resolve({ closeCode: code, closeReason: reason.toString("utf8") });
    });
  });
}

describe("sandbox-shell WebSocket via next-ws (next dev)", () => {
  const port = pickPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBase = `ws://127.0.0.1:${port}`;
  let proc: ChildProcess;
  let logs: string[] = [];

  beforeAll(async () => {
    const useShell = process.platform === "win32";
    const devCmd = useShell ? "pnpm.cmd" : "pnpm";
    const out = collectProcessOutput(
      (proc = spawn(devCmd, ["run", "dev"], {
        cwd: UI_ROOT,
        shell: useShell,
        env: {
          ...process.env,
          CI: "true",
          // Skip Next.js agentic security nudge blocking `next dev` in agent/CI shells.
          __NEXT_AGENT_UPGRADE: "security",
          PORT: String(port),
          HOSTNAME: "127.0.0.1",
          NODE_OPTIONS: process.env.NODE_OPTIONS ?? "--max-old-space-size=4096",
        },
        stdio: ["ignore", "pipe", "pipe"],
      }))
    );
    logs = out.lines;
    proc.on("exit", (code, signal) => {
      if (code !== 0 && code !== null) {
        logs.push(`next dev exited code=${code} signal=${signal ?? ""}`);
      }
    });
    try {
      await waitForHttpReady(baseUrl, SERVER_READY_MS);
    } catch (e) {
      throw new Error(`${String(e)}\nLogs:\n${logs.slice(-50).join("\n")}`);
    }
  }, SERVER_READY_MS + 10_000);

  afterAll(async () => {
    if (!proc) return;
    if (proc.exitCode === null) {
      proc.kill("SIGTERM");
      await new Promise<void>((resolve) => {
        const t = setTimeout(() => {
          try {
            proc.kill("SIGKILL");
          } catch {
            /* ignore */
          }
          resolve();
        }, 5_000);
        proc.once("exit", () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
  });

  it("GET /api/sandbox-shell returns 426 Upgrade Required", async () => {
    const res = await fetch(`${baseUrl}/api/sandbox-shell`);
    expect(res.status).toBe(426);
    expect(res.headers.get("Upgrade")?.toLowerCase()).toBe("websocket");
  });

  it("upgrade without sid: connects, server error JSON, closes cleanly", async () => {
    const route = `${wsBase}/api/sandbox-shell`;
    let sawError = false;
    const { closeCode } = await wsCase(route, {
      expectMessage: (raw) => {
        const msg = JSON.parse(raw) as { type?: string; message?: string };
        expect(msg.message).toMatch(/Missing sid|sandboxId/i);
        sawError = true;
      },
    });
    expect(sawError).toBe(true);
    expect(closeCode).toBeGreaterThanOrEqual(1000);
    expect(closeCode).toBeLessThan(5000);
  });

  it("upgrade with unknown sid: client message accepted, server error, closes cleanly", async () => {
    const route = `${wsBase}/api/sandbox-shell?sid=ws-smoke-nonexistent`;
    let sawError = false;
    const { closeCode } = await wsCase(route, {
      onOpen: (ws) => {
        ws.send(JSON.stringify({ type: "resize", cols: 80, rows: 24 }));
      },
      expectMessage: (raw) => {
        const msg = JSON.parse(raw) as { type?: string; message?: string };
        expect(msg.message).toMatch(/Sandbox not found|not running/i);
        sawError = true;
      },
    });
    expect(sawError).toBe(true);
    expect(closeCode).toBeGreaterThanOrEqual(1000);
    expect(closeCode).toBeLessThan(5000);
  });
});

describe.skipIf(Boolean(process.env.CI) || process.env.NEXT_WS_SMOKE_PROD !== "1")(
  "sandbox-shell WebSocket via next-ws (next start)",
  () => {
    const port = pickPort() + 1;
    const baseUrl = `http://127.0.0.1:${port}`;
    const wsBase = `ws://127.0.0.1:${port}`;
    let buildProc: ChildProcess | null = null;
    let startProc: ChildProcess | null = null;

    beforeAll(async () => {
      buildProc = spawn("pnpm", ["run", "build"], {
        cwd: UI_ROOT,
        env: {
          ...process.env,
          CI: "true",
          __NEXT_AGENT_UPGRADE: "security",
          NODE_OPTIONS: "--max-old-space-size=8192",
        },
        stdio: "inherit",
      });
      await new Promise<void>((resolve, reject) => {
        buildProc!.on("exit", (code) =>
          code === 0 ? resolve() : reject(new Error(`next build exited ${code}`))
        );
      });

      startProc = spawn("pnpm", ["run", "start"], {
        cwd: UI_ROOT,
        env: {
          ...process.env,
          CI: "true",
          __NEXT_AGENT_UPGRADE: "security",
          PORT: String(port),
          HOSTNAME: "127.0.0.1",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      await waitForHttpReady(baseUrl, 60_000);
    }, 300_000);

    afterAll(async () => {
      startProc?.kill("SIGTERM");
      buildProc = null;
    });

    it("production server accepts WebSocket upgrade on /api/sandbox-shell", async () => {
      const route = `${wsBase}/api/sandbox-shell`;
      let sawError = false;
      await wsCase(route, {
        expectMessage: (raw) => {
          const msg = JSON.parse(raw) as { message?: string };
          expect(msg.message).toMatch(/Missing sid|sandboxId/i);
          sawError = true;
        },
      });
      expect(sawError).toBe(true);
    });
  }
);
