(() => {
  const $ = (id) => document.getElementById(id);
  const translations = {
    ru:{navigation:'Навигация',home:'Главная',search:'Поиск',quick:'Быстрый доступ',network:'СОСТОЯНИЕ СЕТИ',networkText:'Портал загружен. Доступность внешних сервисов зависит от соединения.',online:'СИСТЕМА АКТИВНА',networkPortal:'ЕДИНЫЙ ПОРТАЛ LEDERG',tagline:'Одна сеть. Все сервисы.',description:'Точка входа в экосистему LEDERG — быстро, удобно, в одном месте.',searchPlaceholder:'Найти что угодно в интернете...',searchButton:'ИСКАТЬ',searchPowered:'ПОИСКОВАЯ СИСТЕМА · DUCKDUCKGO',openSearch:'ОТКРЫТЬ ОТДЕЛЬНО',searchFallback:'Если поисковая выдача не загрузилась внутри портала, открой её отдельно:',servicesTitle:'СЕРВИСЫ LEDERG',servicesSubtitle:'Твои основные инструменты — в одном пространстве',mailDesc:'Почта и сообщения',boxDesc:'Облачное хранилище',messengerDesc:'Чаты и звонки',gameDesc:'Игры и игровые проекты',searchDesc:'Поиск по интернету',portalSource:'Исходный код портала',hostDesc:'Управление сайтами и публикация проектов LEDERG',hostButton:'ОТКРЫТЬ HOST',hostModalTitle:'LEDERG HOST готовится к запуску',hostModalText:'Раздел будет отвечать за размещение сайтов, управление проектами и настройку публикации. Сейчас эта функция ещё не подключена — кнопка не запускает несуществующие процессы.',close:'ЗАКРЫТЬ',workspaceBack:'← К ПОРТАЛУ',workspaceGo:'ПЕРЕЙТИ',workspaceOpen:'↗ ОТКРЫТЬ ОТДЕЛЬНО',workspaceHint:'Сервис открыт внутри LEDERG NET. Если сайт запрещает встроенный просмотр, открой его отдельно.',searchEmpty:'Введи поисковый запрос.'},
    uk:{navigation:'Навігація',home:'Головна',search:'Пошук',quick:'Швидкий доступ',network:'СТАН МЕРЕЖІ',networkText:'Портал завантажено. Доступність зовнішніх сервісів залежить від з’єднання.',online:'СИСТЕМА АКТИВНА',networkPortal:'ЄДИНИЙ ПОРТАЛ LEDERG',tagline:'Одна мережа. Усі сервіси.',description:'Точка входу в екосистему LEDERG — швидко, зручно, в одному місці.',searchPlaceholder:'Знайти будь-що в інтернеті...',searchButton:'ШУКАТИ',searchPowered:'ПОШУКОВА СИСТЕМА · DUCKDUCKGO',openSearch:'ВІДКРИТИ ОКРЕМО',searchFallback:'Якщо результати не завантажилися в порталі, відкрий їх окремо:',servicesTitle:'СЕРВІСИ LEDERG',servicesSubtitle:'Твої основні інструменти — в одному просторі',mailDesc:'Пошта та повідомлення',boxDesc:'Хмарне сховище',messengerDesc:'Чати та дзвінки',gameDesc:'Ігри та ігрові проєкти',searchDesc:'Пошук в інтернеті',portalSource:'Вихідний код порталу',hostDesc:'Керування сайтами та публікація проєктів LEDERG',hostButton:'ВІДКРИТИ HOST',hostModalTitle:'LEDERG HOST готується до запуску',hostModalText:'Розділ відповідатиме за розміщення сайтів, керування проєктами та налаштування публікації. Ця функція ще не підключена.',close:'ЗАКРИТИ',workspaceBack:'← ДО ПОРТАЛУ',workspaceGo:'ПЕРЕЙТИ',workspaceOpen:'↗ ВІДКРИТИ ОКРЕМО',workspaceHint:'Сервіс відкрито всередині LEDERG NET. Якщо сайт забороняє вбудований перегляд, відкрий його окремо.',searchEmpty:'Введи пошуковий запит.'},
    en:{navigation:'Navigation',home:'Home',search:'Search',quick:'Quick access',network:'NETWORK STATUS',networkText:'Portal loaded. External service availability depends on your connection.',online:'SYSTEM ONLINE',networkPortal:'THE LEDERG PORTAL',tagline:'One network. All services.',description:'Your entry point to the LEDERG ecosystem — fast, simple, all in one place.',searchPlaceholder:'Search for anything on the internet...',searchButton:'SEARCH',searchPowered:'SEARCH ENGINE · DUCKDUCKGO',openSearch:'OPEN SEPARATELY',searchFallback:'If results do not load inside the portal, open them separately:',servicesTitle:'LEDERG SERVICES',servicesSubtitle:'Your essential tools in one workspace',mailDesc:'Email and messages',boxDesc:'Cloud storage',messengerDesc:'Chats and calls',gameDesc:'Games and gaming projects',searchDesc:'Search the web',portalSource:'Portal source code',hostDesc:'Manage sites and publish LEDERG projects',hostButton:'OPEN HOST',hostModalTitle:'LEDERG HOST is coming soon',hostModalText:'This section will handle website hosting, project management, and deployment settings. It is not connected yet.',close:'CLOSE',workspaceBack:'← BACK TO PORTAL',workspaceGo:'GO',workspaceOpen:'↗ OPEN SEPARATELY',workspaceHint:'This service is displayed inside LEDERG NET. If the site blocks embedding, open it separately.',searchEmpty:'Enter a search query.'}
  };
  let lang = localStorage.getItem('lederg-net-language') || 'ru';
  if (!translations[lang]) lang = 'ru';
  function applyLanguage() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      if (translations[lang][key]) el.textContent = translations[lang][key];
    });
    $('search-input').placeholder = translations[lang].searchPlaceholder;
    $('language-button').textContent = lang.toUpperCase();
    $('language-button').setAttribute('aria-label', lang === 'ru' ? 'Змінити мову' : 'Change language');
  }
  $('language-button').addEventListener('click', () => {
    lang = lang === 'ru' ? 'uk' : lang === 'uk' ? 'en' : 'ru';
    localStorage.setItem('lederg-net-language', lang);
    applyLanguage();
    updateNetwork();
  });
  applyLanguage();

  const form = $('search-form');
  const input = $('search-input');
  const results = $('results-shell');
  const frame = $('search-results');
  function runSearch(query) {
    const value = String(query || '').trim();
    if (!value) { input.focus(); input.setCustomValidity(translations[lang].searchEmpty); input.reportValidity(); return; }
    input.setCustomValidity('');
    const encoded = encodeURIComponent(value);
    frame.src = 'https://html.duckduckgo.com/html/?q=' + encoded;
    $('external-search').href = 'https://duckduckgo.com/?q=' + encoded + '&ia=web';
    $('fallback-search').href = 'https://duckduckgo.com/?q=' + encoded + '&ia=web';
    $('results-query').textContent = ' · ' + value;
    results.classList.add('open');
    results.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest'});
  }
  input.addEventListener('input', () => input.setCustomValidity(''));
  form.addEventListener('submit', (event) => { event.preventDefault(); runSearch(input.value); });
  $('close-results').addEventListener('click', () => { results.classList.remove('open'); frame.src = 'about:blank'; });
  $('search-shortcut').addEventListener('click', () => setTimeout(() => input.focus(), 0));
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); input.focus(); input.select(); }
    if (event.key === 'Escape' && results.classList.contains('open')) { results.classList.remove('open'); frame.src = 'about:blank'; }
  });


  const workspace = $('workspace');
  const serviceFrame = $('service-frame');
  const browserAddress = $('browser-address');
  const internalServices = Object.freeze({
    'ledmail.cc.cd': { name: 'LEDERG MAIL' },
    'lederg-box.cc.cd': { name: 'LEDERG BOX' },
    'lederg-messenger.cc.cd': { name: 'LEDERG MESSENGER' },
    'lederg-game.cc.cd': { name: 'LEDERG GAME' },
    'lederg-music.cc.cd': { name: 'LEDERG MUSIC' },
    'lederg-squad.cc.cd': { name: 'LEDERG SQUAD' }
  });
  let currentWorkspaceUrl = '';

  function normalizeWorkspaceUrl(raw) {
    let value = String(raw || '').trim();
    if (!value) throw new Error('Введите адрес сайта.');
    const lowerValue = value.toLowerCase();
    const hasProtocol = lowerValue.startsWith('https://') || lowerValue.startsWith('http://');
    if (!hasProtocol) value = 'https://' + value;
    const url = new URL(value);
    if (url.hostname.toLowerCase() === location.hostname.toLowerCase()) throw new Error('Нельзя открыть сам LEDERG NET внутри себя.');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) {
      throw new Error('Разрешены только обычные HTTP/HTTPS-адреса без логина и пароля в URL.');
    }
    return url;
  }

  function openWorkspace(name, rawUrl) {
    const destination = normalizeWorkspaceUrl(rawUrl);
    currentWorkspaceUrl = destination.href;
    $('workspace-title').textContent = String(name || destination.hostname).slice(0, 80);
    browserAddress.value = destination.href;
    $('workspace-external').href = destination.href;
    workspace.hidden = false;
    document.body.classList.add('workspace-open');
    serviceFrame.src = destination.href;
    workspace.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  function closeWorkspace() {
    workspace.hidden = true;
    document.body.classList.remove('workspace-open');
    serviceFrame.src = 'about:blank';
    currentWorkspaceUrl = '';
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link) return;
    let target;
    try { target = new URL(link.href, location.href); } catch { return; }
    const service = internalServices[target.hostname.toLowerCase()];
    if (!service) return;
    event.preventDefault();
    try { openWorkspace(service.name, target.href); }
    catch (error) { window.alert(error.message); }
  });

  $('browser-address-form').addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const destination = normalizeWorkspaceUrl(browserAddress.value);
      const service = internalServices[destination.hostname.toLowerCase()];
      openWorkspace(service?.name || destination.hostname, destination.href);
      browserAddress.setCustomValidity('');
    } catch (error) {
      browserAddress.setCustomValidity(error.message);
      browserAddress.reportValidity();
    }
  });
  browserAddress.addEventListener('input', () => browserAddress.setCustomValidity(''));
  $('workspace-home').addEventListener('click', closeWorkspace);
  $('workspace-close').addEventListener('click', closeWorkspace);
  $('workspace-reload').addEventListener('click', () => {
    if (currentWorkspaceUrl) serviceFrame.src = currentWorkspaceUrl;
  });

  const dialog = $('host-dialog');
  $('host-button').addEventListener('click', () => dialog.showModal());
  $('host-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

  function updateNetwork() {
    const online = navigator.onLine;
    $('connection-label').textContent = online ? translations[lang].online : (lang === 'en' ? 'OFFLINE MODE' : 'ОФЛАЙН-РЕЖИМ');
    $('connection-dot').style.background = online ? 'var(--green)' : 'var(--red)';
  }
  window.addEventListener('online', updateNetwork);
  window.addEventListener('offline', updateNetwork);
  updateNetwork();
  function updateClock() {
    const now = new Date();
    $('moscow-time').textContent = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now) + ' MSK';
  }
  updateClock();
  setInterval(updateClock, 1000);
  $('year').textContent = new Date().getFullYear();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
})();
