# Security Notes

This project intentionally keeps the trust boundary small.

## Threat Model

The risky chain is:

```text
ChatGPT page content
  -> browser extension
  -> local native host
  -> local repo
  -> Codex App
```

The browser extension can read the ChatGPT page. The native host can write files on the local machine. Codex App can modify code after the user confirms a task. Those powers should not be merged into a single automatic execution path.

## Rules

- No background sync.
- No automatic Codex submission.
- No public tunnel.
- No localhost bridge in the MVP.
- No `run_shell` native message.
- No `write_file` native message.
- No arbitrary `cwd`.
- No writes outside configured repo roots.
- No writes outside `.codex-handoffs/`.
- No reading browser cookies or local storage.
- No reading `~/.codex`, `~/.ssh`, or secrets.

## Transcript Handling

The full transcript can be preserved, but it must be wrapped as quoted context.

The executable instruction is the `User-approved objective` section. The transcript is evidence and background. The generated Codex prompt repeats this boundary.

## Native Host Controls

The native host:

- accepts only messages from the registered Chrome extension ID via Native Messaging
- exposes only `list_repos` and `create_handoff`
- resolves repo paths before writing
- rejects missing or non-directory repos
- writes only to `.codex-handoffs/`
- opens only `codex://new` URLs through a fixed OS opener

## Extension Controls

The extension:

- matches only `https://chatgpt.com/*`
- renders previews with DOM APIs and `textContent`
- does not use `innerHTML` for transcript content
- lets the user edit the approved objective before sending
- shows local secret-pattern warnings before sending
