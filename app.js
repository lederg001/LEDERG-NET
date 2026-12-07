(() => {
  'use strict';
  const CORE = 'https://lederg-core.lederg.workers.dev';
  const MAIL = 'https://ledmail.cc.cd/';
  const $ = (id) => document.getElementById(id);
  let mailLoaded = false, tracks = [], chosenFile = null, authUser = null, pendingModule = null, authMode = 'login';
  const languages = {
    ru:{searchPlaceholder:'Что будем искать?',searchButton:'ИСКАТЬ',online:'АКТИВНА',offline:'ОФЛАЙН',checking:'ПРОВЕРКА DNS',dohOn:'DOH ДОСТУПЕН',dohOff:'DOH НЕДОСТУПЕН',searchStart:'Введи запрос, чтобы начать поиск.',searching:'Ищем в сети LEDERG...',empty:'По этому запросу ничего не найдено.',searchError:'Поиск временно недоступен.',musicLoading:'Загрузка библиотеки...',musicNotReady:'GitHub хранилище недоступно. Проверь GITHUB_TOKEN и права Contents в приватном репозитории.',musicError:'Не удалось загрузить библиотеку.',libraryEmpty:'Библиотека пуста. Добавь первый трек через управление библиотекой.',play:'СЛУШАТЬ',delete:'УДАЛИТЬ',nothing:'Ничего не выбрано',fileNone:'Файл не выбран',upload:'ЗАГРУЗИТЬ В БИБЛИОТЕКУ',chooseFile:'Сначала выбери аудиофайл.',adminKey:'Введи ключ администратора музыки.',uploading:'Загружаем трек...',uploaded:'Трек добавлен.',uploadError:'Ошибка загрузки:',deleting:'Удаляем трек...',deleted:'Трек удалён.',deleteError:'Ошибка удаления:',confirmDelete:'Удалить этот трек?',noTrack:'Трек недоступен.'},
    uk:{searchPlaceholder:'Що будемо шукати?',searchButton:'ШУКАТИ',online:'АКТИВНА',offline:'ОФЛАЙН',checking:'ПЕРЕВІРКА DNS',dohOn:'DOH ДОСТУПНИЙ',dohOff:'DOH НЕДОСТУПНИЙ',searchStart:'Введи запит, щоб почати пошук.',searching:'Шукаємо в мережі LEDERG...',empty:'За цим запитом нічого не знайдено.',searchError:'Пошук тимчасово недоступний.',musicLoading:'Завантаження бібліотеки...',musicNotReady:'Сховище GitHub недоступне. Перевір GITHUB_TOKEN та права Contents у приватному репозиторії.',musicError:'Не вдалося завантажити бібліотеку.',libraryEmpty:'Бібліотека порожня. Додай перший трек через керування бібліотекою.',play:'СЛУХАТИ',delete:'ВИДАЛИТИ',nothing:'Нічого не вибрано',fileNone:'Файл не вибрано',upload:'ЗАВАНТАЖИТИ ДО БІБЛІОТЕКИ',chooseFile:'Спочатку вибери аудіофайл.',adminKey:'Введи ключ адміністратора музики.',uploading:'Завантажуємо трек...',uploaded:'Трек додано.',uploadError:'Помилка завантаження:',deleting:'Видаляємо трек...',deleted:'Трек видалено.',deleteError:'Помилка видалення:',confirmDelete:'Видалити цей трек?',noTrack:'Трек недоступний.'},
    en:{searchPlaceholder:'What are you looking for?',searchButton:'SEARCH',online:'ONLINE',offline:'OFFLINE',checking:'CHECKING DNS',dohOn:'DOH AVAILABLE',dohOff:'DOH UNAVAILABLE',searchStart:'Enter a query to start searching.',searching:'Searching the LEDERG network...',empty:'No results found.',searchError:'Search is temporarily unavailable.',musicLoading:'Loading library...',musicNotReady:'GitHub storage is unavailable. Check GITHUB_TOKEN and Contents permissions in the private repository.',musicError:'Unable to load the library.',libraryEmpty:'The library is empty. Add the first track in Library Management.',play:'PLAY',delete:'DELETE',nothing:'Nothing selected',fileNone:'No file selected',upload:'UPLOAD TO LIBRARY',chooseFile:'Choose an audio file first.',adminKey:'Enter the music administrator key.',uploading:'Uploading track...',uploaded:'Track added.',uploadError:'Upload error:',deleting:'Deleting track...',deleted:'Track deleted.',deleteError:'Delete error:',confirmDelete:'Delete this track?',noTrack:'Track unavailable.'}
  };
  let lang = localStorage.getItem('lederg-net-language') || 'ru';
  if (!languages[lang]) lang = 'ru';
  const t = (key) => languages[lang][key] || languages.ru[key] || key;
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sizeText = (bytes) => bytes < 1048576 ? Math.round(bytes/1024)+' KB' : (bytes/1048576).toFixed(1)+' MB';

  async function api(path, options={}) {
    const response = await fetch(CORE + path, {cache:'no-store', credentials:'include', ...options});
    const type = response.headers.get('content-type') || '';
    if (type.includes('json')) {
      const data = await response.json();
      if (!response.ok || data.ok === false) { const error = new Error(data.error?.message || ('HTTP '+response.status)); error.code = data.error?.code || ''; throw error; }
      return data;
    }
    if (!response.ok) throw new Error('HTTP '+response.status);
    return response;
  }


  function updateAccountUI() {
    $('account-name').textContent = authUser ? '@'+(authUser.login || authUser.first_name || 'USER') : 'ГОСТЬ';
    $('account-button').hidden = Boolean(authUser);
    $('logout-button').hidden = !authUser;
    $('music-admin').hidden = !authUser || !['owner','admin'].includes(String(authUser.role||'').toLowerCase());
  }
  function openAuth(mode='login') {
    authMode = mode;
    const isRegister = mode === 'register';
    const passwordField = $('auth-password');
    const confirmField = $('auth-confirm');
    $('auth-title').textContent = isRegister ? 'СОЗДАТЬ АККАУНТ' : 'ЕДИНЫЙ АККАУНТ';
    $('auth-submit').textContent = isRegister ? 'СОЗДАТЬ АККАУНТ' : 'ВОЙТИ В LEDERG';
    $('auth-switch').textContent = isRegister ? 'У меня уже есть аккаунт' : 'Создать новый аккаунт';
    $('auth-confirm-row').hidden = !isRegister;
    passwordField.setAttribute('autocomplete', isRegister ? 'new-password' : 'current-password');
    if (isRegister) {
      passwordField.setAttribute('minlength','10');
      confirmField.required = true;
      $('auth-rules').hidden = false;
      $('auth-rules').textContent = 'Логин: 3–32 символа, только латиница, цифры, точка, дефис или подчёркивание. Пароль: 10–128 символов.';
    } else {
      passwordField.removeAttribute('minlength');
      confirmField.required = false;
      $('auth-rules').hidden = true;
      $('auth-rules').textContent = '';
    }
    $('auth-status').textContent = '';
    $('auth-modal').hidden = false;
    $('auth-login').focus();
  }
  function closeAuth() { $('auth-modal').hidden = true; }
  async function checkAuth() {
    try {
      const data = await api('/api/auth/me', {headers:{Accept:'application/json'}});
      authUser = data.user || null;
    } catch (_) { authUser = null; }
    updateAccountUI();
  }
  $('account-button').addEventListener('click', () => openAuth('login'));
  $('logout-button').addEventListener('click', async () => {
    try { await api('/api/auth/logout', {method:'POST'}); } catch (_) {}
    if ($('mail-frame').contentWindow) $('mail-frame').contentWindow.postMessage({type:'LEDERG_NET_LOGOUT'}, new URL(MAIL).origin);
    authUser = null;
    updateAccountUI();
    tracks = [];
    $('audio-player').pause();
    $('audio-player').removeAttribute('src');
    $('now-playing-title').textContent = t('nothing');
    selectView('search');
  });
  $('auth-close').addEventListener('click', closeAuth);
  $('auth-modal').addEventListener('click', event => { if (event.target === $('auth-modal')) closeAuth(); });
  $('auth-switch').addEventListener('click', () => openAuth(authMode === 'login' ? 'register' : 'login'));
  $('auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const login = $('auth-login').value.trim();
    const normalizedLogin = login.toLowerCase();
    const password = $('auth-password').value;
    const confirm = $('auth-confirm').value;
    if (authMode === 'register') {
      const loginValid = normalizedLogin.length >= 3 && normalizedLogin.length <= 32 &&
        /^[a-z0-9][a-z0-9._-]*$/.test(normalizedLogin) &&
        !normalizedLogin.endsWith('.') && !normalizedLogin.includes('..');
      if (!loginValid) {
        $('auth-status').textContent = 'Логин должен содержать 3–32 символа: латиница, цифры, точка, дефис или подчёркивание. Не используй @ и пробелы.';
        $('auth-login').focus();
        return;
      }
      if (password.length < 10 || password.length > 128) {
        $('auth-status').textContent = 'Пароль должен содержать от 10 до 128 символов.';
        $('auth-password').focus();
        return;
      }
      if (password !== confirm) {
        $('auth-status').textContent = 'Пароли не совпадают.';
        $('auth-confirm').focus();
        return;
      }
    }
    $('auth-submit').disabled = true;
    $('auth-status').textContent = authMode === 'register' ? 'СОЗДАЁМ АККАУНТ...' : 'ПРОВЕРЯЕМ УЧЁТНУЮ ЗАПИСЬ...';
    try {
      const data = await api('/api/auth/'+authMode, {
        method:'POST',
        headers:{'Content-Type':'application/json','Accept':'application/json'},
        body:JSON.stringify({login:authMode === 'register' ? normalizedLogin : login,password})
      });
      authUser = data.user || null;
      updateAccountUI();
      closeAuth();
      const next = pendingModule;
      pendingModule = null;
      if (next) selectView(next);
      else if (mailLoaded) sendMailBridgeToken();
    } catch (error) {
      $('auth-status').textContent = error.message || 'Не удалось войти.';
    } finally {
      $('auth-submit').disabled = false;
    }
  });

  function selectView(name) {
    if ((name === 'mail' || name === 'music') && !authUser) {
      pendingModule = name;
      openAuth('login');
      return;
    }
    document.querySelectorAll('.nav-button').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    document.querySelectorAll('.view').forEach(v => {
      const active = v.id === 'view-'+name;
      v.hidden = !active;
      v.classList.toggle('active', active);
    });
    $('current-module').textContent = name.toUpperCase();
    if (name === 'mail') loadMail();
    if (name === 'music') loadMusic();
    if (name === 'search') $('search-input').focus({preventScroll:true});
  }
  document.querySelectorAll('.nav-button').forEach(b => b.addEventListener('click', () => selectView(b.dataset.view)));

  $('language-button').addEventListener('click', () => {
    lang = lang === 'ru' ? 'uk' : lang === 'uk' ? 'en' : 'ru';
    localStorage.setItem('lederg-net-language', lang);
    $('language-button').textContent = lang.toUpperCase();
    $('search-input').placeholder = t('searchPlaceholder');
    $('search-button').textContent = t('searchButton');
    $('online-state').textContent = navigator.onLine ? t('online') : t('offline');
    $('doh-state').textContent = t('checking');
    $('music-message').textContent = '';
    $('selected-file').textContent = chosenFile ? chosenFile.name : t('fileNone');
    $('music-upload').textContent = t('upload');
    renderTracks();
    testDoh();
  });

  async function checkCore() {
    try {
      const data = await api('/health', {headers:{Accept:'application/json'}});
      $('core-state').textContent = data.ok ? 'ONLINE' : 'ERROR';
      $('core-dot').style.background = data.ok ? 'var(--green)' : 'var(--red)';
    } catch (_) {
      $('core-state').textContent = 'OFFLINE';
      $('core-dot').style.background = 'var(--red)';
    }
  }

  async function testDoh() {
    try {
      const data = await api('/dns-query?name=example.com&type=A', {headers:{Accept:'application/dns-json'}});
      const ok = Array.isArray(data.Answer) && data.Answer.length > 0;
      $('doh-state').textContent = t(ok ? 'dohOn' : 'dohOff');
      $('doh-dot').style.background = ok ? 'var(--green)' : 'var(--red)';
    } catch (_) {
      $('doh-state').textContent = t('dohOff');
      $('doh-dot').style.background = 'var(--red)';
    }
  }

  $('search-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = $('search-input').value.trim();
    if (!query) return;
    $('search-status').textContent = t('searching');
    $('result-list').innerHTML = '';
    $('search-button').disabled = true;
    try {
      const data = await api('/api/search?q='+encodeURIComponent(query), {headers:{Accept:'application/json'}});
      if (!data.results || data.results.length === 0) {
        $('search-status').textContent = t('empty');
      } else {
        $('search-status').textContent = data.count+' RESULTS · '+data.provider;
        $('result-list').innerHTML = data.results.map(item => {
          let target = '#';
          try { const u = new URL(item.url); if (u.protocol === 'https:' || u.protocol === 'http:') target = u.href; } catch (_) {}
          return '<article class="result-card"><small>'+escapeHtml(item.domain)+'</small><h3><a href="'+escapeHtml(target)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(item.title)+'</a></h3><p>'+escapeHtml(item.snippet)+'</p></article>';
        }).join('');
      }
    } catch (error) {
      $('search-status').textContent = t('searchError')+' '+error.message;
    } finally {
      $('search-button').disabled = false;
    }
  });

  function loadMail() {
    if (!authUser) { pendingModule = 'mail'; openAuth('login'); return; }
    if (!mailLoaded) {
      mailLoaded = true;
      $('mail-frame').src = MAIL;
    } else sendMailBridgeToken();
  }
  async function sendMailBridgeToken() {
    if (!authUser || !mailLoaded || !$('mail-frame').contentWindow) return;
    try {
      const data = await api('/api/auth/bridge-token', {headers:{Accept:'application/json'}});
      $('mail-frame').contentWindow.postMessage({type:'LEDERG_NET_AUTH',token:data.token},new URL(MAIL).origin);
    } catch (_) {}
  }
  $('mail-frame').addEventListener('load', () => {
    $('mail-loading').classList.add('loaded');
    sendMailBridgeToken();
  });
  window.addEventListener('message', event => {
    if (event.origin !== new URL(MAIL).origin || event.source !== $('mail-frame').contentWindow) return;
    if (event.data?.type === 'LEDERG_MAIL_READY') sendMailBridgeToken();
  });
  setInterval(() => { if (authUser && mailLoaded) sendMailBridgeToken(); }, 240000);

  function showMusic(message, error=false) {
    $('music-message').textContent = message;
    $('music-message').style.color = error ? '#f08b9d' : '#87818e';
  }
  function renderTracks() {
    $('track-count').textContent = tracks.length+' '+(lang==='en'?'TRACKS':'ТРЕКОВ');
    const isAdmin = Boolean(authUser && ['owner','admin'].includes(String(authUser.role||'').toLowerCase()));
    $('music-admin').hidden = !isAdmin;
    if (!tracks.length) {
      $('track-list').innerHTML = '';
      if (!$('music-message').textContent) $('music-message').textContent = t('libraryEmpty');
      return;
    }
    $('track-list').innerHTML = tracks.map((track,i) => {
      const id = encodeURIComponent(String(track.id));
      const removeButton = isAdmin ? '<button type="button" data-delete="'+escapeHtml(id)+'">'+t('delete')+'</button>' : '';
      return '<article class="track-row"><span class="track-number">'+String(i+1).padStart(2,'0')+'</span><span class="track-info"><b>'+escapeHtml(track.name)+'</b><small>'+escapeHtml(sizeText(track.size||0))+' · '+escapeHtml(track.contentType||'audio')+'</small></span><span class="track-controls"><button type="button" data-play="'+escapeHtml(id)+'">'+t('play')+'</button>'+removeButton+'</span></article>';
    }).join('');
  }
  async function loadMusic() {
    showMusic(t('musicLoading'));
    try {
      const data = await api('/api/music/tracks', {headers:{Accept:'application/json'}});
      tracks = Array.isArray(data.tracks) ? data.tracks : [];
      showMusic('');
      renderTracks();
    } catch (error) {
      tracks = [];
      renderTracks();
      const detail = String(error.message||'');
      showMusic((detail.includes('GITHUB_TOKEN') || detail.includes('GITHUB_REPO')) ? t('musicNotReady') : t('musicError')+' '+detail, true);
    }
  }
  $('music-file').addEventListener('change', event => {
    chosenFile = event.target.files?.[0] || null;
    $('selected-file').textContent = chosenFile ? chosenFile.name+' · '+sizeText(chosenFile.size) : t('fileNone');
    $('music-upload').disabled = !chosenFile;
  });
  $('music-upload-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!chosenFile) { showMusic(t('chooseFile'),true); return; }
    const body = new FormData();
    body.append('file',chosenFile,chosenFile.name);
    showMusic(t('uploading'));
    try {
      await api('/api/music/upload',{method:'POST',body});
      chosenFile = null;
      $('music-file').value = '';
      $('selected-file').textContent = t('fileNone');
      $('music-upload').disabled = true;
      showMusic(t('uploaded'));
      await loadMusic();
    } catch (error) { showMusic(t('uploadError')+' '+error.message,true); }
  });
  $('track-list').addEventListener('click', async event => {
    const play = event.target.closest('[data-play]');
    if (play) {
      const playId = decodeURIComponent(play.dataset.play);
      const track = tracks.find(x => String(x.id) === playId);
      if (!track) return;
      const audio = $('audio-player');
      audio.dataset.trackId = String(track.id);
      audio.src = CORE+'/api/music/play/'+encodeURIComponent(track.id);
      $('now-playing-title').textContent = track.name;
      try { await audio.play(); } catch (_) { showMusic(t('noTrack'),true); }
      return;
    }
    const remove = event.target.closest('[data-delete]');
    if (remove) {
      if (!window.confirm(t('confirmDelete'))) return;
      showMusic(t('deleting'));
      try {
        const removeId = decodeURIComponent(remove.dataset.delete);
        await api('/api/music/tracks/'+encodeURIComponent(removeId),{method:'DELETE'});
        const audio = $('audio-player');
        if (audio.dataset.trackId === removeId) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio.dataset.trackId=''; $('now-playing-title').textContent=t('nothing'); }
        showMusic(t('deleted'));
        await loadMusic();
      } catch (error) { showMusic(t('deleteError')+' '+error.message,true); }
    }
  });
  $('music-refresh').addEventListener('click',loadMusic);
  $('audio-player').addEventListener('ended',() => {
    const current = tracks.findIndex(x => String(x.id) === $('audio-player').dataset.trackId);
    if (current >= 0 && tracks[current+1]) {
      const next=tracks[current+1], audio=$('audio-player');
      audio.dataset.trackId=String(next.id); audio.src=CORE+'/api/music/play/'+encodeURIComponent(next.id);
      $('now-playing-title').textContent=next.name; audio.play().catch(()=>{});
    }
  });

  function updateOnline() {
    $('online-state').textContent = navigator.onLine ? t('online') : t('offline');
    $('online-dot').style.background = navigator.onLine ? 'var(--green)' : 'var(--red)';
  }
  window.addEventListener('online',() => {updateOnline();checkCore();testDoh();});
  window.addEventListener('offline',updateOnline);
  function clock() {
    $('moscow-time').textContent = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date())+' MSK';
  }
  clock(); setInterval(clock,1000);
  $('year').textContent = new Date().getFullYear();
  updateOnline(); checkCore(); testDoh();
  checkAuth().finally(() => {
    const initial = new URLSearchParams(location.search).get('module');
    if (['search','mail','music'].includes(initial)) selectView(initial);
  });
})();