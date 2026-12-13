(() => {
  'use strict';
  const CORE = 'https://lederg-core.lederg.workers.dev';
  const $ = id => document.getElementById(id);
  const CHUNK_FALLBACK = 8 * 1024 * 1024;
  let currentUser = null;
  let selectedVideo = null;
  let isAdmin = false;
  const formatBytes = value => {
    const n = Math.max(0,Number(value)||0);
    if (n < 1024) return n+' B';
    if (n < 1024*1024) return (n/1024).toFixed(1)+' KB';
    if (n < 1024*1024*1024) return (n/(1024*1024)).toFixed(1)+' MB';
    return (n/(1024*1024*1024)).toFixed(2)+' GB';
  };
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function api(path, options) {
    const opts = Object.assign({method:'GET'},options||{});
    const timeoutMs = Number(opts.timeoutMs)>0 ? Math.min(Number(opts.timeoutMs),180000) : 30000;
    delete opts.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),timeoutMs);
    let response;
    try {
      response = await fetch(CORE+path,Object.assign({cache:'no-store',credentials:'include'},opts,{signal:controller.signal}));
    } catch (error) {
      if (error && error.name==='AbortError') throw new Error('Время ожидания LEDERG CORE истекло.');
      throw new Error('Не удалось подключиться к LEDERG CORE: '+(error.message||'сетевая ошибка'));
    } finally { clearTimeout(timer); }
    const type = response.headers.get('content-type')||'';
    const data = type.includes('json') ? await response.json() : null;
    if (!response.ok || (data && data.ok===false)) {
      throw new Error(data?.error?.message || ('HTTP '+response.status));
    }
    return data || response;
  }
  function status(message,error) {
    const el=$('tube-upload-status');
    el.textContent=message||'';
    el.className='form-status'+(error?' error':'');
  }
  function nodeStatus(node) {
    if (!node.enabled) return 'ПАУЗА';
    if (node.status==='active') return 'АКТИВЕН';
    if (node.status==='rate_limited') return 'ЛИМИТ API';
    if (node.status==='revoked') return 'ТОКЕН ОТКЛОНЁН';
    if (node.status==='permission_error') return 'НЕТ ПРАВ';
    return 'ПРОВЕРИТЬ';
  }
  async function loadIdentity() {
    try {
      const data=await api('/api/auth/me',{headers:{Accept:'application/json'}});
      currentUser=data.user||null;
      if (!currentUser) throw new Error('Войди в LEDERG NET.');
      isAdmin=['owner','admin'].includes(String(currentUser.role||'').toLowerCase());
      $('tube-user').textContent='@'+(currentUser.login||'USER');
      $('tube-auth-state').textContent='ПОДКЛЮЧЕНО: @'+(currentUser.login||'USER')+' · '+String(currentUser.role||'user').toUpperCase();
      $('tube-auth-state').className='notice success';
      $('tube-nodes-panel').hidden=!isAdmin;
      $('tube-state').textContent='CORE ONLINE';
      if (isAdmin) await loadNodes();
    } catch(error) {
      currentUser=null;
      $('tube-auth-state').textContent=error.message||'Войди в LEDERG NET.';
      $('tube-auth-state').className='notice error';
      $('tube-state').textContent='AUTH REQUIRED';
      $('tube-upload-panel').hidden=true;
      $('tube-library-state').textContent='Для просмотра медиатеки войди в LEDERG NET и открой вкладку повторно.';
    }
  }
  async function loadLibrary() {
    try {
      const data=await api('/api/media/files?category=video&limit=100');
      const files=Array.isArray(data.files)?data.files:[];
      $('tube-video-count').textContent=files.length+' ВИДЕО';
      $('tube-library-state').textContent=files.length?'':'Библиотека пока пуста. Загрузи первое видео.';
      $('tube-library').innerHTML=files.map(file=>{
        const canDelete=isAdmin || (currentUser && file.uploadedBy===currentUser.login);
        const state=Number(file.replicaCount)>=2?'2 КОПИИ':'1 КОПИЯ';
        return '<article class="video-card" data-open="'+escapeHtml(file.id)+'">'+
          '<div class="video-thumb"><span class="thumb-play">▶</span><span class="thumb-type">VIDEO</span></div>'+
          '<div class="video-card-body"><div class="video-title">'+escapeHtml(file.title||file.fileName)+'</div>'+
          '<div class="video-meta">'+escapeHtml(file.uploadedBy||'LEDERG USER')+' · '+formatBytes(file.sizeBytes)+'</div>'+
          '<div class="video-foot"><span class="replica-tag '+(Number(file.replicaCount)>=2?'good':'warn')+'">'+state+'</span>'+
          (canDelete?'<button type="button" class="delete-file" data-delete="'+escapeHtml(file.id)+'" aria-label="Удалить видео">×</button>':'')+
          '</div></div></article>';
      }).join('');
    } catch(error) {
      $('tube-library-state').textContent='Не удалось загрузить медиатеку: '+error.message;
      $('tube-library-state').className='library-state error';
    }
  }
  async function loadNodes() {
    try {
      const data=await api('/api/media/nodes');
      const stats=data.stats||{};
      $('tube-node-total').textContent=String(stats.nodes||0);
      $('tube-node-active').textContent=String(stats.active||0);
      $('tube-node-files').textContent=String(stats.files||0);
      $('tube-node-bytes').textContent=formatBytes(stats.bytes||0);
      const nodes=Array.isArray(data.nodes)?data.nodes:[];
      $('tube-nodes-list').innerHTML=nodes.length?nodes.map(node=>{
        const caps=Object.entries(node.permissions||{}).filter(x=>x[1]===true).map(x=>x[0]).join(' · ');
        return '<article class="node-card"><div class="node-main"><div class="node-heading"><b>'+escapeHtml(node.label)+'</b><span class="node-state '+(node.status==='active'&&node.enabled?'good':'warn')+'">'+nodeStatus(node)+'</span></div>'+
          '<p>@'+escapeHtml(node.login)+' · '+escapeHtml(node.repository)+'</p><small>'+escapeHtml(caps||'Права не подтверждены')+'</small>'+
          '<small>Release assets: '+Number(node.assetCount||0)+' · API quota: '+(node.rateRemaining===null?'—':Number(node.rateRemaining))+'</small>'+
          (node.lastError?'<small class="node-error">'+escapeHtml(node.lastError)+'</small>':'')+
          '</div><div class="node-actions"><button type="button" data-check-node="'+escapeHtml(node.id)+'">ПРОВЕРИТЬ</button>'+
          '<button type="button" data-toggle-node="'+escapeHtml(node.id)+'" data-enabled="'+(!node.enabled)+'">'+(node.enabled?'ПАУЗА':'ВКЛЮЧИТЬ')+'</button>'+
          '<button type="button" class="danger" data-delete-node="'+escapeHtml(node.id)+'">УДАЛИТЬ</button></div></article>';
      }).join(''):'<div class="library-state">Пока нет узлов. Добавь первый GitHub token.</div>';
    } catch(error) {
      $('tube-nodes-list').textContent='Ошибка загрузки узлов: '+error.message;
    }
  }
  async function uploadFile() {
    if (!selectedVideo || !currentUser) return;
    if (selectedVideo.size<1 || selectedVideo.size>2*1024*1024*1024-1) {
      status('Размер видео должен быть меньше 2 GiB.',true);
      return;
    }
    const button=$('tube-upload');
    button.disabled=true;
    $('tube-progress-wrap').hidden=false;
    $('tube-progress').style.width='0%';
    $('tube-progress-percent').textContent='0%';
    status('Создаём сессию загрузки…');
    try {
      const started=await api('/api/media/uploads',{
        method:'POST',
        headers:{'Content-Type':'application/json','Accept':'application/json'},
        body:JSON.stringify({
          fileName:selectedVideo.name,title:selectedVideo.name.replace(/\.[^.]+$/,''),
          mimeType:selectedVideo.type||'application/octet-stream',
          sizeBytes:selectedVideo.size,category:'video'
        })
      });
      const chunkSize=Number(started.chunkSize)||CHUNK_FALLBACK;
      const count=Number(started.chunkCount);
      for(let index=0;index<count;index+=1) {
        const start=index*chunkSize;
        const chunk=selectedVideo.slice(start,Math.min(selectedVideo.size,start+chunkSize));
        await api('/api/media/uploads/'+encodeURIComponent(started.uploadId)+'/chunks/'+index,{
          method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:chunk,timeoutMs:120000
        });
        const sent=Math.min(selectedVideo.size,start+chunk.size);
        const percent=Math.round(sent/selectedVideo.size*100);
        $('tube-progress').style.width=percent+'%';
        $('tube-progress-percent').textContent=percent+'%';
        $('tube-progress-label').textContent='Часть '+(index+1)+' из '+count+' · '+formatBytes(sent)+' / '+formatBytes(selectedVideo.size);
      }
      const result=await api('/api/media/uploads/'+encodeURIComponent(started.uploadId)+'/complete',{
        method:'POST',headers:{'Accept':'application/json'},body:'{}'
      });
      status(result.warning||'Видео сохранено в GitHub-пуле.');
      $('tube-selected').hidden=true;
      $('tube-file').value='';
      selectedVideo=null;
      await loadLibrary();
      if(isAdmin) await loadNodes();
    } catch(error) {
      status('Ошибка загрузки: '+error.message,true);
    } finally {
      button.disabled=false;
    }
  }
  function chooseFile(file) {
    if(!file)return;
    selectedVideo=file;
    $('tube-file-name').textContent=file.name;
    $('tube-file-size').textContent=formatBytes(file.size)+' · '+(file.type||'video');
    $('tube-selected').hidden=false;
    status('');
  }
  $('tube-choose').addEventListener('click',()=>$('tube-file').click());
  $('tube-pick').addEventListener('click',()=>$('tube-file').click());
  $('tube-file').addEventListener('change',event=>chooseFile(event.target.files?.[0]));
  const drop=$('tube-drop');
  drop.addEventListener('dragover',event=>{event.preventDefault();drop.classList.add('dragover');});
  drop.addEventListener('dragleave',()=>drop.classList.remove('dragover'));
  drop.addEventListener('drop',event=>{event.preventDefault();drop.classList.remove('dragover');chooseFile(event.dataTransfer?.files?.[0]);});
  $('tube-upload').addEventListener('click',uploadFile);
  $('tube-library').addEventListener('click',async event=>{
    const del=event.target.closest('[data-delete]');
    if(del) {
      event.stopPropagation();
      if(!window.confirm('Удалить видео из всех копий GitHub-хранилища?'))return;
      del.disabled=true;
      try { await api('/api/media/files/'+encodeURIComponent(del.dataset.delete),{method:'DELETE'}); await loadLibrary(); if(isAdmin)await loadNodes(); }
      catch(error){window.alert(error.message||'Не удалось удалить файл.');del.disabled=false;}
      return;
    }
    const card=event.target.closest('[data-open]');
    if(!card)return;
    const fileId=card.dataset.open;
    const data=await api('/api/media/files?category=video&limit=100');
    const file=(data.files||[]).find(x=>String(x.id)===fileId);
    if(!file)return;
    $('tube-player-title').textContent=file.title||file.fileName;
    $('tube-player-meta').textContent=(file.uploadedBy||'LEDERG')+' · '+formatBytes(file.sizeBytes)+' · '+Number(file.replicaCount||1)+' коп.';
    $('tube-player').src=CORE+'/api/media/files/'+encodeURIComponent(fileId)+'/stream';
    $('tube-player-panel').hidden=false;
    $('tube-player-panel').scrollIntoView({behavior:'smooth',block:'start'});
  });
  $('tube-player-close').addEventListener('click',()=>{
    $('tube-player').pause();
    $('tube-player').removeAttribute('src');
    $('tube-player').load();
    $('tube-player-panel').hidden=true;
  });
  $('tube-refresh').addEventListener('click',async()=>{await loadLibrary();if(isAdmin)await loadNodes();});
  $('tube-add-node-open').addEventListener('click',()=>{$('tube-node-status').textContent='';$('tube-node-modal').hidden=false;});
  $('tube-node-close').addEventListener('click',()=>{$('tube-node-modal').hidden=true;});
  $('tube-node-modal').addEventListener('click',event=>{if(event.target===$('tube-node-modal'))$('tube-node-modal').hidden=true;});
  $('tube-node-form').addEventListener('submit',async event=>{
    event.preventDefault();
    const button=$('tube-node-submit');
    const token=$('tube-node-token').value;
    button.disabled=true;
    $('tube-node-status').textContent='Проверяем токен, приватный репозиторий и право записи…';
    $('tube-node-status').className='form-status';
    try {
      const result=await api('/api/media/nodes',{
        method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
        body:JSON.stringify({label:$('tube-node-label').value.trim(),token:token,repository:$('tube-node-repo').value.trim()})
      });
      $('tube-node-token').value='';
      $('tube-node-label').value='';
      $('tube-node-repo').value='';
      $('tube-node-modal').hidden=true;
      status(result.message||'GitHub-узел подключён.');
      await loadNodes();
    } catch(error) {
      $('tube-node-status').textContent=error.message||'Не удалось подключить токен.';
      $('tube-node-status').className='form-status error';
    } finally { button.disabled=false; }
  });
  $('tube-nodes-list').addEventListener('click',async event=>{
    const check=event.target.closest('[data-check-node]');
    const toggle=event.target.closest('[data-toggle-node]');
    const remove=event.target.closest('[data-delete-node]');
    const target=check||toggle||remove;
    if(!target)return;
    const id=target.dataset.checkNode||target.dataset.toggleNode||target.dataset.deleteNode;
    target.disabled=true;
    try {
      if(check) await api('/api/media/nodes/'+encodeURIComponent(id)+'/check',{method:'POST',headers:{'Accept':'application/json'},body:'{}'});
      else if(toggle) await api('/api/media/nodes/'+encodeURIComponent(id)+'/toggle',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:toggle.dataset.enabled==='true'})});
      else {
        if(!window.confirm('Удалить узел? Удаление блокируется, если на нём остались единственные копии файлов.')){target.disabled=false;return;}
        await api('/api/media/nodes/'+encodeURIComponent(id),{method:'DELETE'});
      }
      await loadNodes();
    } catch(error) { window.alert(error.message||'Операция не выполнена.'); target.disabled=false; }
  });
  (async()=>{await loadIdentity();if(currentUser)await loadLibrary();})();
})();