(() => {
  const CORE = "https://lederg-core.lederg.workers.dev";
  const $ = id => document.getElementById(id);
  const state = { kind: "video", items: [], user: null, busy: false };
  const maxBytes = 90 * 1024 * 1024;
  const mimeByExtension = { mp4:"video/mp4",webm:"video/webm",mp3:"audio/mpeg",m4a:"audio/mp4",aac:"audio/aac",ogg:"audio/ogg",opus:"audio/ogg",wav:"audio/wav",flac:"audio/flac" };
  function escapeHtml(value) { return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[ch])); }
  function sizeText(bytes) { const n=Math.max(0,Number(bytes||0));return n>=1048576?(n/1048576).toFixed(1)+" MiB":n>=1024?(n/1024).toFixed(0)+" KiB":n+" B"; }
  function dateText(value) { const date=new Date(value);return Number.isNaN(date.getTime())?"":date.toLocaleDateString("ru-RU",{day:"2-digit",month:"short",year:"numeric"}); }
  function mimeFor(file) { const ext=String(file.name||"").split(".").pop().toLowerCase();return mimeByExtension[ext]||file.type||""; }
  async function api(path,options={}) {
    const response=await fetch(CORE+path,{method:options.method||"GET",credentials:"include",cache:"no-store",headers:{Accept:"application/json",...(options.headers||{})},body:options.body});
    let data={};try{data=await response.json();}catch{}
    if(!response.ok||data.ok===false)throw new Error(data.error?.message||"HTTP "+response.status);
    return data;
  }
  async function checkSession() {
    try{const data=await api("/api/auth/me");state.user=data.user||null;}catch{state.user=null;}
    $("session-label").textContent=state.user?"@"+(state.user.login||state.user.first_name||"LEDERG USER"):"ГОСТЬ";
    $("upload-panel").hidden=!state.user;$("login-prompt").hidden=Boolean(state.user);
  }
  function filteredItems() {
    const query=String($("media-search").value||"").trim().toLowerCase();
    return state.items.filter(item=>(state.kind==="all"||item.kind===state.kind)&&[item.title,item.description,item.uploadedBy,item.artist,item.album].join(" ").toLowerCase().includes(query));
  }
  function render() {
    const items=filteredItems();$("media-count").textContent=items.length+" МАТЕРИАЛОВ";
    $("media-grid").innerHTML=items.map(item=>{
      const isAdmin=state.user&&["owner","admin"].includes(String(state.user.role||"").toLowerCase());
      const kind=item.kind==="audio"?"AUDIO":"VIDEO",symbol=item.kind==="audio"?"♫":"▶";
      return '<article class="media-card"><button class="media-open" type="button" data-open="'+escapeHtml(item.id)+'" aria-label="Открыть '+escapeHtml(item.title)+'"><div class="poster"><span class="poster-kind">'+kind+'</span><span class="poster-icon">'+symbol+'</span><span class="poster-size">'+sizeText(item.size)+'</span></div><div class="card-copy"><h3>'+escapeHtml(item.title||item.filename||"Без названия")+'</h3><p>'+escapeHtml(item.description||item.artist||item.uploadedBy||"LEDERG community")+'</p><div class="card-meta"><span>'+escapeHtml(item.uploadedBy||"LEDERG USER")+'</span><span>'+dateText(item.createdAt)+'</span></div></div></button>'+(isAdmin?'<div class="card-actions"><button class="delete-media" type="button" data-delete="'+escapeHtml(item.id)+'">УДАЛИТЬ</button></div>':'')+'</article>';
    }).join("");
    if(!items.length)$("media-grid").innerHTML='<div class="empty-state">'+(state.items.length?"По этому запросу ничего не найдено.":(state.kind==="audio"?"Музыки пока нет. Добавь первый трек.":"Видео пока нет. Стань первым автором LEDERGTUBE."))+'</div>';
  }
  async function loadMedia() {
    $("media-notice").textContent="СИНХРОНИЗАЦИЯ С LEDERG MEDIA STORAGE…";$("media-notice").classList.remove("error");
    try {
      const query=state.kind==="all"?"":"?kind="+encodeURIComponent(state.kind);
      const data=await api("/api/ledergtube/list"+query);state.items=Array.isArray(data.items)?data.items:[];
      $("media-notice").textContent=data.configured?"PUBLIC MEDIA · GITHUB RELEASES · "+state.items.length+" ЗАПИСЕЙ":"ХРАНИЛИЩЕ ЕЩЁ НЕ ПОДКЛЮЧЕНО В АДМИН-ПАНЕЛИ";
      render();
    } catch(error) { state.items=[];render();$("media-notice").textContent="Не удалось загрузить библиотеку: "+error.message;$("media-notice").classList.add("error"); }
  }
  function setKind(kind) {
    state.kind=kind;document.querySelectorAll("[data-kind]").forEach(button=>button.classList.toggle("active",button.dataset.kind===kind));
    $("section-kicker").textContent=kind==="audio"?"PUBLIC AUDIO LIBRARY":kind==="all"?"PUBLIC MEDIA LIBRARY":"PUBLIC VIDEO LIBRARY";
    $("section-title").textContent=kind==="audio"?"МУЗЫКАЛЬНАЯ БИБЛИОТЕКА":kind==="all"?"ВСЕ МАТЕРИАЛЫ":"ПОСЛЕДНИЕ ВИДЕО";
    loadMedia();
  }
  function openPlayer(item) {
    $("player-kind").textContent=item.kind==="audio"?"LEDERGTUBE AUDIO PLAYER":"LEDERGTUBE VIDEO PLAYER";
    $("player-title").textContent=item.title||item.filename||"LEDERG MEDIA";$("player-description").textContent=item.description||"";
    $("player-meta").textContent=sizeText(item.size)+" · "+(item.uploadedBy||"LEDERG USER")+" · "+dateText(item.createdAt);
    const video=$("media-video"),audio=$("media-audio");video.pause();audio.pause();video.removeAttribute("src");audio.removeAttribute("src");
    if(item.kind==="audio"){video.hidden=true;audio.hidden=false;audio.src=item.downloadUrl;audio.load();}
    else{audio.hidden=true;video.hidden=false;video.src=item.downloadUrl;video.load();}
    $("player-dialog").showModal();
  }
  function closePlayer() { const video=$("media-video"),audio=$("media-audio");video.pause();audio.pause();video.removeAttribute("src");audio.removeAttribute("src");video.load();audio.load(); }
  function setUploadKind() {
    const kind=$("media-kind").value,input=$("media-file");input.value="";$("selected-file").textContent="Файл не выбран";$("upload-submit").disabled=true;
    if(kind==="video"){input.accept=".mp4,.webm,video/mp4,video/webm";$("file-rules").textContent="MP4 или WEBM · до 90 MiB";}
    else{input.accept=".mp3,.m4a,.aac,.ogg,.opus,.wav,.flac,audio/*";$("file-rules").textContent="MP3, M4A, AAC, OGG, OPUS, WAV, FLAC · до 90 MiB";}
  }
  $("media-kind").addEventListener("change",setUploadKind);
  $("media-file").addEventListener("change",()=>{const file=$("media-file").files[0];$("selected-file").textContent=file?file.name+" · "+sizeText(file.size):"Файл не выбран";if(file&&!$("media-title").value.trim())$("media-title").value=file.name.replace(/\\.[^.]+$/,"");$("upload-submit").disabled=!file||state.busy;});
  $("media-upload-form").addEventListener("submit",event=>{
    event.preventDefault();const file=$("media-file").files[0];if(!file||state.busy)return;
    if(file.size<1||file.size>maxBytes){$("upload-status").textContent="Размер файла должен быть от 1 байта до 90 MiB.";return;}
    const contentType=mimeFor(file),ext=file.name.split(".").pop().toLowerCase(),kind=$("media-kind").value;
    const allowed=kind==="video"?["mp4","webm"]:["mp3","m4a","aac","ogg","opus","wav","flac"];
    if(!allowed.includes(ext)||!contentType){$("upload-status").textContent="Этот формат не поддерживается для выбранного типа медиа.";return;}
    const params=new URLSearchParams({filename:file.name,title:$("media-title").value.trim()||file.name.replace(/\.[^.]+$/,""),description:$("media-description").value.trim(),kind});
    const xhr=new XMLHttpRequest();state.busy=true;$("upload-submit").disabled=true;$("upload-progress").hidden=false;$("upload-status").textContent="Отправляем файл в LEDERG CORE…";$("upload-state").textContent="ЗАГРУЗКА";$("upload-percent").textContent="0%";$("upload-bar").value=0;
    xhr.open("POST",CORE+"/api/ledergtube/upload?"+params.toString(),true);xhr.withCredentials=true;xhr.setRequestHeader("Content-Type",contentType);xhr.setRequestHeader("X-Media-Size",String(file.size));
    xhr.upload.onprogress=event=>{if(!event.lengthComputable)return;const percent=Math.min(100,Math.round(event.loaded/event.total*100));$("upload-percent").textContent=percent+"%";$("upload-bar").value=percent;$("upload-state").textContent=percent>=100?"ОБРАБОТКА GITHUB RELEASE":"ЗАГРУЗКА";};
    xhr.onload=async()=>{let data={};try{data=JSON.parse(xhr.responseText||"{}");}catch{}state.busy=false;if(xhr.status<200||xhr.status>=300||data.ok===false){$("upload-status").textContent=data.error?.message||"Ошибка загрузки (HTTP "+xhr.status+").";$("upload-submit").disabled=false;$("upload-state").textContent="ОШИБКА";return;}$("upload-percent").textContent="100%";$("upload-state").textContent="ОПУБЛИКОВАНО";$("upload-status").textContent="Медиа опубликовано. Ссылка уже доступна публично.";$("media-upload-form").reset();setUploadKind();await loadMedia();$("upload-submit").disabled=true;};
    xhr.onerror=()=>{state.busy=false;$("upload-submit").disabled=false;$("upload-status").textContent="Сетевая ошибка при загрузке.";$("upload-state").textContent="ОШИБКА";};
    xhr.onabort=()=>{state.busy=false;$("upload-submit").disabled=false;$("upload-status").textContent="Загрузка отменена.";};xhr.send(file);
  });
  $("media-grid").addEventListener("click",async event=>{
    const open=event.target.closest("[data-open]");if(open){const item=state.items.find(entry=>String(entry.id)===String(open.dataset.open));if(item)openPlayer(item);return;}
    const remove=event.target.closest("[data-delete]");if(remove){if(!window.confirm("Удалить публикацию? Файл и связанный GitHub Release будут удалены."))return;remove.disabled=true;try{await api("/api/ledergtube/media/"+encodeURIComponent(remove.dataset.delete),{method:"DELETE"});await loadMedia();}catch(error){window.alert(error.message||"Не удалось удалить публикацию.");remove.disabled=false;}}
  });
  document.querySelectorAll("[data-kind]").forEach(button=>button.addEventListener("click",()=>setKind(button.dataset.kind)));
  $("media-search").addEventListener("input",render);$("refresh-media").addEventListener("click",loadMedia);$("player-close").addEventListener("click",()=>$("player-dialog").close());$("player-dialog").addEventListener("close",closePlayer);
  checkSession().then(loadMedia);
})();
