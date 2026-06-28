const NATIVE_HOST = "com.local.chatgpt_codex_bridge";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse, (error) => {
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
  });
  return true;
});

async function handleMessage(message, sender) {
  if (!message || typeof message !== "object") {
    throw new Error("Expected bridge message object.");
  }

  switch (message.type) {
    case "bridge.ping":
      return sendNative({ type: "ping" });
    case "bridge.listRepos":
      ensureTrustedSender(sender, { requireChatGPT: false });
      return sendNative({ type: "list_repos" });
    case "bridge.createHandoff":
      ensureTrustedSender(sender, { requireChatGPT: true });
      return sendNative({
        type: "create_handoff",
        repoId: message.repoId,
        objective: message.objective,
        source: message.source,
        messages: message.messages
      });
    default:
      throw new Error(`Unsupported bridge message: ${String(message.type)}`);
  }
}

function ensureTrustedSender(sender, { requireChatGPT }) {
  if (sender.id !== chrome.runtime.id) {
    throw new Error("Rejected message from unexpected extension sender.");
  }

  if (!requireChatGPT) {
    return;
  }

  const senderUrl = sender.url || sender.tab?.url || "";
  let parsed;
  try {
    parsed = new URL(senderUrl);
  } catch {
    throw new Error("Rejected message without a valid sender URL.");
  }

  if (parsed.protocol !== "https:" || parsed.hostname !== "chatgpt.com") {
    throw new Error("Create handoff is allowed only from chatgpt.com.");
  }
}

function sendNative(payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendNativeMessage(NATIVE_HOST, payload, (response) => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }
      if (!response || typeof response !== "object") {
        reject(new Error("Native host returned an empty response."));
        return;
      }
      resolve(response);
    });
  });
}
