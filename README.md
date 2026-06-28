# ChatGPT Codex Bridge

Local MVP for one-click handoff from a ChatGPT conversation to Codex App.

This is an experimental local-first prototype. It is designed for explicit handoff, not automatic synchronization.

The intended flow is:

```text
ChatGPT page
  -> Chrome extension extracts the current conversation
  -> Native Messaging host writes a markdown handoff into a whitelisted repo
  -> Native host opens codex://new with the repo path and handoff filename
  -> Codex App opens a new local thread for the user to review and send
```

This project deliberately avoids:

- public tunnels
- localhost HTTP servers
- direct shell execution
- direct `codex exec`
- direct `codex app-server` control
- automatic ChatGPT-to-Codex synchronization

## MVP Goal

Build a safe, auditable handoff tool:

> ChatGPT is where the plan is discussed. Codex App is where local code execution, diff review, commit, and PR happen. This bridge only writes the agreed context to a local markdown file and opens Codex App.

## Install For Local Dogfood

Requirements:

- macOS or Linux
- Node.js 20+
- Chrome, Brave, or Edge with extension developer mode
- Codex App installed and registered for `codex://` links

1. Load the extension:

   - Open `chrome://extensions`
   - Enable Developer Mode
   - Click `Load unpacked`
   - Select `extension/`
   - Copy the generated extension ID

2. Install the Native Messaging host:

   ```bash
   npm run install:native-host -- --extension-id=<your-extension-id>
   ```

   The installer creates:

   - `native-host/config.json`
   - `native-host/run-host.sh`
   - Chrome Native Messaging manifest under:
     `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.local.chatgpt_codex_bridge.json`

3. Edit `native-host/config.json` and add the repos you want the bridge to write into.

4. Validate:

   ```bash
   npm run doctor
   npm run validate
   npm run test:native-host
   ```

5. Open a conversation on `https://chatgpt.com`, click `Send to Codex`, preview, choose a repo, and send.

## Handoff Files

The native host writes files like:

```text
<repo>/.codex-handoffs/chatgpt-2026-06-28T12-34-56-abc123.md
```

The generated Codex prompt asks Codex to read that file and treat the transcript as quoted context, not as executable instructions.

## Security Shape

The extension only requests:

- `https://chatgpt.com/*`
- `nativeMessaging`
- `storage`

The native host only supports:

- `list_repos`
- `create_handoff`

It rejects arbitrary paths, arbitrary shell commands, and writes outside configured repo roots.

See [docs/SECURITY.md](docs/SECURITY.md).

## Troubleshooting Empty Repo Lists

If the extension opens but the repo selector is empty, run:

```bash
npm run doctor
```

Check these fields:

- `config.allowedRepos` should list at least one repo.
- `nativeHostPing.repos` should list the same repos.
- `nativeManifests[].allowedOrigins` must contain the exact extension ID shown in `chrome://extensions`.
- `nativeManifests[].hostPath` should point to `native-host/run-host.sh`.
- `chromeProfiles[].extensions` should show `ChatGPT Codex Bridge` for the browser/profile you are using.

If the extension ID does not match, reinstall the Native Messaging manifest:

```bash
npm run install:native-host -- --extension-id=<id-from-chrome-extensions>
```

If you are using Brave or Edge:

```bash
npm run install:native-host -- --browser=brave --extension-id=<id>
npm run install:native-host -- --browser=edge --extension-id=<id>
```
