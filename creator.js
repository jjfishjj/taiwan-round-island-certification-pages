(() => {
  'use strict';

  const form = document.getElementById('creator-form');
  if (!form) return;

  const steps = Array.from(document.querySelectorAll('.wizard-step'));
  const titles = ['01 / 04　旅人與路線', '02 / 04　旅程與故事', '03 / 04　作品檔案', '04 / 04　授權與預覽'];
  const routeNames = {
    landscape: '山海景觀', ecology: '生態與自然', technology: '科技與產業',
    food: '美食與地方生活', indigenous: '原住民族文化', taichi: '身心、武術與療癒'
  };
  const travelNames = { walk: '步行', bicycle: '自行車／電輔車', scooter: '機車', car: '汽車', transit: '大眾運輸／鐵道', mixed: '混合移動' };
  const maxVideoBytes = 25 * 1024 * 1024;
  const maxPhotoBytes = 10 * 1024 * 1024;
  const draftKey = 'taiwan-round-island-creator-local-draft-v1';
  const heifBrands = new Set(['heic', 'heix', 'hevc', 'hevx', 'heis', 'hevm', 'hevs', 'heif', 'mif1', 'msf1']);
  let activeStep = 0;
  let draftTimer = 0;

  const $ = (id) => document.getElementById(id);
  const value = (id) => ($(id)?.value || '').trim();
  const sizeMiB = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
  const codepoints = (text) => Array.from(text || '').length;
  const videoInput = $('video');
  const photoInput = $('photos');

  function setStatus(id, message, kind = '') {
    const element = $(id);
    if (!element) return;
    element.textContent = message;
    element.className = `status ${kind}`.trim();
    element.hidden = !message;
  }

  function selectedRoutes() {
    return Array.from(form.querySelectorAll('input[name="routes"]:checked')).map((input) => input.value);
  }

  function updateMotivationCount() {
    const total = ['dream', 'most_want', 'route_reason'].reduce((sum, id) => sum + codepoints($(id)?.value), 0);
    const counter = $('motivation-count');
    if (counter) {
      counter.textContent = `${total} / 300–600`;
      counter.className = total >= 300 && total <= 600 ? 'count-ok' : 'count-bad';
    }
    return total;
  }

  function updateRouteType() {
    const isCustom = $('route_type').value === 'custom';
    $('custom-route-field').hidden = !isCustom;
    $('custom_route').required = isCustom;
    if (!isCustom) $('custom_route').value = '';
  }

  function showStep(index, shouldScroll = true) {
    activeStep = Math.max(0, Math.min(index, steps.length - 1));
    steps.forEach((step, i) => { step.hidden = i !== activeStep; });
    document.querySelectorAll('[data-step-label]').forEach((item) => {
      const itemStep = Number(item.dataset.stepLabel);
      item.classList.toggle('active', itemStep === activeStep);
      item.classList.toggle('done', itemStep < activeStep);
    });
    $('step-title').textContent = titles[activeStep];
    $('progress-fill').style.width = `${((activeStep + 1) / steps.length) * 100}%`;
    document.querySelector('.progress-track').setAttribute('aria-valuenow', String(activeStep + 1));
    $('back-step').hidden = activeStep === 0;
    $('next-step').hidden = activeStep === steps.length - 1;
    $('finish-check').hidden = activeStep !== steps.length - 1;
    $('next-step').textContent = activeStep === 0 ? '下一步：旅程與故事' : activeStep === 1 ? '下一步：作品檔案' : '下一步：授權與預覽';
    if (activeStep === 3) renderReview();
    if (shouldScroll) $('apply').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function getSocialUrls() {
    return value('social_links').split(/[\n,]/).map((part) => part.trim()).filter(Boolean);
  }

  function isHttpsUrl(raw) {
    try { return new URL(raw).protocol === 'https:'; } catch (_) { return false; }
  }

  function reportFirstInvalid(stepIndex) {
    const candidates = Array.from(steps[stepIndex].querySelectorAll('input,textarea,select'))
      .filter((element) => !element.disabled && !element.hidden && element.type !== 'file');
    for (const element of candidates) {
      if (!element.checkValidity()) {
        element.reportValidity();
        element.focus();
        return false;
      }
    }
    return true;
  }

  function fileExtension(file) {
    const match = String(file?.name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return match ? match[1] : '';
  }

  async function looksLikeHeif(file) {
    try {
      const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
      if (bytes.length < 12 || String.fromCharCode(...bytes.slice(4, 8)) !== 'ftyp') return false;
      const brands = [String.fromCharCode(...bytes.slice(8, 12))];
      for (let offset = 16; offset + 4 <= bytes.length; offset += 4) brands.push(String.fromCharCode(...bytes.slice(offset, offset + 4)));
      return brands.some((brand) => heifBrands.has(brand.toLowerCase()));
    } catch (_) { return false; }
  }

  function createCaptionField(file, index, kind) {
    const wrapper = document.createElement('div');
    wrapper.className = 'field';
    const id = `${kind}-${index}`;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = kind === 'photo-caption' ? '照片說明（必填）' : '拍攝地點（必填）';
    const input = document.createElement(kind === 'photo-caption' ? 'textarea' : 'input');
    input.id = id;
    input.name = kind === 'photo-caption' ? `photo_caption_${index}` : `photo_location_${index}`;
    input.maxLength = kind === 'photo-caption' ? 500 : 180;
    input.required = true;
    if (kind === 'photo-caption') {
      input.rows = 2;
      input.placeholder = '這張照片記錄了什麼？';
    } else {
      input.placeholder = '例如：台東縣池上鄉';
    }
    wrapper.append(label, input);
    return wrapper;
  }

  function renderPhotoFields(files) {
    const container = $('photo-meta');
    container.replaceChildren();
    files.forEach((file, index) => {
      const row = document.createElement('div');
      row.className = 'photo-row';
      const name = document.createElement('div');
      name.className = 'photo-label';
      name.textContent = `${index + 1}. ${file.name} · ${sizeMiB(file.size)}`;
      row.append(name, createCaptionField(file, index, 'photo-caption'), createCaptionField(file, index, 'photo-location'));
      container.append(row);
    });
  }

  function selectedFiles() {
    const video = videoInput.files?.[0] || null;
    const photos = Array.from(photoInput.files || []);
    return { video, photos, all: [...(video ? [video] : []), ...photos] };
  }

  async function validateFileSet() {
    const { video, photos, all } = selectedFiles();
    const errors = [];
    if (!video) errors.push('請選擇 1 支影片。');
    if (photos.length < 3 || photos.length > 5) errors.push('請選擇 3–5 張照片。');

    if (video) {
      const extension = fileExtension(video);
      const mime = String(video.type || '').toLowerCase();
      if (!['mp4', 'mov'].includes(extension)) errors.push(`影片格式不符：${video.name}。請使用 MP4 或 MOV。`);
      if (mime && !['video/mp4', 'video/quicktime'].includes(mime)) errors.push(`瀏覽器判定影片類型不符：${video.name}。`);
      if (!video.size) errors.push(`影片為空檔：${video.name}。`);
      if (video.size > maxVideoBytes) errors.push(`影片超過 25 MiB：${video.name}（${sizeMiB(video.size)}）。`);
    }

    photos.forEach((photo) => {
      const extension = fileExtension(photo);
      const mime = String(photo.type || '').toLowerCase();
      if (!['jpg', 'jpeg', 'png'].includes(extension)) errors.push(`照片格式不符：${photo.name}。請使用 JPG/JPEG 或 PNG。`);
      if (mime && !['image/jpeg', 'image/png'].includes(mime)) errors.push(`瀏覽器判定照片類型不符：${photo.name}。`);
      if (!photo.size) errors.push(`照片為空檔：${photo.name}。`);
      if (photo.size > maxPhotoBytes) errors.push(`照片超過 10 MiB：${photo.name}（${sizeMiB(photo.size)}）。`);
    });

    const selectedBytes = all.reduce((sum, file) => sum + file.size, 0);
    const heifFile = all.find((file) => ['heic', 'heif'].includes(fileExtension(file)));
    if (heifFile) errors.push(`不支援 HEIC/HEIF：${heifFile.name}。請先轉成 JPG 或 PNG。`);
    if (!errors.length) {
      for (const file of all) {
        if (await looksLikeHeif(file)) {
          errors.push(`檔案內容看起來是 HEIC/HEIF：${file.name}。請先轉成 JPG 或 PNG。`);
          break;
        }
      }
    }
    return { errors, selectedBytes, video, photos };
  }

  async function updateFileStatus() {
    const { video, photos, all } = selectedFiles();
    renderPhotoFields(photos);
    $('photo-count').textContent = photos.length ? `已選擇 ${photos.length} 張照片；每張都要補上說明和拍攝地點。` : '尚未選擇照片';
    const summary = all.length ? `已選 ${all.length} 個檔案，合計 ${sizeMiB(all.reduce((sum, file) => sum + file.size, 0))}。檔案只留在此頁面記憶體中。` : '';
    if (!video && !photos.length) {
      setStatus('file-status', '選擇檔案後會在此顯示本機檢查結果。', '');
      return;
    }
    const result = await validateFileSet();
    if (result.errors.length) setStatus('file-status', `${summary} ${result.errors.join(' ')}`, 'warn');
    else setStatus('file-status', `${summary} 格式、數量與大小初步符合設定。這不是上傳或收件完成通知。`, 'success');
  }

  function addReviewSection(parent, title, rows) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = title;
    details.append(summary);
    const list = document.createElement('dl');
    rows.forEach(([labelText, valueText]) => {
      const term = document.createElement('dt');
      term.textContent = labelText;
      const definition = document.createElement('dd');
      definition.textContent = valueText || '（未填寫）';
      list.append(term, definition);
    });
    details.append(list);
    parent.append(details);
  }

  function renderReview() {
    const summary = $('review-summary');
    summary.replaceChildren();
    const routes = selectedRoutes().map((route) => routeNames[route] || route).join('、');
    const mode = travelNames[value('travel_mode')] || '（未選擇）';
    addReviewSection(summary, '基本資料與路線', [
      ['作品／企劃標題', value('title')], ['暱稱', value('display_name')], ['聯絡 Email', value('contact_email')],
      ['作品集', value('portfolio_url')], ['社群連結', getSocialUrls().join('\n')],
      ['路線類型', $('route_type').selectedOptions[0]?.textContent || '（未選擇）'],
      ['路線偏好', routes], ['自訂路線', value('custom_route')], ['移動方式', mode],
      ['日期', `${$('schedule_start').value || '未填'} 至 ${$('schedule_end').value || '未填'}`],
      ['裝備贊助意願', $('sponsor_requested').checked ? '有意願（不代表提供或媒合承諾）' : '未勾選']
    ]);
    addReviewSection(summary, '環島夢想與故事構想', [
      ['環島夢想', value('dream')], ['最想完成的事', value('most_want')], ['感興趣的路線／地點／體驗', value('route_interest')],
      ['選路原因', value('route_reason')], ['想記錄的故事', value('story_plan')], ['觀眾分享計畫', value('sharing_plan')]
    ]);
    const { video, photos } = selectedFiles();
    const fileRows = [
      ['影片', video ? `${video.name}（${sizeMiB(video.size)}）` : '尚未選擇'],
      ['影片說明', value('video_caption')], ['影片拍攝地點', value('video_location')]
    ];
    photos.forEach((photo, index) => {
      fileRows.push([`照片 ${index + 1}`, `${photo.name}（${sizeMiB(photo.size)}）`]);
      fileRows.push([`照片 ${index + 1} 說明`, value(`photo-caption-${index}`)]);
      fileRows.push([`照片 ${index + 1} 地點`, value(`photo-location-${index}`)]);
    });
    addReviewSection(summary, '作品檔案與說明', fileRows);
    addReviewSection(summary, '出版意願與分開確認', [
      ['出版範圍意願', $('publication_scope').selectedOptions[0]?.textContent || '（未選擇）'],
      ['原創性', $('consent_originality').checked ? '已勾選' : '尚未勾選'],
      ['素材權利', $('consent_rights').checked ? '已勾選' : '尚未勾選'],
      ['安全', $('consent_safety').checked ? '已勾選' : '尚未勾選'],
      ['隱私', $('consent_privacy').checked ? '已勾選' : '尚未勾選']
    ]);
  }

  function stepZeroChecks() {
    if (!reportFirstInvalid(0)) return false;
    const routes = selectedRoutes();
    if (routes.length < 1 || routes.length > 3) {
      setStatus('route-status', '請選擇 1–3 個路線偏好。', 'warn');
      showStep(0);
      const firstRoute = form.querySelector('input[name="routes"]');
      firstRoute?.focus();
      return false;
    }
    setStatus('route-status', '', '');
    if (value('portfolio_url') && !isHttpsUrl(value('portfolio_url'))) {
      $('portfolio_url').setCustomValidity('作品集網址需使用 HTTPS。');
      $('portfolio_url').reportValidity();
      $('portfolio_url').focus();
      $('portfolio_url').setCustomValidity('');
      return false;
    }
    const social = getSocialUrls();
    if (social.length > 5 || social.some((url) => !isHttpsUrl(url))) {
      $('social_links').setCustomValidity('社群連結最多 5 個，且每個連結都需為有效 HTTPS 網址。');
      $('social_links').reportValidity();
      $('social_links').focus();
      $('social_links').setCustomValidity('');
      return false;
    }
    if ($('schedule_end').value < $('schedule_start').value) {
      $('schedule_end').setCustomValidity('結束日期不可早於出發日期。');
      $('schedule_end').reportValidity();
      $('schedule_end').focus();
      $('schedule_end').setCustomValidity('');
      return false;
    }
    return true;
  }

  function stepOneChecks() {
    if (!reportFirstInvalid(1)) return false;
    const total = updateMotivationCount();
    if (total < 300 || total > 600) {
      $('dream').focus();
      setStatus('motivation-status', `「環島夢想、最想完成的事、選路原因」三欄目前共 ${total} 字元；請調整到 300–600 字元，再繼續。`, 'warn');
      return false;
    }
    setStatus('motivation-status', '', '');
    return true;
  }

  async function stepTwoChecks() {
    if (!reportFirstInvalid(2)) return false;
    const result = await validateFileSet();
    if (result.errors.length) {
      setStatus('file-status', result.errors.join(' '), 'warn');
      return false;
    }
    setStatus('file-status', `檔案格式與大小符合本機檢查（${sizeMiB(result.selectedBytes)}）。尚未上傳或送出。`, 'success');
    return true;
  }

  function stepThreeChecks() {
    if (!reportFirstInvalid(3)) return false;
    return true;
  }

  async function validateStep(index) {
    if (index === 0) return stepZeroChecks();
    if (index === 1) return stepOneChecks();
    if (index === 2) return stepTwoChecks();
    return stepThreeChecks();
  }

  function collectDraft() {
    const draft = { version: 1, savedAt: new Date().toISOString(), values: {} };
    form.querySelectorAll('input[name],textarea[name],select[name]').forEach((element) => {
      if (element.type === 'file' || /^photo_(caption|location)_\d+$/.test(element.name)) return;
      if (element.type === 'checkbox') {
        if (element.name === 'routes') {
          if (!Array.isArray(draft.values.routes)) draft.values.routes = [];
          if (element.checked) draft.values.routes.push(element.value);
        } else {
          draft.values[element.name] = element.checked;
        }
      } else {
        draft.values[element.name] = element.value;
      }
    });
    return draft;
  }

  function saveDraft() {
    try {
      localStorage.setItem(draftKey, JSON.stringify(collectDraft()));
      const time = new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
      $('draft-status').textContent = `草稿已存在此瀏覽器 · ${time}`;
      return true;
    } catch (_) {
      $('draft-status').textContent = '此瀏覽器無法保存本機草稿';
      return false;
    }
  }

  function scheduleDraftSave() {
    window.clearTimeout(draftTimer);
    draftTimer = window.setTimeout(saveDraft, 250);
  }

  function restoreDraft() {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const draft = JSON.parse(raw);
      if (!draft || draft.version !== 1 || !draft.values) return;
      form.querySelectorAll('input[name],textarea[name],select[name]').forEach((element) => {
        if (element.type === 'file' || /^photo_(caption|location)_\d+$/.test(element.name)) return;
        if (element.type === 'checkbox') {
          if (element.name === 'routes') element.checked = Array.isArray(draft.values.routes) && draft.values.routes.includes(element.value);
          else element.checked = Boolean(draft.values[element.name]);
        } else if (Object.prototype.hasOwnProperty.call(draft.values, element.name)) {
          element.value = draft.values[element.name];
        }
      });
      $('draft-status').textContent = `已從此瀏覽器還原草稿 · ${new Date(draft.savedAt).toLocaleString('zh-TW')}`;
    } catch (_) {
      $('draft-status').textContent = '讀取本機草稿失敗；仍可繼續填寫';
    }
  }

  function clearDraft() {
    if (!window.confirm('清除這台裝置上的文字草稿並重設表單？此動作不會影響任何伺服器資料。')) return;
    window.clearTimeout(draftTimer);
    try { localStorage.removeItem(draftKey); } catch (_) { /* local draft may be unavailable */ }
    form.reset();
    $('photo-meta').replaceChildren();
    $('photo-count').textContent = '尚未選擇照片';
    setStatus('file-status', '選擇檔案後會在此顯示本機檢查結果。', '');
    setStatus('route-status', '', '');
    setStatus('motivation-status', '', '');
    setStatus('final-status', '', '');
    $('draft-status').textContent = '草稿已清除；資料沒有送到伺服器';
    updateRouteType();
    updateMotivationCount();
    showStep(0);
  }

  $('route_type').addEventListener('change', () => { updateRouteType(); scheduleDraftSave(); });
  form.addEventListener('input', (event) => {
    if (['dream', 'most_want', 'route_reason'].includes(event.target.id)) {
      const total = updateMotivationCount();
      if (total < 300 || total > 600) setStatus('motivation-status', `目前共 ${total} 字元；三欄合計需為 300–600 字元。`, 'warn');
      else setStatus('motivation-status', '', '');
    }
    if (event.target.name === 'routes') {
      if (selectedRoutes().length > 3) {
        event.target.checked = false;
        setStatus('route-status', '路線偏好最多選 3 個。', 'warn');
      } else if (selectedRoutes().length > 0) {
        setStatus('route-status', '', '');
      }
    }
    scheduleDraftSave();
  });
  form.addEventListener('change', (event) => {
    if (event.target === videoInput || event.target === photoInput) void updateFileStatus();
    if (event.target.name === 'routes' && selectedRoutes().length > 3) {
      event.target.checked = false;
      setStatus('route-status', '路線偏好最多選 3 個。', 'warn');
    }
    scheduleDraftSave();
    if (activeStep === 3) renderReview();
  });
  form.addEventListener('submit', (event) => event.preventDefault());

  $('back-step').addEventListener('click', () => showStep(activeStep - 1));
  $('next-step').addEventListener('click', async () => {
    $('final-status').hidden = true;
    if (await validateStep(activeStep)) showStep(activeStep + 1);
  });
  $('save-draft').addEventListener('click', () => {
    const saved = saveDraft();
    setStatus('final-status', saved ? '文字與選項已儲存在這台裝置的瀏覽器；沒有上傳或傳送。所選檔案與照片說明不會保存。' : '瀏覽器未能保存草稿；請複製文字到自己的安全位置。資料沒有傳送。', saved ? 'success' : 'warn');
  });
  $('clear-draft').addEventListener('click', clearDraft);
  $('refresh-review').addEventListener('click', renderReview);
  $('finish-check').addEventListener('click', async () => {
    setStatus('final-status', '', '');
    for (let index = 0; index < steps.length; index += 1) {
      showStep(index, false);
      if (!(await validateStep(index))) {
        if (index === 3) setStatus('final-status', '請確認出版意願與四項分開的權利／安全確認。', 'warn');
        return;
      }
    }
    showStep(3, false);
    renderReview();
    setStatus('final-status', '本機檢查通過。這份預覽仍只在你的瀏覽器中，沒有建立申請、上傳檔案、寄送 Email 或傳送任何資料；正式收件功能尚未接通。', 'success');
    saveDraft();
  });

  restoreDraft();
  updateRouteType();
  updateMotivationCount();
  showStep(0, false);
})();
