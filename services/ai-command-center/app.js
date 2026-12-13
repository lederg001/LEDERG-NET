(() => {
  const CORE = "https://lederg-core.lederg.workers.dev";
  const $ = id => document.getElementById(id);
  const state = {
    messages: [], tasks: [], agents: [], providers: [], busy: false,
    ai: null, catalogProviders: [], catalogModels: [], lastError: ""
  };
  const supportedKeyProviders = new Set(["groq", "openrouter", "gemini", "synap", "sambanova", "zai", "cerebras", "mistral"]);

  function showNotice(message, error = false) {
    const node = $("notice");
    node.textContent = message || "";
    node.classList.toggle("error", Boolean(error));
  }

  function showKeyNotice(message, error = false) {
    const node = $("key-notice");
    if (!node) return;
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
      const message = error.message || data.message || (response.status === 401 ? "Войди в LEDERG NET." : response.status === 403 ? "Эта функция доступна только владельцу и администраторам." : "HTTP " + response.status);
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
    if (!items.length) fragment.append(make("div", "empty-state", "Комната пока пустая. Опиши первую задачу — диспетчер назначит специалистов."));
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
      if (["queued", "running", "waiting_for_ai"].includes(task.status)) status.classList.add("running");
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
      if (["build_feature", "autonomous_build", "autonomous_maintenance"].includes(task.mode)) {
        const cycle = Number(task.cycleIndex || 0) + 1;
        const maxCycles = Number(task.maxCycles || 1);
        article.append(make("div", "task-cycle", "ЦИКЛ " + Math.min(cycle, maxCycles) + " / " + maxCycles + (task.deadlineAt ? " · ДО " + displayTime(task.deadlineAt) : "")));
      }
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

  function freeTierClass(value) {
    const text = String(value || "").toLowerCase();
    if (/trial|credit/.test(text)) return "trial";
    if (/promo|temporary|limited time/.test(text)) return "promo";
    if (/rate-limited free/.test(text)) return "rate";
    return "other";
  }

  function modalityLabel(value) {
    const map = { chat: "CHAT", code: "CODE", reasoning: "REASONING", vision: "VISION", image: "IMAGE", stt: "STT", tts: "TTS", embedding: "EMBEDDING", moderation: "MODERATION", video: "VIDEO" };
    return map[String(value || "").toLowerCase()] || String(value || "OTHER").toUpperCase();
  }

  function connectedModels() {
    const discovery = state.ai?.freeAiDiscovery || {};
    const verified = new Set();
    for (const item of [...(discovery.anonymousProviders || []), ...(discovery.keyedFreeModels || [])]) {
      if (item.toolCalling && !item.disabledAt) verified.add(String(item.provider) + "::" + String(item.model));
    }
    return verified;
  }

  function modelIsVerified(provider, model, verified = connectedModels()) {
    return verified.has(String(provider.providerId || provider.catalogId) + "::" + String(model.id));
  }

  function modelMatchesCapability(provider, model, capability, verified) {
    if (capability === "agent") return Boolean(model.agentCompatible);
    if (capability === "verified") return modelIsVerified(provider, model, verified);
    return true;
  }

  function matchesFilters(provider, models, verified = connectedModels()) {
    const query = String($("provider-search").value || "").trim().toLowerCase();
    const access = $("provider-filter-access").value;
    const cost = $("provider-filter-cost").value;
    const modality = $("provider-filter-modality").value;
    const status = $("provider-filter-status").value;
    const capability = $("provider-filter-agent").value;
    if (access === "api_key" && !provider.keyRequired) return false;
    if (access === "login" && provider.accessMethod !== "login") return false;
    if (access === "bundled" && provider.accessMethod !== "bundled") return false;
    if (access === "none" && provider.keyRequired) return false;
    const tier = freeTierClass(provider.freeType);
    if (cost !== "all" && tier !== cost) return false;
    if (status === "active" && provider.status !== "active") return false;
    if (status === "deprecated" && provider.status === "active") return false;
    const matchingModels = models.filter(model => {
      if (modality !== "all" && String(model.modality).toLowerCase() !== modality) return false;
      if (!modelMatchesCapability(provider, model, capability, verified)) return false;
      if (!query) return true;
      return [provider.name, model.id, model.modality, model.cost].some(value => String(value || "").toLowerCase().includes(query));
    });
    if (modality !== "all" || capability !== "all" || query) return matchingModels.length > 0;
    return true;
  }

  function renderCatalog() {
    const list = $("catalog-list");
    const providers = state.catalogProviders || [];
    const models = state.catalogModels || [];
    const verified = connectedModels();
    const providerModels = new Map();
    for (const model of models) {
      const key = model.providerCatalogId || model.provider;
      if (!providerModels.has(key)) providerModels.set(key, []);
      providerModels.get(key).push(model);
    }
    const fragment = document.createDocumentFragment();
    let visibleProviders = 0;
    let visibleModels = 0;
    for (const provider of providers) {
      const key = provider.catalogId || provider.name;
      const allModels = providerModels.get(key) || [];
      if (!matchesFilters(provider, allModels, verified)) continue;
      const query = String($("provider-search").value || "").trim().toLowerCase();
      const modality = $("provider-filter-modality").value;
      const filteredModels = allModels.filter(model => {
        if (modality !== "all" && String(model.modality).toLowerCase() !== modality) return false;
        if (!modelMatchesCapability(provider, model, $("provider-filter-agent").value, verified)) return false;
        if (!query) return true;
        return [provider.name, model.id, model.modality, model.cost].some(value => String(value || "").toLowerCase().includes(query));
      });
      const card = make("details", "catalog-provider");
      const summary = make("summary", "catalog-provider-summary");
      const titleWrap = make("div", "catalog-provider-title");
      const titleLine = make("div", "catalog-title-line");
      titleLine.append(make("b", "", provider.name));
      const keyTag = make("span", "catalog-pill " + (provider.keyRequired ? "requires-key" : "no-key"), provider.keyRequired ? "НУЖЕН КЛЮЧ" : provider.accessMethod === "login" ? "LOGIN" : provider.accessMethod === "bundled" ? "BUNDLED" : "БЕЗ КЛЮЧА");
      titleLine.append(keyTag);
      const subtitle = make("small", "", provider.freeType + " · " + provider.status + (provider.cardRequired ? " · карта нужна" : " · карта не нужна"));
      titleWrap.append(titleLine, subtitle);
      const badges = make("div", "catalog-provider-badges");
      badges.append(make("span", "catalog-count", filteredModels.length + " моделей"));
      if (provider.providerId && supportedKeyProviders.has(provider.providerId)) badges.append(make("span", "catalog-pill ready-connect", "ПОДКЛЮЧАЕТСЯ В AI LAB"));
      summary.append(titleWrap, badges);
      card.append(summary);

      const modelList = make("div", "catalog-model-list");
      for (const model of filteredModels) {
        const row = make("div", "catalog-model-row");
        const info = make("div", "catalog-model-info");
        info.append(make("b", "catalog-model-id", model.id));
        info.append(make("small", "catalog-model-meta", modalityLabel(model.modality) + " · " + model.cost + " · контекст " + (model.context || "—") + " · RPM " + (model.rpm || "—") + " · RPD " + (model.rpd || "—")));
        const actions = make("div", "catalog-model-tags");
        actions.append(make("span", "model-tag", model.agentCompatible ? "ТИП: АГЕНТ" : "НЕ ЧАТ-АГЕНТ"));
        const isVerified = modelIsVerified(provider, model, verified);
        if (isVerified) actions.append(make("span", "model-tag model-verified", "LIVE TOOL TEST ✓"));
        else if (model.agentCompatible) actions.append(make("span", "model-tag model-unverified", "ЕЩЁ НЕ ПРОВЕРЕНА"));
        row.append(info, actions);
        modelList.append(row);
      }
      if (!filteredModels.length) modelList.append(make("p", "empty-state", "Нет моделей под текущие фильтры."));
      if (provider.docsUrl || provider.url) {
        const links = make("div", "catalog-links");
        if (provider.url) {
          const a = make("a", "", "Страница провайдера ↗");
          a.href = provider.url; a.target = "_blank"; a.rel = "noopener noreferrer"; links.append(a);
        }
        if (provider.docsUrl) {
          const a = make("a", "", "API / документация ↗");
          a.href = provider.docsUrl; a.target = "_blank"; a.rel = "noopener noreferrer"; links.append(a);
        }
        modelList.append(links);
      }
      card.append(modelList);
      fragment.append(card);
      visibleProviders += 1;
      visibleModels += filteredModels.length;
    }
    if (!providers.length) fragment.append(make("p", "empty-state", "Каталог ещё не загружен. Запусти сканирование после входа."));
    else if (!visibleProviders) fragment.append(make("p", "empty-state", "Ничего не найдено. Измени фильтры."));
    list.replaceChildren(fragment);
    $("catalog-result-count").textContent = visibleProviders + " провайдеров · " + visibleModels + " моделей в выборке";
    $("catalog-provider-count").textContent = String(providers.length);
    $("catalog-model-count").textContent = String(models.length);
    $("agent-model-count").textContent = String(verified.size);
    $("catalog-verified-at").textContent = state.ai?.freeAiDiscovery?.catalogVerified
      ? "КАТАЛОГ ПРОВЕРЕН: " + state.ai.freeAiDiscovery.catalogVerified
      : "ИСТОЧНИК: GITHUB FREE INFERENCE";
  }

  function renderAnonymousRoutes() {
    const list = $("anonymous-routes-list");
    const items = state.ai?.freeAiDiscovery?.anonymousProviders || [];
    const fragment = document.createDocumentFragment();
    if (!items.length) fragment.append(make("p", "empty-state", "Пока нет подтверждённых анонимных моделей. Они появятся после live-теста."));
    for (const item of items) {
      const row = make("div", "connected-key-card");
      const heading = make("div", "connected-key-heading");
      heading.append(make("b", "", item.providerLabel || item.provider || "PUBLIC API"));
      heading.append(make("span", "key-status connected", "БЕЗ КЛЮЧА · LIVE ✓"));
      row.append(heading);
      row.append(make("div", "connected-key-meta", item.model || ""));
      row.append(make("small", "", "Function calling проверен · " + (item.verifiedAt ? "проверено " + new Date(item.verifiedAt).toLocaleString("ru-RU") : "статус неизвестен")));
      if (item.lastError) row.append(make("small", "key-error", item.lastError));
      fragment.append(row);
    }
    list.replaceChildren(fragment);
  }

  function renderConnectedKeys() {
    const list = $("connected-keys-list");
    const configs = state.ai?.fallbacks || [];
    const fragment = document.createDocumentFragment();
    const connected = configs.filter(item => item.tokenStoredEncrypted && !item.disabledAt);
    $("connected-key-count").textContent = String(connected.length);
    if (!configs.length) fragment.append(make("p", "empty-state", "Свои API-ключи пока не подключены."));
    for (const item of configs) {
      const card = make("div", "connected-key-card");
      const heading = make("div", "connected-key-heading");
      heading.append(make("b", "", item.providerLabel || item.provider || "AI PROVIDER"));
      heading.append(make("span", "key-status " + (item.connected ? "connected" : "disabled"), item.connected ? "АКТИВЕН" : "ОТКЛЮЧЁН"));
      const keyLine = make("div", "connected-key-meta", (item.keyHint || "••••••••") + " · " + (item.tokenStoredEncrypted ? "ЗАШИФРОВАНО" : "НЕ СОХРАНЁН"));
      const modelLine = make("small", "", "MODEL: " + (item.model || "не выбрана") + (item.disabledReason ? " · " + item.disabledReason : ""));
      const disconnect = make("button", "small-danger-button", "ОТКЛЮЧИТЬ");
      disconnect.type = "button";
      disconnect.addEventListener("click", async () => {
        disconnect.disabled = true;
        try {
          await api("llm/disconnect", { method: "POST", body: { provider: item.provider } });
          await refreshAiLab();
          showKeyNotice("Источник " + (item.providerLabel || item.provider) + " отключён.");
        } catch (error) {
          showKeyNotice(error.message, true);
          disconnect.disabled = false;
        }
      });
      card.append(heading, keyLine, modelLine, disconnect);
      fragment.append(card);
    }
    list.replaceChildren(fragment);
  }

  function renderAiLab() {
    const discovery = state.ai?.freeAiDiscovery || {};
    state.catalogProviders = discovery.catalogProviders || state.catalogProviders || [];
    state.catalogModels = discovery.catalogModels || state.catalogModels || [];
    $("discovery-state").textContent = discovery.status ? String(discovery.status).replaceAll("_", " ").toUpperCase() : "CATALOG NOT LOADED";
    $("discover-button").disabled = false;
    renderCatalog();
    renderConnectedKeys();
    renderAnonymousRoutes();
    const errors = discovery.errors || [];
    const errorBox = $("discovery-errors");
    if (errors.length) {
      const fragment = document.createDocumentFragment();
      for (const item of errors.slice(0, 10)) {
        const row = make("div", "discovery-error-item", (item.source || "Источник") + " · " + (item.status ? "HTTP " + item.status + " · " : "") + (item.error || "ошибка проверки"));
        fragment.append(row);
      }
      errorBox.replaceChildren(fragment);
      errorBox.hidden = false;
    } else {
      errorBox.replaceChildren();
      errorBox.hidden = true;
    }
  }

  async function refreshAiLab() {
    try {
      const data = await api("llm/status");
      state.ai = data.llm || null;
      renderAiLab();
    } catch (error) {
      $("discovery-state").textContent = "ACCESS REQUIRED";
      if (!state.catalogProviders.length) {
        $("catalog-list").replaceChildren(make("p", "empty-state", error.message || "Войди в LEDERG NET, чтобы загрузить каталог."));
      }
      $("connected-keys-list").replaceChildren(make("p", "empty-state", "Данные ключей доступны только после авторизации."));
      $("anonymous-routes-list").replaceChildren(make("p", "empty-state", "Статус анонимных API доступен после авторизации."));
    }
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
      $("provider-list").replaceChildren(make("p", "empty-state", "Ссылки на источники пока недоступны."));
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
    const mode = $("task-mode").value;
    const durationMinutes = Number($("task-duration").value || 60);
    const maxCycles = Number($("task-cycles").value || 12);
    showNotice(mode === "autonomous_maintenance"
      ? "Запускаю автономную команду: сканер → специалисты → разработчик → тесты → повторные циклы…"
      : "Диспетчер назначает специалистов и ставит задачу в Durable Queue…");
    try {
      const result = await api("team/chat", { method: "POST", body: { message, mode, durationMinutes, maxCycles } });
      input.value = "";
      const assigned = result.task?.assignedAgents || [];
      const cycleText = result.task?.maxCycles ? " · до " + result.task.maxCycles + " циклов" : "";
      showNotice("Задача принята · " + assigned.length + " специалистов" + cycleText + " · ID " + String(result.task?.id || "").slice(0, 8), false);
      await refresh();
    } catch (error) {
      showNotice(error.message || "Не удалось поставить задачу.", true);
    } finally {
      state.busy = false;
      $("send-button").disabled = false;
      input.focus();
    }
  });

  $("connect-key-form").addEventListener("submit", async event => {
    event.preventDefault();
    const button = $("connect-key-button");
    const tokenInput = $("key-token");
    const payload = {
      provider: $("key-provider").value,
      model: $("key-model").value.trim(),
      token: tokenInput.value.trim()
    };
    if (!payload.token) return;
    button.disabled = true;
    showKeyNotice("Проверяю API key, model ID и вызов инструментов. Ключ будет сохранён только после успешного теста…");
    try {
      const result = await api("llm/connect", { method: "POST", body: payload });
      tokenInput.value = "";
      $("key-model").value = "";
      showKeyNotice(result.message || "Ключ подключён и зашифрован.");
      await refreshAiLab();
    } catch (error) {
      showKeyNotice(error.message || "Не удалось подключить ключ.", true);
    } finally {
      tokenInput.value = "";
      button.disabled = false;
    }
  });

  $("discover-button").addEventListener("click", async () => {
    const button = $("discover-button");
    button.disabled = true;
    $("discovery-state").textContent = "SCANNING PROVIDERS…";
    try {
      const result = await api("providers/discover", { method: "POST", body: { force: true } });
      if (result.discovery) {
        const current = state.ai || {};
        current.freeAiDiscovery = {
          ...(current.freeAiDiscovery || {}),
          ...result.discovery,
          catalogProviders: result.discovery.catalogProviders || [],
          catalogModels: result.discovery.catalogModels || []
        };
        state.ai = current;
        renderAiLab();
      }
      showKeyNotice("Сканирование завершено: " + Number(result.discovery?.catalogProviderCount || 0) + " провайдеров · " + Number(result.discovery?.catalogModelCount || 0) + " моделей · " + Number(result.discovery?.probeCount || 0) + " тестов.");
      await refreshAiLab();
    } catch (error) {
      $("discovery-state").textContent = "SCAN FAILED";
      showKeyNotice(error.message || "Не удалось запустить сканирование.", true);
      button.disabled = false;
    }
  });

  for (const id of ["provider-search", "provider-filter-access", "provider-filter-cost", "provider-filter-modality", "provider-filter-status", "provider-filter-agent"]) {
    $(id).addEventListener("input", renderCatalog);
    $(id).addEventListener("change", renderCatalog);
  }

  const modelDefaults = {
    synap: "qwen3-coder-30b",
    groq: "openai/gpt-oss-20b"
  };
  $("key-provider").addEventListener("change", () => {
    $("key-model").value = modelDefaults[$("key-provider").value] || "";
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
  refreshAiLab();
  setInterval(refresh, 2600);
  setInterval(refreshAiLab, 15000);
})();