const testButton = document.getElementById("test");
const statusNode = document.getElementById("status");
const reposNode = document.getElementById("repos");

testButton.addEventListener("click", () => {
  void testNativeHost();
});

void testNativeHost();

async function testNativeHost() {
  statusNode.textContent = "Checking native host...";
  reposNode.replaceChildren();

  try {
    const ping = await sendRuntimeMessage({ type: "bridge.ping" });
    if (!ping.ok) {
      throw new Error(ping.error || "Native host ping failed.");
    }

    const repos = await sendRuntimeMessage({ type: "bridge.listRepos" });
    if (!repos.ok) {
      throw new Error(repos.error || "Native host repo list failed.");
    }

    statusNode.textContent = `Connected to ${ping.hostName} ${ping.hostVersion}.`;
    renderRepos(repos.repos || []);
  } catch (error) {
    statusNode.textContent = error instanceof Error ? error.message : String(error);
  }
}

function renderRepos(repos) {
  reposNode.replaceChildren();
  if (repos.length === 0) {
    reposNode.textContent = "No repos configured.";
    return;
  }

  for (const repo of repos) {
    const wrapper = document.createElement("div");
    wrapper.className = "repo";
    const title = document.createElement("strong");
    title.textContent = repo.label;
    const path = document.createElement("div");
    path.textContent = repo.path;
    wrapper.append(title, path);
    reposNode.appendChild(wrapper);
  }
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
