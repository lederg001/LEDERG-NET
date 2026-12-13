(() => {
  const CORE = "https://lederg-core.lederg.workers.dev";
  const $ = id => document.getElementById(id);
  const state = { messages: [], tasks: [], agents: [], providers: [], busy: false, lastError: "" };

  function showNotice(message, error = false) {
    const node = $("notice");
    node.textContent = message || "";
    node.classList.toggle("error", Boolean(error));
  }

  async function api(path, options = {}) {
    const response = await fetch(CORE + "/api/factory/" + path, {
      method: options.method || "GET",
      credentials: "include",
      cache: "no-store",
      headers: { "Accept": "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok || data.ok === false) {
      const error = data.error || {};
      const message = error.message || data.message || (response.status === 401 ? "Войди в LEDERG NET." : response.status === 403 ? "Эта комната доступна только владельцу и администраторам." : "HTTP " + response.status);
      throw new Error(message);
    }
    return data;
  }

  function make(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function displayTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  }

  function renderMessages(items) {
    const feed = $("chat-feed");
    const nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 110;
    const fragment = document.createDocumentFragment();
    if (!items.length) {
      fragment.append(make("div", "empty-state", "Комната пока пустая. Опиши первую задачу — диспетчер назначит специалистов."));
    }
    for (const item of items) {
      const role = item.role === "owner" ? "owner" : item.role === "system" ? "system" : "agent";
      const article = make("article", "chat-message " + role);
      const meta = make("div", "message-meta");
      const author = make("b", "message-author", item.author || item.agent || item.role || "TEAM");
      const kind = make("span", "message-kind", String(item.kind || "message").replaceAll("_", " "));
      const time = make("time", "message-time", displayTime(item.at));
      meta.append(author, kind, time);
      const content = make("div", "message-text", item.content || "");
      article.append(meta, content);
      fragment.append(article);
    }
    feed.replaceChildren(fragment);
    if (nearBottom) feed.scrollTop = feed.scrollHeight;
  }

  function renderTasks(tasks) {
    const list = $("task-list");
    const active = tasks.filter(task => ["queued", "running", "waiting_for_ai"].includes(task.status)).length;
    $("active-count").textContent = String(active).padStart(2, "0");
    const fragment = document.createDocumentFragment();
    if (!tasks.length) fragment.append(make("p", "empty-state", "Задач пока нет."));
    const modes = {
      site_audit: "ПОЛНЫЙ АУДИТ",
      idea_scan: "ПОИСК ИДЕЙ",
      build_feature: "РАЗРАБОТКА",
      autonomous_build: "СОЗДАНИЕ СЕРВИСА",
      autonomous_maintenance: "АВТОДОРАБОТКА",
      custom: "ЗАДАЧА КОМАНДЫ"
    };
    for (const task of tasks) {
      const article = make("article", "task-card");
      const top = make("div", "task-top");
      top.append(make("b", "task-mode", modes[task.mode] || "TEAM TASK"));
      const status = make("span", "task-state", String(task.status || "queued").toUpperCase());
      if (["queued", "running"].includes(task.status)) status.classList.add("running");
      else if (["completed", "completed_with_warnings"].includes(task.status)) status.classList.add("done");
      else if (["failed", "cancelled"].includes(task.status)) status.classList.add("failed");
      top.append(status);
      article.append(top);
      article.append(make("p", "task-prompt", task.prompt || ""));
      const progress = make("div", "task-progress");
      const bar = make("i");
      bar.style.width = Math.max(0, Math.min(100, Number(task.progress || 0))) + "%";
      progress.append(bar);
      article.append(progress);
      const meta = make("div", "task-meta");
      const agents = Array.isArray(task.assignedAgents) ? task.assignedAgents : [];
      meta.append(make("span", "", agents.length + " AGENTS"), make("span", "", Number(task.progress || 0) + "%"));
      article.append(meta);
      fragment.append(article);
    }
    list.replaceChildren(fragment);
  }

  function renderAgents(agents, tasks) {
    const active = new Set();
    for (const task of tasks) {
      if (!["queued", "running", "waiting_for_ai"].includes(task.status)) continue;
      for (const id of task.assignedAgents || []) active.add(id);
    }
    $("agent-count").textContent = String(agents.length);
    const list = $("agent-list");
    const fragment = document.createDocumentFragment();
    for (const agent of agents) {
      const assigned = active.has(agent.id);
      const row = make("div", "agent-row" + (assigned ? " assigned" : ""));
      const dot = make("span", "agent-dot");
      const names = make("div", "agent-labels");
      names.append(make("b", "agent-name", agent.name || agent.id), make("small", "agent-title", agent.title || ""));
      row.append(dot, names, make("span", "agent-status", assigned ? "ASSIGNED" : "READY"));
      fragment.append(row);
    }
    list.replaceChildren(fragment);
  }

  function renderProviders() {
    const list = $("provider-list");
    const fragment = document.createDocumentFragment();
    for (const provider of state.providers) {
      const card = make("div", "provider-card");
      const link = make("a", "", provider.name);
      link.href = provider.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const tag = make("span", "key-tag", provider.keyRequired ? "PERSONAL KEY" : "NO API KEY");
      const description = make("small", "", provider.description || "");
      card.append(link, tag, description);
      fragment.append(card);
    }
    list.replaceChildren(fragment);
  }

  async function refresh() {
    try {
      const [chat, taskData, agentData] = await Promise.all([
        api("team/chat?limit=180"),
        api("tasks?limit=18"),
        api("agents")
      ]);
      state.messages = chat.messages || [];
      state.tasks = taskData.tasks || [];
      state.agents = agentData.agents || [];
      renderMessages(state.messages);
      renderTasks(state.tasks);
      renderAgents(state.agents, state.tasks);
      $("connection-state").textContent = "ONLINE";
      $("connection-state").style.color = "var(--green)";
      $("connection-state").previousElementSibling.style.background = "var(--green)";
      state.lastError = "";
    } catch (error) {
      state.lastError = error.message || "Не удалось подключиться";
      $("connection-state").textContent = "ACCESS ERROR";
      $("connection-state").style.color = "#ff737a";
      showNotice(state.lastError, true);
    }
  }

  async function loadProviders() {
    try {
      const response = await fetch("./providers.json", { cache: "no-store" });
      if (!response.ok) throw new Error("CATALOG_HTTP_" + response.status);
      const data = await response.json();
      state.providers = data.providers || [];
      renderProviders();
    } catch {
      $("provider-list").replaceChildren(make("p", "empty-state", "Каталог источников пока недоступен."));
    }
  }

  $("message-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (state.busy) return;
    const input = $("message-input");
    const message = input.value.trim();
    if (!message) return;
    state.busy = true;
    $("send-button").disabled = true;
    showNotice("Диспетчер назначает специалистов и ставит задачу в Durable Queue…");
    try {
      const result = await api("team/chat", { method: "POST", body: { message } });
      input.value = "";
      const assigned = result.task?.assignedAgents || [];
      showNotice("Задача принята · " + assigned.length + " специалистов назначено · ID " + String(result.task?.id || "").slice(0, 8), false);
      await refresh();
    } catch (error) {
      showNotice(error.message || "Не удалось поставить задачу.", true);
    } finally {
      state.busy = false;
      $("send-button").disabled = false;
      input.focus();
    }
  });

  $("message-input").addEventListener("keydown", event => {
    if (event.key === "Enter" && event.ctrlKey) {
      event.preventDefault();
      $("message-form").requestSubmit();
    }
  });
  $("refresh-button").addEventListener("click", refresh);
  loadProviders();
  refresh();
  setInterval(refresh, 2600);
})();
