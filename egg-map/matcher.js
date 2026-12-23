(() => {
  const upload = document.getElementById('mapUpload');
  const name = document.getElementById('fileName');
  const area = document.getElementById('cropArea');
  const canvas = document.getElementById('mapPreview');
  const ctx = canvas.getContext('2d');
  const status = document.getElementById('matchStatus');
  const results = document.getElementById('matchResults');
  const outcome = document.getElementById('matchOutcome');
  const candidateDialog = document.getElementById('candidateDialog');
  const candidateChoices = document.getElementById('candidateChoices');
  let candidateOverflow = null;
  function closeCandidates() { if (candidateDialog.open) candidateDialog.close(); }
  candidateDialog.addEventListener('close', () => {
    if (candidateOverflow !== null) document.body.style.overflow = candidateOverflow;
    candidateOverflow = null;
  });
  document.getElementById('closeCandidates').addEventListener('click', closeCandidates);
  const resultsHeading = document.getElementById('resultsHeading');
  const viewer = document.getElementById('mapViewer');
  const viewerTitle = document.getElementById('viewerTitle');
  const viewerImage = document.getElementById('viewerImage');
  const hudLink = document.getElementById('openMapHud');
  const mapCanvas = document.getElementById('mapCanvas');
  const zoomLevel = document.getElementById('zoomLevel');
  const analyze = document.getElementById('analyzeMap');
  const reset = document.getElementById('resetCrop');
  const captureButton = document.getElementById('captureWindow');
  const captureSelection = document.getElementById('captureSelection');
  const captureSelectCanvas = document.getElementById('captureSelectCanvas');
  const captureContext = captureSelectCanvas.getContext('2d');
  const worker = new Worker('matcher-worker.js?v=24');
  const mapViewport = document.querySelector('.egg-full-map');
  let zoom = 100;
  function setZoom(next, anchor = null) {
    const before = anchor ? mapCanvas.getBoundingClientRect() : null;
    const point = before && before.width && before.height ? {
      x: (anchor.x - before.left) / before.width,
      y: (anchor.y - before.top) / before.height
    } : null;
    zoom = Math.max(25, Math.min(300, next));
    const width=mapViewport.clientWidth,height=mapViewport.clientHeight;
    const base=viewerImage.naturalWidth && width && height ? Math.min(width/viewerImage.naturalWidth,height/viewerImage.naturalHeight)*viewerImage.naturalWidth : width;
    mapCanvas.style.width=`${Math.max(1,base)*zoom/100}px`;
    zoomLevel.value = `${Math.round(zoom)}%`;
    document.getElementById('zoomOut').disabled = zoom === 25;
    document.getElementById('zoomIn').disabled = zoom === 300;
    if (point) {
      const after = mapCanvas.getBoundingClientRect();
      // Keep the map location beneath the cursor still as its size changes.
      mapViewport.scrollLeft += after.left + point.x * after.width - anchor.x;
      mapViewport.scrollTop += after.top + point.y * after.height - anchor.y;
    }
  }
  document.getElementById('zoomOut').addEventListener('click', () => setZoom(zoom - 25));
  document.getElementById('zoomIn').addEventListener('click', () => setZoom(zoom + 25));
  setZoom(100);
  let maps = [], difficulty = '', requestId = 0, matching = false, capturing = false;
  let tideType='all';
  let selectedMap = null, markerLayers = new Map(),doorDirection='all',doorLayersReady=false,doorRequestIds=null;
  const markerOverlay = document.getElementById('markerOverlay');
  const markerStatus = document.getElementById('markerStatus');
  const markerControls = [...document.querySelectorAll('[data-marker-toggle]')];
  const markerVisibility = {main:true, side:true, challenge:true, chest:true, key:true};
  const sizeControls = [...document.querySelectorAll('[data-marker-size]')];
  const sizeKey = 'aniimo.web.markerSizes.v1';
  const markerSizes = Object.fromEntries(sizeControls.map(c=>[c.dataset.markerSize,100]));
  try { const saved=JSON.parse(localStorage.getItem(sizeKey)||'{}'); for(const k of Object.keys(markerSizes)){const n=Number(saved[k]);if(Number.isFinite(n))markerSizes[k]=Math.max(50,Math.min(200,Math.round(n/10)*10));} } catch (_) {}
  function syncSizes(layers) {
    const types=new Set(layers?.groups.map(g=>g.type)||[]);
    for(const c of sizeControls){const k=c.dataset.markerSize;c.value=markerSizes[k];c.disabled=!types.has(k);document.querySelector(`[data-size-output="${k}"]`).textContent=markerSizes[k]+'%';}
    document.getElementById('markerSizeHint').textContent=layers&&!types.has('egg')?'此地圖沒有獨立蛋標記。':'大小設定會自動儲存。';
  }
  function applySizes(){
    for(const group of markerOverlay.querySelectorAll('[data-marker-type]')){
      const scale=markerSizes[group.dataset.markerType]/100||1;
      for(const el of group.querySelectorAll('image, .egg-portal-frame')){
        if(!el.dataset.sizeBase)continue;
        const [x,y,w,h]=JSON.parse(el.dataset.sizeBase),cx=x+w/2,cy=y+h/2;
        el.setAttribute('transform',`translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})${el.dataset.originalTransform?' '+el.dataset.originalTransform:''}`);
      }
    }
  }
  function saveSizes(){try{localStorage.setItem(sizeKey,JSON.stringify(markerSizes));}catch(_){}syncSizes(selectedMap&&markerLayers.get(selectedMap.id));applySizes();}
  for(const c of sizeControls)c.addEventListener('input',()=>{markerSizes[c.dataset.markerSize]=Number(c.value);saveSizes();});
  document.getElementById('resetMarkerSizes').addEventListener('click',()=>{for(const k of Object.keys(markerSizes))markerSizes[k]=100;saveSizes();});
  function updateMarkerVisibility() {
    for (const group of markerOverlay.querySelectorAll('[data-marker-type]')) {
      group.style.display = group.dataset.markerType === 'egg' || markerVisibility[group.dataset.markerType] ? '' : 'none';
    }
  }
  for (const control of markerControls) control.addEventListener('change', () => {
    markerVisibility[control.dataset.markerToggle] = control.checked;
    updateMarkerVisibility();
  });
  let doorAttentionTimer;
  function highlightDoors() {
    clearTimeout(doorAttentionTimer);
    doorAttentionTimer=setTimeout(()=>{
      for(const group of markerOverlay.querySelectorAll(".egg-portal-marker")){
        group.classList.remove("is-revealing");
        void group.getBoundingClientRect();
        group.classList.add("is-revealing");
      }
    },400);
  }
  function portalDisplayAttrs(attrs) {
    const width=Number(attrs.width),height=Number(attrs.height),scale=1.43;
    return {...attrs,x:Number(attrs.x)-width*(scale-1)/2,y:Number(attrs.y)-height*(scale-1)/2,width:width*scale,height:height*scale};
  }
  function renderMapLayers(map) {
    clearTimeout(doorAttentionTimer);
    const layers = markerLayers.get(map.id);
    markerOverlay.replaceChildren();
    syncSizes(layers);
    for (const control of markerControls) control.disabled = !layers;
    viewerImage.src = layers ? map.cleanImage+'?v=tidal22-key-possible-v1' : map.image;
    if (!layers) {
      markerStatus.textContent = '標記圖層尚未載入，目前顯示完整地圖。';
      return;
    }
    const hasPossibleKeys = layers.groups.some(g => g.type === 'key' && g.spawn === 'possible');
    markerStatus.textContent = hasPossibleKeys
      ? '實線鑰匙＝固定出現；虛線問號鑰匙＝可能出現的已知位置，並非每場都會出現。蛋固定顯示；其他標記可勾選開關。'
      : '蛋固定顯示；勾選其他標記即可開啟或關閉。';
    markerOverlay.setAttribute('viewBox', `0 0 ${layers.width} ${layers.height}`);
    const svgNS = 'http://www.w3.org/2000/svg';
    for (const layer of layers.groups) {
      const group = document.createElementNS(svgNS, 'g');
      group.dataset.markerType = layer.type;
      for (const item of layer.elements) {
        if (!['image','title','path','rect','text'].includes(item.tag)) continue;
        const element = document.createElementNS(svgNS, item.tag);
        const displayAttrs=item.tag==='image'&&['main','side'].includes(layer.type)?portalDisplayAttrs(item.attrs):item.attrs;
        for (const [key,value] of Object.entries(displayAttrs)) {
          if (key.startsWith('on') || key === 'style') continue;
          if (key === 'href' && !/^marker-icons\/[a-z]+-[a-f0-9]+\.webp$/.test(value)) continue;
          element.setAttribute(key,value);
        }
        if(item.tag==='image'){element.dataset.sizeBase=JSON.stringify(['x','y','width','height'].map(k=>Number(displayAttrs[k])));element.dataset.originalTransform=displayAttrs.transform||'';}
        if (item.text) element.textContent = item.text;
        group.append(element);
      }
      if (['main','side'].includes(layer.type)) {
        const icon=layer.elements.find(item=>item.tag==='image');
        if(icon){
          group.classList.add('egg-portal-marker',`egg-portal-${layer.type}`);
          const {x,y,width,height}=portalDisplayAttrs(icon.attrs);
          const left=Number(x)-5,top=Number(y)-5,right=Number(x)+Number(width)+5,bottom=Number(y)+Number(height)+5;
          const length=8;
          const frame=document.createElementNS(svgNS,'path');
          frame.classList.add('egg-portal-frame');
          frame.setAttribute('d',`M ${left} ${top+length} V ${top} H ${left+length} M ${right-length} ${top} H ${right} V ${top+length} M ${right} ${bottom-length} V ${bottom} H ${right-length} M ${left+length} ${bottom} H ${left} V ${bottom-length}`);
          frame.setAttribute('fill','none');frame.setAttribute('stroke-width','2');frame.setAttribute('stroke-linecap','round');
          frame.dataset.sizeBase=JSON.stringify([Number(x),Number(y),Number(width),Number(height)]);
          group.append(frame);
        }
      }
      markerOverlay.append(group);
    }
    // Keep portal highlights above the other markers without moving their positions.
    for(const group of markerOverlay.querySelectorAll('.egg-portal-marker'))markerOverlay.append(group);
    updateMarkerVisibility();
    applySizes();
    highlightDoors();
  }
  async function loadMarkerLayers() {
    try {
      const response = await fetch('web-marker-layers.json?v=tidal22-key-possible-v1');
      if (!response.ok) throw new Error('標記資料載入失敗');
      const data = await response.json();
      if (!Array.isArray(data.maps) || !data.maps.length) throw new Error('標記資料不完整');
      markerLayers = new Map(data.maps.map(map => [map.id,map]));doorLayersReady=true;renderDoorChoices();
      if (selectedMap && !viewer.hidden) renderMapLayers(selectedMap);
    } catch (_) {
      markerStatus.textContent = '標記圖層載入失敗，完整地圖仍可查看。';doorLayersReady=false;renderDoorChoices();
    }
  }

  const radios = [...document.querySelectorAll('input[name="difficulty"]')];
  const gallery = document.getElementById('mapGallery');
  const galleryStatus = document.getElementById('galleryStatus');
  const galleryCount = document.getElementById('galleryCount');
  const supportsCapture = Boolean(navigator.mediaDevices?.getDisplayMedia);
  function syncControls() {
    const ready = Boolean(difficulty && maps.length);
    upload.disabled = !ready || capturing;
    captureButton.disabled = !ready || capturing || !supportsCapture;
    analyze.disabled = !ready || !image || matching || capturing;
    document.querySelector('.egg-pick').classList.toggle('is-disabled', upload.disabled);
    for (const radio of [...radios,...document.querySelectorAll('[name=tideType]')]) radio.disabled = capturing;
    for(const button of document.querySelectorAll('[data-door-direction]'))button.disabled=capturing||!ready||!doorLayersReady||!window.EggDoors.candidates(tideMaps(),markerLayers,difficulty,button.dataset.doorDirection).length;
    document.getElementById('doorUnknown').disabled=!ready||capturing;document.getElementById('doorRefine').disabled=!ready||!doorPool().length||capturing;
    if (difficulty) {
      const label = radios.find(radio => radio.value === difficulty).nextElementSibling.firstChild.textContent;
      const count = tideMaps().filter(map => window.EggDoors.matches(map,difficulty)).length;
      document.getElementById('difficultyHint').textContent = ready
        ? `已選擇${label}，只比對此難度的 ${count} 張地圖。`
        : '地圖資料尚未載入，請稍候或重新載入。';
    }
  }
  const doorLabels={N:'上方',NE:'右上',E:'右側',SE:'右下',S:'下方',SW:'左下',W:'左側',NW:'左上'};
  function tideMaps(){return tideType==='all'?maps:maps.filter(m=>Boolean(m.hasTide)===(tideType==='tidal'));}
  function doorPool(){return window.EggDoors.candidates(tideMaps(),markerLayers,difficulty,doorDirection);}
  function renderDoorChoices(){
    const ready=Boolean(difficulty&&maps.length),pool=doorPool();
    for(const button of document.querySelectorAll('[data-door-direction]')){
      const dir=button.dataset.doorDirection,count=window.EggDoors.candidates(tideMaps(),markerLayers,difficulty,dir).length;
      button.disabled=!ready||!doorLayersReady||!count||capturing;
      button.setAttribute('aria-pressed',String(doorDirection===dir));button.querySelector('small').textContent=ready&&doorLayersReady?String(count):'—';
    }
    document.getElementById('doorUnknown').disabled=!ready||capturing;document.getElementById('doorUnknown').setAttribute('aria-pressed',String(doorDirection==='all'));
    document.getElementById('doorRefine').disabled=!ready||!pool.length||capturing;
    document.getElementById('doorStatus').textContent=!ready?'先選擇上方難度。':!doorLayersReady?'門位置資料尚未載入，可先查看全部地圖或比對截圖。':`藍門${doorDirection==='all'?'方向未指定':`在橙門的${doorLabels[doorDirection]}`} · ${pool.length} 張候選，可直接挑選或再用截圖比對。`;
    const container=document.getElementById('doorCandidates');container.replaceChildren(...pool.map(map=>{
      const button=document.createElement('button');button.type='button';button.className='egg-door-card';button.dataset.mapId=String(map.id);button.setAttribute('aria-pressed','false');
      const img=document.createElement('img');img.src=map.image;img.alt=`地圖 ${map.id} 候選預覽`;img.loading='lazy';
      const title=document.createElement('strong');title.textContent=`地圖 ${map.id}`;const hint=document.createElement('span');hint.textContent='查看完整地圖';const stage=document.createElement('div');stage.className='egg-door-preview';stage.append(img);window.MapPortals.thumbnail(stage,map,markerLayers.get(map.id),new URL('.',location.href).href);button.append(stage,title,hint);
      button.addEventListener('click',()=>showMap(map.id,button));return button;
    }));
  }
  function chooseDoor(direction){if(capturing)return;doorDirection=direction;doorRequestIds=null;clearMatch();renderDoorChoices();setStatus('門位置候選已更新，可直接選圖或使用截圖二次比對。');}
  for(const button of document.querySelectorAll('[data-door-direction]'))button.addEventListener('click',()=>chooseDoor(button.dataset.doorDirection));
  document.getElementById('doorUnknown').addEventListener('click',()=>chooseDoor('all'));
  document.getElementById('doorRefine').addEventListener('click',()=>{const section=document.getElementById('doorScreenshot');section.hidden=false;section.scrollIntoView({behavior:'smooth',block:'start'});setStatus(`截圖將只比對目前 ${doorPool().length} 張候選。`);});
  function setOutcomeBusy(value) {
    outcome.classList.toggle('is-matching',value);
    outcome.setAttribute('aria-busy',String(value));
  }
  function revealCandidates(completedRequest) {
    requestAnimationFrame(() => {
      if (completedRequest !== requestId || !results.children.length) return;
      // A fixed modal presents choices without scrolling the underlying page.
      if (!candidateDialog.open) {
        candidateOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        candidateDialog.showModal();
      }
      candidateChoices.querySelector('button')?.focus({preventScroll:true});
    });
  }
  function clearMatch() {
    closeCandidates(); candidateChoices.replaceChildren(); outcome.classList.remove('has-results');
    setOutcomeBusy(false); resultsHeading.hidden=true;
    requestId++; matching = false; selectedMap = null;
    results.replaceChildren(); viewer.hidden = true; hudLink.hidden = true;
    viewerImage.removeAttribute('src');
    for (const card of gallery.querySelectorAll('.is-selected')) {
      card.classList.remove('is-selected'); card.setAttribute('aria-pressed', 'false');
    }
    syncControls();
  }
  function showMap(id, selectedCard) {
    const map = maps.find(item => item.id === id);
    if (!map) { setStatus('這張地圖無法載入，請重新整理再試。'); return; }
    for (const card of document.querySelectorAll('.egg-result, .egg-gallery-card, .egg-door-card')) {
      const selected = card === selectedCard;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-pressed', String(selected));
    }
    closeCandidates();
    viewerTitle.textContent = `${map.difficultyLabel} · ${map.name}`;
    selectedMap = map; renderMapLayers(map);
    viewerImage.alt = `${map.difficultyLabel} ${map.name} 的完整標記地圖`;
    // Archived maps are website-only. Existing HUD uses separate chaos IDs.
    const sourceDifficulty=selectedCard?.classList.contains('egg-gallery-card') ? document.querySelector('#galleryFilters [aria-pressed="true"]')?.dataset.difficulty : difficulty;
    const hudId=map.difficulty==='nightmare'&&sourceDifficulty==='chaos'?id+1000:id;
    hudLink.hidden = map.difficulty==='unused'; hudLink.href = `aniimo-egg-map://show/${hudId}`;
    viewer.hidden = false; setZoom(100);
    document.querySelector('.egg-full-map').scrollTo(0, 0);
    if (selectedCard?.classList.contains('egg-result')) outcome.scrollIntoView({behavior:'instant',block:'start'});
    else viewer.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function renderGallery(filter = 'all') {
    const shown = maps.filter(map => filter === 'all' || window.EggDoors.matches(map,filter));
    galleryCount.textContent = `${shown.length} 張地圖`;
    gallery.replaceChildren(...shown.map(map => {
      const card = document.createElement('button');
      card.type = 'button'; card.className = 'egg-gallery-card';
      card.setAttribute('aria-pressed', 'false');
      const thumb = document.createElement('img');
      thumb.src = map.image; thumb.alt = `${map.name} 縮圖`;
      thumb.loading = 'lazy'; thumb.decoding = 'async';
      thumb.width = map.width; thumb.height = map.height;
      const copy = document.createElement('span'); copy.className = 'egg-gallery-copy';
      const title = document.createElement('strong'); title.textContent = map.name;
      const badge = document.createElement('small'); badge.textContent = map.difficultyLabel;
      const action = document.createElement('span'); action.className = 'egg-gallery-open'; action.textContent = '查看地圖 ↗';
      copy.append(title, badge); card.append(thumb, copy, action);
      card.addEventListener('click', () => showMap(map.id, card));
      return card;
    }));
    galleryStatus.textContent = '';
  }
  document.getElementById('galleryFilters').addEventListener('click', event => {
    const button = event.target.closest('button[data-difficulty]'); if (!button) return;
    for (const item of document.querySelectorAll('#galleryFilters button')) item.setAttribute('aria-pressed', String(item === button));
    renderGallery(button.dataset.difficulty);
  });
  for (const radio of radios) radio.addEventListener('change', () => {
    difficulty = radio.value;tideType='all';document.getElementById('tideType').hidden=!['nightmare','chaos'].includes(difficulty);document.querySelectorAll('[name=tideType]').forEach(r=>r.checked=r.value==='all');doorDirection='all';doorRequestIds=null;clearMatch();renderDoorChoices();
    setStatus(image ? '難度已切換，請重新開始比對。' : '可以擷取地圖畫面或選擇截圖。');
  });
  for(const radio of document.querySelectorAll('[name=tideType]'))radio.addEventListener('change',()=>{tideType=radio.value;chooseDoor('all');});
  async function loadMaps() {
    try {
      const response = await fetch('web-maps.json?v=tidal22-key-possible-v1');
      if (!response.ok) throw new Error('地圖資料載入失敗');
      const data = await response.json(); maps = data.maps;
      for(const map of maps)map.image += "?v=tidal22-key-possible-v1";
      if (!Array.isArray(maps) || maps.length < 42) throw new Error('地圖資料不完整');
      renderGallery(document.querySelector('#galleryFilters [aria-pressed="true"]').dataset.difficulty);
      syncControls();renderDoorChoices();
    } catch (error) {
      maps = []; syncControls(); galleryStatus.replaceChildren();
      const message = document.createElement('span'); message.textContent = '地圖資料載入失敗，請重試。 ';
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = '重新載入';
      retry.addEventListener('click', loadMaps); galleryStatus.append(message, retry);
      setStatus('地圖資料尚未載入，暫時無法比對。');
    }
  }
  viewerImage.addEventListener('load',()=>{setZoom(zoom);if(zoom===100)mapViewport.scrollTo(0,0);});
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{if(!viewer.hidden)setZoom(zoom);}).observe(mapViewport);
  viewerImage.addEventListener('error', () => { viewerImage.alt = '地圖圖片載入失敗，請重新選擇或整理頁面。'; });
  mapViewport.addEventListener('wheel', event => {
    if (viewer.hidden || !viewerImage.getAttribute('src') || event.ctrlKey || event.metaKey || !event.deltaY) return;
    const bounds = mapCanvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height || event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? mapViewport.clientHeight : 1;
    const delta = Math.max(-120, Math.min(120, event.deltaY * unit));
    setZoom(zoom * Math.exp(-delta * .002), {x:event.clientX, y:event.clientY});
    // Dragging continues from the new scroll position if zoom occurs mid-drag.
    if (pan) pan = {x:event.clientX, y:event.clientY, left:mapViewport.scrollLeft, top:mapViewport.scrollTop};
  }, {passive:false});
  let pan = null;
  mapViewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    pan = {x:event.clientX, y:event.clientY, left:mapViewport.scrollLeft, top:mapViewport.scrollTop};
    mapViewport.setPointerCapture(event.pointerId); mapViewport.classList.add('is-dragging'); event.preventDefault();
  });
  mapViewport.addEventListener('pointermove', event => {
    if (!pan) return;
    mapViewport.scrollLeft = pan.left - (event.clientX - pan.x);
    mapViewport.scrollTop = pan.top - (event.clientY - pan.y);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) mapViewport.addEventListener(type, () => { pan = null; mapViewport.classList.remove('is-dragging'); });
  viewerImage.draggable = false;
  let image = null, imageUrl = null, crop = null, start = null;
  let selectStart = null, selectRect = null, previousOverflow = '';
  const setStatus = message => { status.textContent = message; };

  function draw() {
    if (!image) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (!crop) return;
    ctx.fillStyle = 'rgba(2,8,20,.45)';
    ctx.fillRect(0, 0, canvas.width, crop.y);
    ctx.fillRect(0, crop.y, crop.x, crop.h);
    ctx.fillRect(crop.x + crop.w, crop.y, canvas.width - crop.x - crop.w, crop.h);
    ctx.fillRect(0, crop.y + crop.h, canvas.width, canvas.height - crop.y - crop.h);
    ctx.strokeStyle = '#69d9ff'; ctx.lineWidth = 3;
    ctx.strokeRect(crop.x + 1, crop.y + 1, Math.max(0,crop.w - 2), Math.max(0,crop.h - 2));
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return {x:Math.max(0,Math.min(canvas.width,Math.round((event.clientX-rect.left)*canvas.width/rect.width))),
      y:Math.max(0,Math.min(canvas.height,Math.round((event.clientY-rect.top)*canvas.height/rect.height)))};
  }
  canvas.addEventListener('pointerdown', event => {
    if (!image) return;
    start = point(event); canvas.setPointerCapture(event.pointerId);
    crop = {x:start.x,y:start.y,w:0,h:0}; draw();
  });
  canvas.addEventListener('pointermove', event => {
    if (!start) return;
    const end = point(event);
    crop = {x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(start.x-end.x),h:Math.abs(start.y-end.y)};
    draw();
  });
  canvas.addEventListener('pointerup', event => {
    if (!start) return;
    const end = point(event);
    crop = {x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(start.x-end.x),h:Math.abs(start.y-end.y)};
    start = null;
    if (crop.w < 25 || crop.h < 25) crop = {x:0,y:0,w:canvas.width,h:canvas.height};
    draw();
    setStatus('已選取地圖範圍，可以開始比對。');
  });
  canvas.addEventListener('pointercancel', () => { start=null; crop={x:0,y:0,w:canvas.width,h:canvas.height}; draw(); });
  reset.addEventListener('click', () => {
    crop = {x:0,y:0,w:canvas.width,h:canvas.height}; draw();
    setStatus('已重設為整張截圖。');
  });
  function showImage(next, url, label) {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl=url; image=next;
    const scale=Math.min(1,850/next.naturalWidth,650/next.naturalHeight);
    canvas.width=Math.max(1,Math.round(next.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(next.naturalHeight*scale));
    crop={x:0,y:0,w:canvas.width,h:canvas.height};
    area.hidden=false; name.textContent=label;
    clearMatch(); draw();
  }
  function drawCaptureSelection() {
    if (!image) return;
    const w=captureSelectCanvas.width, h=captureSelectCanvas.height;
    captureContext.clearRect(0,0,w,h);
    captureContext.drawImage(image,0,0,w,h);
    if (!selectRect) return;
    const {x,y,w:width,h:height}=selectRect;
    captureContext.fillStyle='rgba(2,8,20,.53)';
    captureContext.fillRect(0,0,w,y);
    captureContext.fillRect(0,y,x,height);
    captureContext.fillRect(x+width,y,w-x-width,height);
    captureContext.fillRect(0,y+height,w,h-y-height);
    captureContext.strokeStyle='#71ddff'; captureContext.lineWidth=3;
    captureContext.strokeRect(x+1,y+1,Math.max(0,width-2),Math.max(0,height-2));
  }
  function selectPoint(event) {
    const bounds=captureSelectCanvas.getBoundingClientRect();
    return {x:Math.max(0,Math.min(captureSelectCanvas.width,Math.round((event.clientX-bounds.left)*captureSelectCanvas.width/bounds.width))),
      y:Math.max(0,Math.min(captureSelectCanvas.height,Math.round((event.clientY-bounds.top)*captureSelectCanvas.height/bounds.height)))};
  }
  function openCaptureSelection() {
    selectRect=null; selectStart=null;
    const scale=Math.min(1,Math.max(240,window.innerWidth-56)/image.naturalWidth,
      Math.max(240,window.innerHeight-220)/image.naturalHeight);
    captureSelectCanvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    captureSelectCanvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    captureSelection.hidden=false;
    drawCaptureSelection();
    window.focus();
    document.getElementById('captureCancel').focus();
  }
  function closeCaptureSelection() {
    captureSelection.hidden=true;
    document.body.style.overflow=previousOverflow;
    selectStart=null; selectRect=null;
  }
  function completeCaptureSelection(whole=false) {
    if (!whole && (!selectRect || selectRect.w<20 || selectRect.h<20)) return;
    const rect=whole ? {x:0,y:0,w:captureSelectCanvas.width,h:captureSelectCanvas.height} : selectRect;
    crop={x:Math.round(rect.x*canvas.width/captureSelectCanvas.width),
      y:Math.round(rect.y*canvas.height/captureSelectCanvas.height),
      w:Math.max(1,Math.round(rect.w*canvas.width/captureSelectCanvas.width)),
      h:Math.max(1,Math.round(rect.h*canvas.height/captureSelectCanvas.height))};
    closeCaptureSelection();
    draw();
    startMatching();
  }
  captureSelectCanvas.addEventListener('pointerdown', event => {
    selectStart=selectPoint(event);
    captureSelectCanvas.setPointerCapture(event.pointerId);
    selectRect={x:selectStart.x,y:selectStart.y,w:0,h:0};
    drawCaptureSelection();
  });
  captureSelectCanvas.addEventListener('pointermove', event => {
    if (!selectStart) return;
    const end=selectPoint(event);
    selectRect={x:Math.min(selectStart.x,end.x),y:Math.min(selectStart.y,end.y),
      w:Math.abs(selectStart.x-end.x),h:Math.abs(selectStart.y-end.y)};
    drawCaptureSelection();
  });
  captureSelectCanvas.addEventListener('pointerup', event => {
    if (!selectStart) return;
    const end=selectPoint(event);
    selectRect={x:Math.min(selectStart.x,end.x),y:Math.min(selectStart.y,end.y),
      w:Math.abs(selectStart.x-end.x),h:Math.abs(selectStart.y-end.y)};
    selectStart=null;
    completeCaptureSelection();
  });
  captureSelectCanvas.addEventListener('pointercancel', () => { selectStart=null; selectRect=null; drawCaptureSelection(); });
  document.getElementById('captureFull').addEventListener('click', () => completeCaptureSelection(true));
  document.getElementById('captureCancel').addEventListener('click', () => { closeCaptureSelection(); setStatus('已取消框選；可以在下方預覽中選取地圖。'); });
  document.addEventListener('keydown', event => {
    if (event.key==='Escape' && !captureSelection.hidden) {
      closeCaptureSelection(); setStatus('已取消框選；可以在下方預覽中選取地圖。');
    }
  });
  upload.addEventListener('change', () => {
    if (!difficulty || !maps.length) { setStatus('請先選擇難度。'); return; }
    const file = upload.files?.[0]; if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 20*1024*1024) {
      setStatus('請選擇 20 MB 以下的 PNG、JPG 或 WebP 圖片。'); return;
    }
    const url = URL.createObjectURL(file);
    const next = new Image();
    next.onload = () => {
      showImage(next,url,file.name);
      setStatus('請框選地圖區域，再開始比對。');
    };
    next.onerror=()=>{URL.revokeObjectURL(url);setStatus('圖片讀取失敗，請換一張截圖。');};
    next.src=url;
  });
  if (!navigator.mediaDevices?.getDisplayMedia) {
    captureButton.disabled=true;
    captureButton.title='此瀏覽器不支援視窗擷取；請改用選擇截圖。';
  }
  function withTimeout(promise, milliseconds) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('擷取畫面逾時，請重試。')), milliseconds); }),
    ]).finally(() => clearTimeout(timer));
  }
  captureButton.addEventListener('click', async () => {
    if (!supportsCapture || !difficulty || !maps.length) return;
    capturing=true; syncControls();
    setStatus('請在瀏覽器視窗中選擇正在顯示地圖的遊戲視窗。');
    let stream, video;
    try {
      // The browser chooser is opened directly by the user's click.
      const options={video:true,audio:false};
      const controller=typeof CaptureController==='function' ? new CaptureController() : null;
      if (controller) options.controller=controller;
      stream = await navigator.mediaDevices.getDisplayMedia(options);
      // Supported browsers can keep this page visible after the user picks a game window.
      if (controller && stream.getVideoTracks()[0]?.getSettings?.().displaySurface !== 'monitor') {
        try { controller.setFocusBehavior('no-focus-change'); } catch (_) { /* Browser handles focus. */ }
      }
      video = document.createElement('video');
      video.muted=true; video.playsInline=true; video.srcObject=stream;
      await withTimeout(video.play(),8000);
      await withTimeout(new Promise(resolve => {
        if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(resolve);
        else setTimeout(resolve,200);
      }),8000);
      if (!video.videoWidth || !video.videoHeight) throw new Error('無法讀取選取視窗的畫面。');
      const shot=document.createElement('canvas');
      const scale=Math.min(1,1920/video.videoWidth,1200/video.videoHeight);
      shot.width=Math.max(1,Math.round(video.videoWidth*scale));
      shot.height=Math.max(1,Math.round(video.videoHeight*scale));
      shot.getContext('2d').drawImage(video,0,0,shot.width,shot.height);
      // The stream is no longer needed after this single frame.
      stream.getTracks().forEach(track => track.stop());
      video.srcObject=null;
      const blob=await new Promise(resolve => shot.toBlob(resolve,'image/png'));
      if (!blob) throw new Error('畫面擷取失敗，請改用上傳截圖。');
      const url=URL.createObjectURL(blob);
      const next=new Image();
      await new Promise((resolve,reject) => {
        next.onload=()=>{showImage(next,url,'剛擷取的地圖畫面');resolve();};
        next.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('擷取圖片讀取失敗。'));};
        next.src=url;
      });
      setStatus('已擷取單張畫面；請在擷取畫面上框選地圖，放開後會自動比對。');
      openCaptureSelection();
    } catch (error) {
      if (error.name === 'NotAllowedError' || error.name === 'AbortError')
        setStatus('已取消擷取。你仍可上傳截圖。');
      else setStatus(error.message || '擷取失敗，請改用上傳截圖。');
    } finally {
      stream?.getTracks().forEach(track => track.stop());
      if (video) video.srcObject=null;
      capturing=false; syncControls();
    }
  });
  function getMask() {
    const target=document.createElement('canvas');
    const scale=116/Math.max(crop.w,crop.h);
    target.width=Math.max(1,Math.round(crop.w*scale));
    target.height=Math.max(1,Math.round(crop.h*scale));
    const c=target.getContext('2d',{willReadFrequently:true});
    c.drawImage(image,crop.x*image.naturalWidth/canvas.width,crop.y*image.naturalHeight/canvas.height,
      crop.w*image.naturalWidth/canvas.width,crop.h*image.naturalHeight/canvas.height,0,0,target.width,target.height);
    const pixels=c.getImageData(0,0,target.width,target.height).data;
    const mask=new Uint8Array(target.width*target.height);
    let left=target.width,top=target.height,right=-1,bottom=-1,count=0;
    for(let y=0;y<target.height;y++) for(let x=0;x<target.width;x++){
      const i=y*target.width+x,p=i*4;
      const brightness=(pixels[p]+pixels[p+1]+pixels[p+2])/3;
      if(brightness>55&&brightness<228){mask[i]=1;count++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
    }
    if(count<60||count/mask.length>.84) throw new Error('框選區域缺少清楚的地圖路徑，請縮小範圍並避開其他介面。');
    left=Math.max(0,left-1);top=Math.max(0,top-1);
    right=Math.min(target.width-1,right+1);bottom=Math.min(target.height-1,bottom+1);
    const w=right-left+1,h=bottom-top+1,out=new Uint8Array(w*h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) out[y*w+x]=mask[(y+top)*target.width+x+left];
    return {w,h,pixels:out};
  }
  function startMatching() {
    if (!difficulty) { setStatus('請先選擇搶蛋地圖難度。'); return; }
    if (!image || !maps.length || matching) return;
    if(!doorPool().length){setStatus('目前方向沒有候選，請改方向或選不知道藍門方向。');return;}
    try {
      const mask=getMask();
      requestId++; matching=true; syncControls();
      closeCandidates();candidateChoices.replaceChildren();outcome.classList.remove('has-results');
      setOutcomeBusy(true);resultsHeading.hidden=false;selectedMap=null;
      analyze.disabled=true;results.replaceChildren();viewer.hidden=true;hudLink.hidden=true;viewerImage.removeAttribute('src');
      setStatus(`正在比對門位置篩出的 ${doorPool().length} 張候選…`);
      doorRequestIds=doorPool().map(m=>m.id);worker.postMessage({type:'match',difficulty,candidateIds:doorRequestIds,requestId,...mask});
    } catch(error){matching=false;setOutcomeBusy(false);syncControls();setStatus(error.message);}
  }
  analyze.addEventListener('click', startMatching);
  worker.onmessage=({data})=>{
    if (data.requestId !== requestId || data.difficulty !== difficulty) return;
    matching=false; setOutcomeBusy(false); syncControls();
    if(data.type==='result'&&doorRequestIds)data.results=data.results.filter(item=>doorRequestIds.includes(item.id));
    if(data.type==='error'){setStatus(data.message);return;}
    if(!data.results.length){setStatus('沒有足夠的地圖線索，請換一張截圖。');return;}
    function makeCard(item,index,inDialog=false) {
      const card=document.createElement('button');card.type='button';card.className='egg-result';
      card.dataset.mapId=String(item.id);
      card.setAttribute('aria-pressed','false');
      const map=maps.find(map=>map.id===item.id);
      if (map) {
        const thumb=document.createElement('img');thumb.src=map.image;thumb.alt=`地圖 ${item.id} 縮圖`;
        thumb.width=map.width;thumb.height=map.height;thumb.decoding='async';
        card.append(thumb);
      }
      const copy=document.createElement('span');copy.className='egg-result-copy';
      const rank=document.createElement('small');rank.textContent=index===0?'候選 1 · 最相似':`候選 ${index+1}`;
      const title=document.createElement('strong');title.textContent=`地圖 ${item.id}`;
      const score=document.createElement('span');score.textContent=`輪廓分數 ${Math.min(100,Math.max(0,Math.round(item.score*100)))}`;
      const action=document.createElement('span');action.className='egg-result-action';action.textContent='查看完整地圖 →';
      copy.append(rank,title,score,action);card.append(copy);
      if (index===0) card.classList.add('is-top-match');
      card.addEventListener('click',()=>{
        const inlineCard=inDialog ? results.querySelector(`button[data-map-id="${item.id}"]`) : card;
        showMap(item.id,inlineCard || card);
      });
      return card;
    }
    const cards=data.results.map((item,index)=>makeCard(item,index));
    candidateChoices.replaceChildren(...data.results.map((item,index)=>makeCard(item,index,true)));
    document.getElementById('candidateDialogTitle').textContent=`找到 ${cards.length} 張候選地圖`;
    results.replaceChildren(...cards); outcome.classList.add('has-results');
    setStatus(`已在門位置候選內完成二次比對，以下 ${cards.length} 張依輪廓排序，仍需自行確認。`);
    revealCandidates(data.requestId);
  };
  document.getElementById('closeViewer').addEventListener('click',()=>{clearTimeout(doorAttentionTimer);selectedMap=null;viewer.hidden=true;hudLink.hidden=true;viewerImage.removeAttribute('src');});
  worker.onerror=()=>{matching=false;setOutcomeBusy(false);syncControls();setStatus('辨識程式暫時無法執行，請重新整理後再試。');};
  syncControls(); loadMaps(); loadMarkerLayers();
})();
