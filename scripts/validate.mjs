#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");

const jsonFiles = [
  "package.json",
  "extension/manifest.json",
  "native-host/config.example.json"
];

for (const jsonFile of jsonFiles) {
  JSON.parse(await fs.readFile(path.join(REPO_ROOT, jsonFile), "utf8"));
  console.log(`json ok: ${jsonFile}`);
}

try {
  JSON.parse(await fs.readFile(path.join(REPO_ROOT, "native-host", "config.json"), "utf8"));
  console.log("json ok: native-host/config.json");
} catch (error) {
  if (error && error.code !== "ENOENT") {
    throw error;
  }
  console.log("json skipped: native-host/config.json does not exist yet");
}

const jsFiles = [
  "extension/content.js",
  "extension/options.js",
  "extension/service-worker.js",
  "native-host/host.mjs",
  "scripts/install-native-host.mjs",
  "scripts/doctor.mjs",
  "scripts/test-native-host.mjs",
  "scripts/validate.mjs"
];

for (const jsFile of jsFiles) {
  execFileSync(process.execPath, ["--check", path.join(REPO_ROOT, jsFile)], {
    stdio: "pipe"
  });
  console.log(`syntax ok: ${jsFile}`);
}

const manifest = JSON.parse(await fs.readFile(path.join(REPO_ROOT, "extension", "manifest.json"), "utf8"));
assert(manifest.manifest_version === 3, "Extension must use Manifest V3.");
assert(
  manifest.host_permissions?.length === 1 && manifest.host_permissions[0] === "https://chatgpt.com/*",
  "Extension host permissions must stay scoped to chatgpt.com."
);
assert(manifest.permissions.includes("nativeMessaging"), "Extension must request nativeMessaging.");
assert(!manifest.permissions.includes("cookies"), "Extension must not request cookies.");

console.log("manifest policy ok");

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}
