#!/usr/bin/env node

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const HOST_PATH = path.join(REPO_ROOT, "native-host", "host.mjs");

class NativeHostClient {
  constructor(hostPath) {
    this.child = spawn(hostPath, [], {
      stdio: ["pipe", "pipe", "pipe"]
    });
    this.buffer = Buffer.alloc(0);
    this.waiters = [];

    this.child.stdout.on("data", (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });

    this.child.stderr.on("data", (chunk) => {
      process.stderr.write(chunk);
    });

    this.child.on("exit", (code, signal) => {
      const error = new Error(`Native host exited with code=${code} signal=${signal}`);
      for (const waiter of this.waiters.splice(0)) {
        waiter.reject(error);
      }
    });
  }

  send(message) {
    const encoded = Buffer.from(JSON.stringify(message), "utf8");
    const header = Buffer.alloc(4);
    header.writeUInt32LE(encoded.length, 0);
    this.child.stdin.write(Buffer.concat([header, encoded]));

    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      this.drain();
    });
  }

  drain() {
    while (this.waiters.length > 0 && this.buffer.length >= 4) {
      const length = this.buffer.readUInt32LE(0);
      if (this.buffer.length < length + 4) {
        return;
      }

      const raw = this.buffer.subarray(4, 4 + length);
      this.buffer = this.buffer.subarray(4 + length);
      const waiter = this.waiters.shift();

      try {
        waiter.resolve(JSON.parse(raw.toString("utf8")));
      } catch (error) {
        waiter.reject(error);
      }
    }
  }

  close() {
    this.child.stdin.end();
    this.child.kill();
  }
}

const client = new NativeHostClient(HOST_PATH);

try {
  const ping = await client.send({ type: "ping" });
  console.log("ping:", JSON.stringify(ping, null, 2));

  const repos = await client.send({ type: "list_repos" });
  console.log("repos:", JSON.stringify(repos, null, 2));

  if (!repos.ok || !repos.repos?.[0]) {
    throw new Error("No configured repo available for handoff test.");
  }

  const handoff = await client.send({
    type: "create_handoff",
    repoId: repos.repos[0].id,
    objective: "Validation test: create a local handoff file without opening Codex App.",
    source: {
      title: "Validation test",
      url: "https://chatgpt.com/",
      capturedAt: new Date().toISOString()
    },
    messages: [
      {
        role: "user",
        index: 1,
        text: "Please validate the ChatGPT Codex Bridge native host."
      },
      {
        role: "assistant",
        index: 2,
        text: "I will write a local handoff file and avoid opening Codex during this test."
      }
    ],
    openCodex: false
  });
  console.log("handoff:", JSON.stringify({
    ok: handoff.ok,
    relativePath: handoff.relativePath,
    openCodex: handoff.openCodex
  }, null, 2));

  if (!handoff.ok) {
    throw new Error(handoff.error || "Handoff creation failed.");
  }
  const markdown = await fs.readFile(handoff.filePath, "utf8");
  assertIncludes(markdown, "# Handoff from ChatGPT");
  assertIncludes(markdown, "## User-approved objective");
  assertIncludes(markdown, "## Rules for Codex");
  assertIncludes(markdown, "<quoted-context>");
  assertIncludes(markdown, "Please validate the ChatGPT Codex Bridge native host.");
  assertIncludes(markdown, "I will write a local handoff file");
  assertIncludes(handoff.codexUrl, "codex://new?");
  assertIncludes(handoff.codexPrompt, handoff.relativePath);
  await fs.unlink(handoff.filePath);
} finally {
  client.close();
}

function assertIncludes(value, expected) {
  if (!value.includes(expected)) {
    throw new Error(`Expected value to include: ${expected}`);
  }
}
