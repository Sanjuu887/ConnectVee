const { execSync } = require("child_process");

const PORTS = [5173, 5174, 3000, 3001, 9000, 8000];

function run(command) {
  try {
    return execSync(command, { stdio: ["ignore", "pipe", "pipe"] }).toString();
  } catch (err) {
    const stdout = err && err.stdout ? err.stdout.toString() : "";
    return stdout;
  }
}

function killWindows() {
  const pids = new Set();

  for (const port of PORTS) {
    const out = run(`netstat -ano -p tcp | findstr :${port}`);
    const lines = out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    for (const line of lines) {
      const parts = line.split(/\s+/);
      const pid = Number(parts[parts.length - 1]);
      if (Number.isFinite(pid) && pid > 0) {
        pids.add(pid);
      }
    }
  }

  if (pids.size === 0) {
    console.log("[predev] No occupied target ports found.");
    return;
  }

  for (const pid of pids) {
    run(`taskkill /PID ${pid} /F`);
  }

  console.log(
    `[predev] Cleared target ports by stopping PIDs: ${Array.from(pids).join(", ")}`,
  );
}

function killUnix() {
  const portsArg = PORTS.join(",");
  const pidsRaw = run(`lsof -t -iTCP:${portsArg} -sTCP:LISTEN`);
  const pids = pidsRaw
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean);

  if (pids.length === 0) {
    console.log("[predev] No occupied target ports found.");
    return;
  }

  run(`kill -9 ${pids.join(" ")}`);
  console.log(
    `[predev] Cleared target ports by stopping PIDs: ${pids.join(", ")}`,
  );
}

try {
  if (process.platform === "win32") {
    killWindows();
  } else {
    killUnix();
  }
} catch (err) {
  console.warn(
    "[predev] Port cleanup skipped:",
    err && err.message ? err.message : err,
  );
}
