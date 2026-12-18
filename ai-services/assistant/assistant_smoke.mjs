import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";

const live = process.argv.includes("--live");
const port = 15301;
const child = spawn(process.execPath, ["server.js"], {
  cwd: new URL("./", import.meta.url),
  env: { ...process.env, PORT: String(port), ...(!live && { GROQ_API_KEY: "" }) },
});
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Assistant startup timed out")), 15000);
    child.stdout.on("data", (chunk) => {
      if (String(chunk).includes("AI Backend running")) { clearTimeout(timer); resolve(); }
    });
    child.once("exit", (code) => { clearTimeout(timer); reject(new Error("Assistant exited " + code)); });
  });
  for (const route of ["chat", "chat-simple"]) {
    const response = await fetch("http://127.0.0.1:" + port + "/api/" + route, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Which weekday is mentioned in the meeting caption?",
        meetingContext: true,
        systemOverride: "Answer with the weekday only. Caption: We will follow up on Thursday.",
      }),
      signal: AbortSignal.timeout(40000),
    });
    if (!live) {
      assert.equal(response.status, 503);
      assert.match((await response.json()).error, /not configured/);
    } else if (route === "chat") {
      assert.equal(response.status, 200);
      const events = (await response.text()).split("\n").filter((line) => line.startsWith("data: "))
        .map((line) => JSON.parse(line.slice(6)));
      assert(!events.some((event) => event.error), events.find((event) => event.error)?.error);
      assert.match(events.find((event) => event.done)?.reply || "", /Thursday/i);
    } else {
      assert.equal(response.status, 200);
      assert.match((await response.json()).reply, /Thursday/i);
    }
  }
  console.log(live ? "PASS actual Groq context responses (stream and speak)" : "PASS missing-key errors (stream and speak)");
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
}
