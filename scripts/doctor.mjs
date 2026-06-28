#!/usr/bin/env node

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST_NAME = "com.local.chatgpt_codex_bridge";
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const HOST_PATH = path.join(REPO_ROOT, "native-host", "host.mjs");
const WRAPPER_PATH = path.join(REPO_ROOT, "native-host", "run-host.sh");
const CONFIG_PATH = path.join(REPO_ROOT, "native-host", "config.json");

const report = {
  repoRoot: REPO_ROOT,
  hostPath: HOST_PATH,
  wrapperPath: WRAPPER_PATH,
  wrapper: await readWrapperSummary(),
  config: await readConfigSummary(),
  nativeManifests: await readNativeManifests(),
  chromeProfiles: await readChromeProfiles(),
  nativeHostPing: await pingNativeHost()
};

console.log(JSON.stringify(report, null, 2));

async function readWrapperSummary() {
  try {
    const content = await fs.readFile(WRAPPER_PATH, "utf8");
    const stat = await fs.stat(WRAPPER_PATH);
    return {
      exists: true,
      executable: Boolean(stat.mode & 0o111),
      content
    };
  } catch (error) {
    return {
      exists: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function readConfigSummary() {
  try {
    const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
    return {
      path: CONFIG_PATH,
      exists: true,
      handoffDir: config.handoffDir,
      openCodex: config.openCodex,
      allowedRepos: (config.allowedRepos || []).map((repo) => ({
        id: repo.id,
        label: repo.label,
        path: repo.path
      }))
    };
  } catch (error) {
    return {
      path: CONFIG_PATH,
      exists: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function readNativeManifests() {
  const candidates = [
    {
      browser: "chrome",
      path: path.join(
        os.homedir(),
        "Library",
        "Application Support",
        "Google",
        "Chrome",
        "NativeMessagingHosts",
        `${HOST_NAME}.json`
      )
    },
    {
      browser: "brave",
      path: path.join(
        os.homedir(),
        "Library",
        "Application Support",
        "BraveSoftware",
        "Brave-Browser",
        "NativeMessagingHosts",
        `${HOST_NAME}.json`
      )
    },
    {
      browser: "edge",
      path: path.join(
        os.homedir(),
        "Library",
        "Application Support",
        "Microsoft Edge",
        "NativeMessagingHosts",
        `${HOST_NAME}.json`
      )
    }
  ];

  const results = [];
  for (const candidate of candidates) {
    try {
      const manifest = JSON.parse(await fs.readFile(candidate.path, "utf8"));
      results.push({
        browser: candidate.browser,
        path: candidate.path,
        exists: true,
        hostPath: manifest.path,
        allowedOrigins: manifest.allowed_origins || []
      });
    } catch (error) {
      results.push({
        browser: candidate.browser,
        path: candidate.path,
        exists: false
      });
    }
  }
  return results;
}

async function readChromeProfiles() {
  const roots = [
    {
      browser: "chrome",
      root: path.join(os.homedir(), "Library", "Application Support", "Google", "Chrome")
    },
    {
      browser: "brave",
      root: path.join(os.homedir(), "Library", "Application Support", "BraveSoftware", "Brave-Browser")
    },
    {
      browser: "edge",
      root: path.join(os.homedir(), "Library", "Application Support", "Microsoft Edge")
    }
  ];

  const profiles = [];
  for (const root of roots) {
    const preferencePaths = await findPreferenceFiles(root.root);
    for (const preferencePath of preferencePaths) {
      const hits = await extensionHits(preferencePath);
      if (hits.length > 0) {
        profiles.push({
          browser: root.browser,
          preferences: preferencePath,
          extensions: hits
        });
      }
    }
  }
  return profiles;
}

async function findPreferenceFiles(root) {
  const results = [];
  async function walk(dir, depth) {
    if (depth > 4) {
      return;
    }
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isFile() && entry.name === "Preferences") {
        results.push(fullPath);
      } else if (
        entry.isDirectory() &&
        !["Cache", "Code Cache", "GPUCache", "GrShaderCache", "ShaderCache", "Service Worker"].includes(entry.name)
      ) {
        await walk(fullPath, depth + 1);
      }
    }
  }
  await walk(root, 0);
  return results;
}

async function extensionHits(preferencePath) {
  let data;
  try {
    data = JSON.parse(await fs.readFile(preferencePath, "utf8"));
  } catch {
    return [];
  }

  const settings = data.extensions?.settings || {};
  const hits = [];
  for (const [id, setting] of Object.entries(settings)) {
    const name = setting.manifest?.name || "";
    const extensionPath = setting.path || "";
    if (
      name === "ChatGPT Codex Bridge" ||
      extensionPath.includes("chatgpt-codex-bridge") ||
      extensionPath === path.join(REPO_ROOT, "extension")
    ) {
      hits.push({
        id,
        name,
        path: extensionPath,
        state: setting.state,
        location: setting.location
      });
    }
  }
  return hits;
}

function pingNativeHost() {
  return new Promise((resolve) => {
    const child = spawn(HOST_PATH, [], { stdio: ["pipe", "pipe", "pipe"] });
    let buffer = Buffer.alloc(0);
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill();
      resolve({ ok: false, error: "timeout", stderr });
    }, 3000);

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.stdout.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length < 4) {
        return;
      }
      const length = buffer.readUInt32LE(0);
      if (buffer.length < length + 4) {
        return;
      }
      clearTimeout(timeout);
      const raw = buffer.subarray(4, 4 + length).toString("utf8");
      child.kill();
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        resolve({ ok: false, error: error instanceof Error ? error.message : String(error), raw, stderr });
      }
    });

    const payload = Buffer.from(JSON.stringify({ type: "list_repos" }), "utf8");
    const header = Buffer.alloc(4);
    header.writeUInt32LE(payload.length, 0);
    child.stdin.write(Buffer.concat([header, payload]));
  });
}
