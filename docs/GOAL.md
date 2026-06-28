# Goal

Build a local bridge that turns a ChatGPT conversation into a Codex App task without giving a web page direct execution control over the user's machine.

## Product Boundary

This is a handoff product, not a sync product.

ChatGPT owns:

- brainstorming
- product discussion
- solution shaping
- final human-approved objective

Codex App owns:

- local repo selection
- execution confirmation
- sandbox and approvals
- diff review
- commit and PR flow

The bridge owns:

- extracting conversation context
- letting the user preview the handoff
- writing an auditable markdown file into a whitelisted repo
- opening Codex App with a prompt that references that file

## MVP Acceptance Criteria

- The extension appears only on `https://chatgpt.com/*`.
- The user must click `Send to Codex`; there is no background sync.
- The user sees and can edit the objective before sending.
- The native host writes only to `.codex-handoffs/` inside an allowed repo.
- The native host opens Codex App with `codex://new`.
- Codex receives a short prompt pointing at the handoff file.
- The full transcript is preserved in the local handoff file as quoted context.

## Non-Goals

- Automatic ChatGPT-to-Codex synchronization
- Automatically submitting prompts in Codex App
- Writing to arbitrary local paths
- Running arbitrary shell commands
- Using `codex app-server` in the MVP
- Using public tunnels or localhost HTTP APIs
