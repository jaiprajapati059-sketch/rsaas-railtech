/**
 * RSAAS RailTech Bridge Server
 * Spawns the compiled C++17 `rsaas_cli` binary as a persistent child process
 * and communicates strictly via JSON-lines over stdin/stdout.
 *
 * ZERO safety logic lives in JavaScript — every SafetyOutput originates from C++17.
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { spawn, execFile } = require("child_process");

const PORT = Number(process.env.RSAAS_BRIDGE_PORT || 8787);
const HOST = process.env.RSAAS_BRIDGE_HOST || "127.0.0.1";
const REPO_ROOT = path.resolve(__dirname, "..");

function findBinary(baseName) {
  const isWin = process.platform === "win32";
  const exe = isWin ? `${baseName}.exe` : baseName;
  const candidates = [
    path.join(REPO_ROOT, "cpp_core", "build", exe),
    path.join(REPO_ROOT, "cpp_core", "build", "Release", exe),
    path.join(REPO_ROOT, "cpp_core", "build", "Debug", exe),
    path.join(REPO_ROOT, "cpp_core", exe),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

class CppRunnerClient {
  constructor() {
    this.binaryPath = null;
    this.proc = null;
    this.rl = null;
    this.pending = [];
    this.totalFrames = 0;
    this.startedAt = null;
    this.lastError = null;
  }

  ensureStarted() {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return;
    }
    this.binaryPath = findBinary("rsaas_cli");
    if (!this.binaryPath) {
      throw new Error(
        "Compiled C++ binary `rsaas_cli` not found in cpp_core/build/. Run cmake build first."
      );
    }

    this.proc = spawn(this.binaryPath, [], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.startedAt = new Date().toISOString();
    this.lastError = null;

    this.rl = readline.createInterface({
      input: this.proc.stdout,
      crlfDelay: Infinity,
    });

    this.rl.on("line", (line) => {
      const waiter = this.pending.shift();
      if (!waiter) return;
      try {
        const parsed = JSON.parse(line);
        this.totalFrames += 1;
        waiter.resolve(parsed);
      } catch (err) {
        waiter.reject(new Error(`Invalid JSON from rsaas_cli: ${line}`));
      }
    });

    this.proc.stderr.on("data", (chunk) => {
      this.lastError = chunk.toString("utf8").trim();
      console.error("[rsaas_cli stderr]", this.lastError);
    });

    this.proc.on("exit", (code, signal) => {
      console.warn(`[rsaas_cli exited] code=${code} signal=${signal}`);
      const err = new Error(`rsaas_cli exited (code=${code}, signal=${signal})`);
      while (this.pending.length > 0) {
        this.pending.shift().reject(err);
      }
      this.proc = null;
    });

    this.proc.on("error", (err) => {
      this.lastError = err.message;
      while (this.pending.length > 0) {
        this.pending.shift().reject(err);
      }
      this.proc = null;
    });

    console.log(`[bridge] Spawned C++17 runner: ${this.binaryPath} (PID ${this.proc.pid})`);
  }

  sendLine(obj) {
    this.ensureStarted();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.pending.findIndex((p) => p.resolve === resolve);
        if (idx >= 0) this.pending.splice(idx, 1);
        reject(new Error("Timed out waiting for rsaas_cli response"));
      }, 3000);

      this.pending.push({
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      this.proc.stdin.write(JSON.stringify(obj) + "\n");
    });
  }

  status() {
    const alive = Boolean(this.proc && !this.proc.killed && this.proc.exitCode === null);
    return {
      ok: true,
      engine: "rsaas_cli (C++17)",
      connected: alive,
      pid: alive ? this.proc.pid : null,
      binaryPath: this.binaryPath || findBinary("rsaas_cli"),
      testBinaryPath: findBinary("test_invariants"),
      startedAt: this.startedAt,
      totalFramesProcessed: this.totalFrames,
      lastError: this.lastError,
    };
  }

  shutdown() {
    if (this.proc && !this.proc.killed) {
      this.proc.kill();
    }
  }
}

const runner = new CppRunnerClient();

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res, statusCode, payload) {
  setCors(res);
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${HOST}:${PORT}`);

  try {
    if (req.method === "GET" && url.pathname === "/api/health") {
      try {
        runner.ensureStarted();
      } catch (e) {
        return sendJson(res, 503, { ok: false, error: e.message, connected: false });
      }
      return sendJson(res, 200, runner.status());
    }

    if (req.method === "POST" && url.pathname === "/api/reset") {
      const ack = await runner.sendLine({ command: "reset" });
      return sendJson(res, 200, { ok: true, cpp: ack });
    }

    if (req.method === "POST" && url.pathname === "/api/step") {
      const frame = await readBody(req);
      const output = await runner.sendLine(frame);
      return sendJson(res, 200, output);
    }

    if (req.method === "POST" && url.pathname === "/api/batch") {
      const body = await readBody(req);
      const frames = Array.isArray(body.frames) ? body.frames : [];
      if (body.reset) {
        await runner.sendLine({ command: "reset" });
      }
      const outputs = [];
      for (const f of frames) {
        outputs.push(await runner.sendLine(f));
      }
      return sendJson(res, 200, { ok: true, count: outputs.length, outputs });
    }

    if (req.method === "POST" && url.pathname === "/api/run-tests") {
      const testBin = findBinary("test_invariants");
      if (!testBin) {
        return sendJson(res, 404, {
          ok: false,
          error: "test_invariants binary not found in cpp_core/build/",
        });
      }
      execFile(testBin, [], { timeout: 10000, windowsHide: true }, (err, stdout, stderr) => {
        return sendJson(res, 200, {
          ok: !err,
          exitCode: err ? err.code : 0,
          binaryPath: testBin,
          stdout: stdout || "",
          stderr: stderr || "",
        });
      });
      return;
    }

    return sendJson(res, 404, { ok: false, error: `Unknown endpoint: ${url.pathname}` });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message });
  }
});

// Attempt immediate spawn at startup for crisp diagnostics
try {
  runner.ensureStarted();
} catch (err) {
  console.warn("[bridge] Warning at startup:", err.message);
}

server.listen(PORT, HOST, () => {
  console.log(`[bridge] RSAAS C++17 bridge listening on http://${HOST}:${PORT}`);
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    runner.shutdown();
    server.close(() => process.exit(0));
  });
}
