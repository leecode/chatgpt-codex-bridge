(() => {
  const BUTTON_CLASS = "chatgpt-codex-bridge-button";
  const BACKDROP_CLASS = "chatgpt-codex-bridge-backdrop";

  mountButton();
  const observer = new MutationObserver(() => mountButton());
  observer.observe(document.documentElement, { childList: true, subtree: true });

  function mountButton() {
    if (document.querySelector(`.${BUTTON_CLASS}`)) {
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;
    button.textContent = "Send to Codex";
    button.addEventListener("click", () => {
      void openBridgeDialog();
    });
    document.body.appendChild(button);
  }

  async function openBridgeDialog() {
    closeExistingDialog();

    const messages = extractMessages();
    if (messages.length === 0) {
      window.alert("No ChatGPT messages were found on this page.");
      return;
    }

    const backdrop = document.createElement("div");
    backdrop.className = BACKDROP_CLASS;
    const panel = el("div", "chatgpt-codex-bridge-panel");
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    const state = {
      messages,
      repos: [],
      selectedRepoId: "",
      objective: deriveObjective(messages),
      warnings: findSecretWarnings(messages),
      status: "Loading local repos...",
      busy: true,
      result: null
    };

    renderDialog(panel, state);

    try {
      const response = await sendRuntimeMessage({ type: "bridge.listRepos" });
      if (!response.ok) {
        throw new Error(response.error || "Native host failed to list repos.");
      }
      state.repos = response.repos || [];
      state.selectedRepoId = state.repos[0]?.id || "";
      state.status = state.repos.length
        ? "Review the handoff before sending."
        : "No repos are configured in native-host/config.json.";
    } catch (error) {
      state.status = error instanceof Error ? error.message : String(error);
    } finally {
      state.busy = false;
      renderDialog(panel, state);
    }
  }

  function renderDialog(panel, state) {
    panel.replaceChildren();

    const header = el("div", "chatgpt-codex-bridge-header");
    const title = el("h2", "chatgpt-codex-bridge-title", "Create Codex Handoff");
    const closeButton = actionButton("Close", () => closeExistingDialog());
    header.append(title, closeButton);

    const body = el("div", "chatgpt-codex-bridge-body");
    const meta = el("div", "chatgpt-codex-bridge-meta");
    meta.append(
      pill(`${state.messages.length} messages`),
      pill(`${countChars(state.messages).toLocaleString()} chars`)
    );
    for (const warning of state.warnings) {
      meta.append(pill(`${warning.label}: ${warning.count}`, true));
    }
    body.appendChild(meta);

    if (state.result) {
      const result = el("div", "chatgpt-codex-bridge-result");
      result.appendChild(el("strong", "", "Handoff created"));
      const detail = document.createElement("pre");
      detail.textContent = [
        `File: ${state.result.filePath}`,
        "",
        "Codex prompt:",
        state.result.codexPrompt
      ].join("\n");
      result.appendChild(detail);
      body.appendChild(result);
    }

    const repoField = field("Target repo");
    const repoSelect = document.createElement("select");
    repoSelect.className = "chatgpt-codex-bridge-select";
    repoSelect.disabled = state.busy || state.repos.length === 0;
    for (const repo of state.repos) {
      const option = document.createElement("option");
      option.value = repo.id;
      option.textContent = `${repo.label} - ${repo.path}`;
      repoSelect.appendChild(option);
    }
    repoSelect.value = state.selectedRepoId;
    repoSelect.addEventListener("change", () => {
      state.selectedRepoId = repoSelect.value;
      renderDialog(panel, state);
    });
    repoField.appendChild(repoSelect);
    body.appendChild(repoField);

    const grid = el("div", "chatgpt-codex-bridge-grid");
    const left = document.createElement("div");
    const right = document.createElement("div");

    const objectiveField = field("User-approved objective");
    const objectiveArea = document.createElement("textarea");
    objectiveArea.className = "chatgpt-codex-bridge-textarea";
    objectiveArea.value = state.objective;
    objectiveArea.addEventListener("input", () => {
      state.objective = objectiveArea.value;
      const preview = panel.querySelector("[data-bridge-preview]");
      if (preview) {
        preview.value = buildPreviewMarkdown(state);
      }
    });
    objectiveField.appendChild(objectiveArea);
    left.appendChild(objectiveField);

    const transcriptField = field("Transcript preview");
    const transcriptArea = document.createElement("textarea");
    transcriptArea.className = "chatgpt-codex-bridge-textarea chatgpt-codex-bridge-preview";
    transcriptArea.readOnly = true;
    transcriptArea.dataset.bridgePreview = "true";
    transcriptArea.value = buildPreviewMarkdown(state);
    transcriptField.appendChild(transcriptArea);
    right.appendChild(transcriptField);

    grid.append(left, right);
    body.appendChild(grid);

    const footer = el("div", "chatgpt-codex-bridge-footer");
    const status = el("div", "chatgpt-codex-bridge-status", state.status);
    const actions = el("div", "chatgpt-codex-bridge-actions");
    const cancelButton = actionButton("Cancel", () => closeExistingDialog());
    const sendButton = actionButton("Send to Codex App", async () => {
      await sendHandoff(panel, state);
    }, true);
    sendButton.disabled = state.busy || !state.selectedRepoId || !state.objective.trim();
    actions.append(cancelButton, sendButton);
    footer.append(status, actions);

    panel.append(header, body, footer);
  }

  async function sendHandoff(panel, state) {
    state.busy = true;
    state.status = "Writing handoff and opening Codex App...";
    renderDialog(panel, state);

    try {
      const response = await sendRuntimeMessage({
        type: "bridge.createHandoff",
        repoId: state.selectedRepoId,
        objective: state.objective,
        source: {
          title: document.title,
          url: location.href,
          capturedAt: new Date().toISOString()
        },
        messages: state.messages
      });

      if (!response.ok) {
        throw new Error(response.error || "Native host failed to create handoff.");
      }

      state.result = response;
      state.status = `Handoff written: ${response.relativePath}`;
    } catch (error) {
      state.status = error instanceof Error ? error.message : String(error);
    } finally {
      state.busy = false;
      renderDialog(panel, state);
    }
  }

  function extractMessages() {
    const roleNodes = [...document.querySelectorAll("[data-message-author-role]")];
    const seen = new Set();
    const messages = [];

    for (const node of roleNodes) {
      const role = normalizeRole(node.getAttribute("data-message-author-role"));
      const root = node.closest("[data-testid^='conversation-turn-']") || node;
      if (seen.has(root)) {
        continue;
      }
      seen.add(root);

      const text = extractMessageText(root, node).trim();
      if (!text) {
        continue;
      }
      messages.push({
        role,
        text,
        index: messages.length + 1
      });
    }

    return messages;
  }

  function extractMessageText(root, roleNode) {
    const roleText = extractElementText(roleNode).trim();
    if (root === roleNode) {
      return roleText;
    }

    const rootText = extractElementText(root).trim();
    if (!rootText) {
      return roleText;
    }

    // Newer ChatGPT turns can render the visible answer in sibling containers
    // after the author-role node, especially around the reasoning summary UI.
    return rootText.length > roleText.length ? rootText : roleText;
  }

  function extractElementText(element) {
    const clone = element.cloneNode(true);
    clone
      .querySelectorAll(
        [
          "button",
          "svg",
          "style",
          "script",
          "noscript",
          "[aria-hidden='true']",
          ".chatgpt-codex-bridge-button",
          ".chatgpt-codex-bridge-backdrop"
        ].join(",")
      )
      .forEach((node) => node.remove());

    for (const pre of clone.querySelectorAll("pre")) {
      const code = pre.innerText || pre.textContent || "";
      const fence = fenceFor(code);
      pre.replaceWith(document.createTextNode(`\n\n${fence}\n${code.trim()}\n${fence}\n\n`));
    }

    return cleanupText(clone.innerText || clone.textContent || "");
  }

  function cleanupText(value) {
    return value
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{4,}/g, "\n\n\n")
      .trim();
  }

  function deriveObjective(messages) {
    const lastUser = [...messages].reverse().find((message) => message.role === "user");
    const request = lastUser ? truncate(lastUser.text, 1400) : "";
    return [
      "Use the ChatGPT handoff context to implement the final approved plan in the selected repo.",
      "",
      "Most recent user request:",
      request
    ]
      .join("\n")
      .trim();
  }

  function buildPreviewMarkdown(state) {
    const lines = [
      "# Handoff from ChatGPT",
      "",
      "## User-approved objective",
      "",
      state.objective.trim(),
      "",
      "## Full ChatGPT transcript",
      ""
    ];

    for (const message of state.messages) {
      const fence = fenceFor(message.text);
      lines.push(`### Message ${message.index}: ${message.role}`, "", `${fence}text`, message.text, fence, "");
    }
    return `${lines.join("\n").trim()}\n`;
  }

  function findSecretWarnings(messages) {
    const checks = [
      { label: "OpenAI key", regex: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
      { label: "AWS key", regex: /\bAKIA[0-9A-Z]{16}\b/g },
      { label: "Private key", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
      {
        label: "Token-like text",
        regex: /\b(password|api[_-]?key|token|secret)\b\s*[:=]\s*["']?[^"'\s]{8,}/gi
      }
    ];
    const transcript = messages.map((message) => message.text).join("\n");
    return checks
      .map((check) => ({
        label: check.label,
        count: [...transcript.matchAll(check.regex)].length
      }))
      .filter((warning) => warning.count > 0);
  }

  function normalizeRole(role) {
    if (role === "user" || role === "assistant" || role === "system" || role === "tool") {
      return role;
    }
    return "unknown";
  }

  function closeExistingDialog() {
    document.querySelector(`.${BACKDROP_CLASS}`)?.remove();
  }

  function field(labelText) {
    const wrapper = el("label", "chatgpt-codex-bridge-field");
    wrapper.appendChild(el("span", "chatgpt-codex-bridge-label", labelText));
    return wrapper;
  }

  function actionButton(label, onClick, primary = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = primary
      ? "chatgpt-codex-bridge-action chatgpt-codex-bridge-action-primary"
      : "chatgpt-codex-bridge-action";
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  function pill(text, warning = false) {
    return el(
      "span",
      warning ? "chatgpt-codex-bridge-pill chatgpt-codex-bridge-pill-warning" : "chatgpt-codex-bridge-pill",
      text
    );
  }

  function el(tagName, className, text) {
    const node = document.createElement(tagName);
    if (className) {
      node.className = className;
    }
    if (text != null) {
      node.textContent = text;
    }
    return node;
  }

  function countChars(messages) {
    return messages.reduce((sum, message) => sum + message.text.length, 0);
  }

  function truncate(value, limit) {
    if (value.length <= limit) {
      return value;
    }
    return `${value.slice(0, limit - 20)}\n[truncated in objective preview]`;
  }

  function fenceFor(text) {
    const matches = text.match(/`+/g) ?? [];
    const longest = matches.reduce((max, match) => Math.max(max, match.length), 2);
    return "`".repeat(longest + 1);
  }

  function sendRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) {
          reject(new Error(lastError.message));
          return;
        }
        resolve(response);
      });
    });
  }
})();
