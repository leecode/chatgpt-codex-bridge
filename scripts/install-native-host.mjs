#!/usr/bin/env node

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST_NAME = "com.local.chatgpt_codex_bridge";
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const HOST_PATH = path.join(REPO_ROOT, "native-host", "host.mjs");
const WRAPPER_PATH = path.join(REPO_ROOT, "native-host", "run-host.sh");
const CONFIG_EXAMPLE_PATH = path.join(REPO_ROOT, "native-host", "config.example.json");
const CONFIG_PATH = path.join(REPO_ROOT, "native-host", "config.json");

const args = parseArgs(process.argv.slice(2));

if (args.help || !args.extensionId) {
  printUsage();
  process.exit(args.help ? 0 : 1);
}

validateExtensionId(args.extensionId);

const browser = args.browser || "chrome";
const manifestDir = nativeMessagingDir(browser);
const manifestPath = path.join(manifestDir, `${HOST_NAME}.json`);

await fs.chmod(HOST_PATH, 0o755);
await writeWrapper();
await ensureConfig();
await fs.mkdir(manifestDir, { recursive: true });

const manifest = {
  name: HOST_NAME,
  description: "ChatGPT to Codex App local handoff bridge",
  path: WRAPPER_PATH,
  type: "stdio",
  allowed_origins: [`chrome-extension://${args.extensionId}/`]
};

await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

console.log(`Installed Native Messaging manifest for ${browser}:`);
console.log(manifestPath);
console.log("");
console.log("Config file:");
console.log(CONFIG_PATH);
console.log("");
console.log("Next:");
console.log("1. Edit native-host/config.json if you want to add more repos.");
console.log("2. Run npm run test:native-host.");
console.log("3. In the extension options page, click Test Native Host.");

async function writeWrapper() {
  const nodePath = process.execPath;
  const script = [
    "#!/bin/sh",
    "set -eu",
    `exec ${shellQuote(nodePath)} ${shellQuote(HOST_PATH)}`,
    ""
  ].join("\n");
  await fs.writeFile(WRAPPER_PATH, script, "utf8");
  await fs.chmod(WRAPPER_PATH, 0o755);
}

async function ensureConfig() {
  try {
    await fs.access(CONFIG_PATH);
    return;
  } catch {
    // Create below.
  }

  const config = JSON.parse(await fs.readFile(CONFIG_EXAMPLE_PATH, "utf8"));
  config.allowedRepos = [
    {
      id: path.basename(REPO_ROOT).replace(/[^a-zA-Z0-9._-]/g, "-"),
      label: path.basename(REPO_ROOT),
      path: REPO_ROOT
    }
  ];
  await fs.writeFile(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

function parseArgs(argv) {
  const parsed = {};
  for (const arg of argv) {
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    const match = arg.match(/^--([^=]+)=(.*)$/);
    if (match) {
      parsed[toCamel(match[1])] = match[2];
      continue;
    }
    throw new Error(`Unsupported argument: ${arg}`);
  }
  return parsed;
}

function toCamel(value) {
  return value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function validateExtensionId(extensionId) {
  if (!/^[a-p]{32}$/.test(extensionId)) {
    throw new Error("Expected a Chrome extension id, e.g. abcdefghijklmnopqrstuvwxyzabcdef.");
  }
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function nativeMessagingDir(browser) {
  const home = os.homedir();
  const platform = process.platform;

  if (platform === "darwin") {
    const dirs = {
      chrome: ["Library", "Application Support", "Google", "Chrome", "NativeMessagingHosts"],
      brave: [
        "Library",
        "Application Support",
        "BraveSoftware",
        "Brave-Browser",
        "NativeMessagingHosts"
      ],
      edge: ["Library", "Application Support", "Microsoft Edge", "NativeMessagingHosts"]
    };
    if (!dirs[browser]) {
      throw new Error(`Unsupported browser for macOS: ${browser}`);
    }
    return path.join(home, ...dirs[browser]);
  }

  if (platform === "linux") {
    const dirs = {
      chrome: [".config", "google-chrome", "NativeMessagingHosts"],
      brave: [".config", "BraveSoftware", "Brave-Browser", "NativeMessagingHosts"],
      edge: [".config", "microsoft-edge", "NativeMessagingHosts"]
    };
    if (!dirs[browser]) {
      throw new Error(`Unsupported browser for Linux: ${browser}`);
    }
    return path.join(home, ...dirs[browser]);
  }

  throw new Error(
    "Automatic install is currently implemented for macOS and Linux. On Windows, create the manifest and registry key manually."
  );
}

function printUsage() {
  console.log("Usage:");
  console.log("  npm run install:native-host -- --extension-id=<chrome-extension-id> [--browser=chrome]");
  console.log("");
  console.log("Browsers:");
  console.log("  chrome, brave, edge");
}
