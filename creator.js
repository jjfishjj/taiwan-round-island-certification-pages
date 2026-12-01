(() => {
  'use strict';
  const cfg = window.SUPABASE_CONFIG || {};
  const validConfig = Boolean(cfg.url && cfg.anonKey && /^https:\/\//.test(String(cfg.url)) && !/YOUR_PROJECT|YOUR_PUBLIC|YOUR_ANON|YOUR_KEY/.test(String(cfg.url) + String(cfg.anonKey)));
  const client = validConfig && window.supabase ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;
  const $ = (id) => document.getElementById(id);
  const form = $('creator-form');
  const MAX_VIDEO = 25 * 1024 * 1024;
  const MAX_PHOTO = 10 * 1024 * 1024;
  const MAX_PROJECT = 50 * 1024 * 1024;
  const ALLOWED_EMAIL = 'guocheju@gmail.com';
  const textFields = ['dream', 'most_want', 'route_reason', 'story_plan', 'sharing_plan'];
  const countedTextFields = ['dream', 'most_want', 'route_reason'];
  const officialThemes = ['landscape', 'ecology', 'technology', 'food', 'indigenous', 'taichi'];
  const heifBrands = new Set(['heic', 'heix', 'hevc', 'hevx', 'heis', 'hevm', 'hevs', 'heif', 'mif1', 'msf1']);
  let session = null;
  let terminalSubmission = false;

  const setStatus = (id, message, type = '') => { const el = $(id); if (!el) return; el.textContent = message; el.className = `status ${type}`; el.hidden = !message; };
  const currentUrl = () => { const u = new URL(window.location.href); u.hash = ''; return u.href; };
  const sizeMiB = (n) => `${(n / 1024 / 1024).toFixed(1)} MiB`;
  const codepoints = (value) => Array.from(value || '').length;
  const extension = (name) => (String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [, ''])[1];
  const safeName = (name) => { const id = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`; return `${id}-${String(name || 'evidence').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120)}`; };
  const disableForm = (disabled) => form?.querySelectorAll('input,textarea,select,button').forEach((el) => { el.disabled = disabled; });
  const value = (id) => ($(id)?.value || '').trim();

  if ($('config-status')) setStatus('config-status', validConfig ? 'Supabase 公開設定已載入；投稿權限由 Google 登入、資料庫 allowlist 與 RLS 共同控制。' : '尚未設定公開 Supabase URL / anon key；此頁已停用登入與投稿。', validConfig ? 'success' : 'warn');
  if (!client) { if ($('login-button')) $('login-button').disabled = true; return; }

  const login = async () => {
    setStatus('auth-status', '正在前往 Google 登入…');
    try {
      const result = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: currentUrl() } });
      if (result.error) setStatus('auth-status', '登入服務目前無法使用，請稍後再試。', 'error');
    } catch (_) { setStatus('auth-status', '登入服務目前無法使用，請稍後再試。', 'error'); }
  };
  const logout = async () => { try { const result = await client.auth.signOut(); if (result.error) setStatus('auth-status', '登出失敗，請稍後再試。', 'error'); } catch (_) { setStatus('auth-status', '登出失敗，請稍後再試。', 'error'); } };
  const refreshQuota = async () => {
    if (!session?.user || String(session.user.email || '').toLowerCase() !== ALLOWED_EMAIL) return null;
    const { data, error } = await client.rpc('creator_storage_quota');
    if (error || !data) { setStatus('quota-status', '目前無法確認全專案儲存配額；提交前會再次檢查，請稍後重試。', 'warn'); return null; }
    const quota = Array.isArray(data) ? data[0] : data;
    const used = Number(quota?.used_bytes); const limit = Number(quota?.limit_bytes); const remaining = Number(quota?.remaining_bytes);
    if (![used, limit, remaining].every(Number.isFinite)) { setStatus('quota-status', '目前無法確認全專案儲存配額，請稍後重試。', 'warn'); return null; }
    setStatus('quota-status', `全專案儲存：已用 ${sizeMiB(used)} / ${sizeMiB(limit)}；本次剩餘 ${sizeMiB(remaining)}。`, 'success');
    return { used, limit, remaining };
  };
  const updateAuth = (next) => {
    session = next;
    const user = session?.user;
    const allowed = Boolean(user && String(user.email || '').toLowerCase() === ALLOWED_EMAIL);
    if ($('login-button')) $('login-button').hidden = Boolean(user);
    if ($('logout-button')) $('logout-button').hidden = !user;
    if (!user) { $('form-guard').hidden = false; $('creator-form-panel').hidden = true; setStatus('auth-status', '尚未登入；請使用 Google 登入後投稿。', 'warn'); setStatus('quota-status', '登入後將檢查全專案剩餘儲存配額。'); return; }
    if (!allowed) { $('form-guard').hidden = false; $('creator-form-panel').hidden = true; setStatus('auth-status', '此收稿測試模式僅開放指定測試帳號。請登出後使用 guocheju@gmail.com。', 'error'); setStatus('quota-status', ''); return; }
    $('form-guard').hidden = true; $('creator-form-panel').hidden = false; setStatus('auth-status', '已登入，可開始填寫創作者申請。', 'success'); disableForm(false); void refreshQuota();
  };

  const updateMotivationCount = () => { const total = countedTextFields.reduce((sum, id) => sum + codepoints($(id)?.value), 0); const el = $('motivation-count'); if (el) { el.textContent = `${total} / 300–600`; el.className = total >= 300 && total <= 600 ? 'count-ok' : 'count-bad'; } return total; };
  textFields.forEach((id) => $(id)?.addEventListener('input', updateMotivationCount));
  $('route_type')?.addEventListener('change', () => { const custom = $('route_type').value === 'custom'; $('custom-route-field').hidden = !custom; $('custom_route').required = custom; if (!custom) $('custom_route').value = ''; });
  $('video')?.addEventListener('change', () => { $('video-name').textContent = $('video').files[0]?.name || '尚未選擇檔案'; });
  $('photos')?.addEventListener('change', () => {
    const files = Array.from($('photos').files || []); $('photo-count').textContent = files.length ? `已選擇 ${files.length} 張；每張都要填寫說明與地點` : '尚未選擇檔案';
    $('photo-meta').replaceChildren(...files.map((file, index) => {
      const row = document.createElement('div'); row.className = 'photo-row';
      const label = document.createElement('span'); label.className = 'photo-label'; label.textContent = `${index + 1}. ${file.name}`;
      const caption = document.createElement('input'); caption.id = `caption_${index}`; caption.name = `caption_${index}`; caption.maxLength = 300; caption.required = true; caption.placeholder = '照片說明';
      const location = document.createElement('input'); location.id = `location_${index}`; location.name = `location_${index}`; location.maxLength = 180; location.required = true; location.placeholder = '拍攝地點';
      row.append(label, caption, location); return row;
    }));
  });

  const validateFile = (file, kind) => {
    if (!file || !file.size) return '檔案不存在或為空檔。';
    if (Array.from(file.name || '').length > 255) return '檔名過長，請縮短至 255 個字元以內。';
    const ext = extension(file.name);
    if (kind === 'video' && (!['mp4', 'mov'].includes(ext) || !['video/mp4', 'video/quicktime'].includes(file.type))) return '影片僅支援 MP4/QuickTime（.mp4/.mov）；瀏覽器回報的 MIME 必須為 video/mp4 或 video/quicktime。前端不驗證 codec。';
    if (kind === 'photo' && (!['jpg', 'jpeg', 'png'].includes(ext) || !['image/jpeg', 'image/png'].includes(file.type))) return '照片僅支援 JPEG/PNG（.jpg/.jpeg/.png），不支援 HEIC/HEIF。';
    const limit = kind === 'video' ? MAX_VIDEO : MAX_PHOTO;
    return file.size > limit ? `${kind === 'video' ? '影片' : '照片'}超過上限 ${kind === 'video' ? '25' : '10'} MiB（目前 ${sizeMiB(file.size)}）。` : '';
  };
  const looksLikeHeif = async (file) => {
    try {
      const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
      if (bytes.length < 12 || String.fromCharCode(...bytes.slice(4, 8)) !== 'ftyp') return false;
      const brands = [String.fromCharCode(...bytes.slice(8, 12))];
      for (let i = 16; i + 4 <= bytes.length; i += 4) brands.push(String.fromCharCode(...bytes.slice(i, i + 4)));
      return brands.some((brand) => heifBrands.has(brand.toLowerCase()));
    } catch (_) { return false; }
  };
  const validHttpsUrls = (raw) => raw.split(/\n|,/).map((s) => s.trim()).filter(Boolean);
  const validDate = (raw) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false; const parsed = new Date(`${raw}T00:00:00Z`); return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === raw; };

  const submit = async (event) => {
    event.preventDefault();
    if (terminalSubmission) { setStatus('submit-status', '這筆申請已進入處理，不會重複提交；請依畫面提示聯絡管理員。', 'warn'); return; }
    if (!session?.user || String(session.user.email || '').toLowerCase() !== ALLOWED_EMAIL) { setStatus('submit-status', '請先使用指定 Google 測試帳號登入。', 'warn'); return; }
    const submitButton = form.querySelector('button[type=submit]');
    const video = $('video').files[0]; const photos = Array.from($('photos').files || []); const routeValues = Array.from(form.querySelectorAll('input[name=routes]:checked')).map((el) => el.value); const total = updateMotivationCount();
    const socialLinks = validHttpsUrls(value('social_links'));
    if (!form.checkValidity()) { form.reportValidity(); setStatus('submit-status', '請完成所有必要欄位與四項分開的權利／安全確認。', 'warn'); return; }
    if (routeValues.length < 1 || routeValues.length > 3 || routeValues.some((route) => !officialThemes.includes(route))) { setStatus('submit-status', '請選擇 1–3 個官方主題：景觀、生態、科技、美食、原民或太極。', 'warn'); return; }
    if (total < 300 || total > 600) { setStatus('submit-status', '夢想、最想完成的事、選路原因三欄合計需為 300–600 個 Unicode codepoints。', 'warn'); return; }
    if (!value('story_plan') || !value('sharing_plan')) { setStatus('submit-status', '請完整填寫故事／作品規劃與分享方式。', 'warn'); return; }
    if (socialLinks.length > 5 || socialLinks.some((url) => { try { return new URL(url).protocol !== 'https:'; } catch (_) { return true; } })) { setStatus('submit-status', '社群連結最多 5 個，且每個都必須是有效 HTTPS URL。', 'warn'); return; }
    if (value('portfolio_url')) { try { if (new URL(value('portfolio_url')).protocol !== 'https:') throw new Error(); } catch (_) { setStatus('submit-status', '作品集連結必須是有效 HTTPS URL。', 'warn'); return; } }
    if (!validDate($('schedule_start').value) || !validDate($('schedule_end').value) || $('schedule_end').value < $('schedule_start').value) { setStatus('submit-status', '請填寫有效日期，且結束日期不可早於出發日期。', 'warn'); return; }
    if (!video || photos.length < 3 || photos.length > 5) { setStatus('submit-status', '請上傳 1 支影片與 3–5 張照片。', 'warn'); return; }
    const videoError = validateFile(video, 'video'); const photoError = photos.map((f) => validateFile(f, 'photo')).find(Boolean);
    if (videoError || photoError) { setStatus('submit-status', videoError || photoError, 'warn'); return; }
    if (value('video_caption').length > 300 || value('video_location').length > 180 || photos.some((_, i) => !value(`caption_${i}`) || !value(`location_${i}`))) { setStatus('submit-status', '請為影片與每張照片填寫說明和拍攝地點。', 'warn'); return; }
    if (await looksLikeHeif(video) || await Promise.all(photos.map(looksLikeHeif)).then((checks) => checks.some(Boolean))) { setStatus('submit-status', '偵測到 HEIC/HEIF 影像內容，請先轉成 JPEG 或 PNG 再上傳。', 'warn'); return; }

    const files = [{ file: video, kind: 'video', caption: value('video_caption'), location: value('video_location') }, ...photos.map((file, i) => ({ file, kind: 'photo', caption: value(`caption_${i}`), location: value(`location_${i}`) }))];
    const selectedBytes = files.reduce((sum, item) => sum + item.file.size, 0);
    setStatus('submit-status', '正在確認全專案剩餘儲存配額…');
    const quota = await refreshQuota();
    if (!quota) { setStatus('submit-status', '無法確認全專案儲存配額，尚未建立申請或上傳檔案；請稍後再試。', 'error'); return; }
    if (selectedBytes > quota.remaining || selectedBytes > MAX_PROJECT) { setStatus('submit-status', `本次選取 ${sizeMiB(selectedBytes)}，超過目前剩餘 ${sizeMiB(quota.remaining)}；尚未建立申請或上傳檔案。`, 'warn'); return; }

    terminalSubmission = true; disableForm(true); if (submitButton) submitButton.disabled = true; setStatus('submit-status', '正在建立私有申請…');
    const motivationBody = `夢想：${value('dream')}\n最想完成的事：${value('most_want')}\n選擇路線原因：${value('route_reason')}`;
    const payload = { owner_id: session.user.id, type: 'creator', title: value('title'), body: motivationBody, display_name: value('display_name'), route_theme: routeValues[0], travel_mode: value('travel_mode'), consent_public: $('publication_scope').value === 'approved', contact_email: value('contact_email'), portfolio_url: value('portfolio_url') || null, social_links: socialLinks, routes: routeValues, route_type: $('route_type').value, custom_route: $('route_type').value === 'custom' ? value('custom_route') : null, schedule_start: $('schedule_start').value, schedule_end: $('schedule_end').value, sponsor_requested: $('sponsor_requested').checked, dream: value('dream'), most_want: value('most_want'), route_reason: value('route_reason'), story_plan: value('story_plan'), sharing_plan: value('sharing_plan'), consent_originality: form.elements.consent_originality.checked, consent_rights: form.elements.consent_rights.checked, consent_safety: form.elements.consent_safety.checked, consent_privacy: form.elements.consent_privacy.checked, publication_scope: $('publication_scope').value };
    try {
      const created = await client.from('submissions').insert(payload).select('id').single();
      if (created.error || !created.data?.id) { disableForm(false); terminalSubmission = false; setStatus('submit-status', '申請建立失敗，尚未上傳檔案；請稍後再試。', 'error'); return; }
      const submissionId = created.data.id;
      for (let i = 0; i < files.length; i += 1) {
        const item = files[i]; const path = `${session.user.id}/${submissionId}/${safeName(item.file.name)}`; setStatus('submit-status', `正在上傳作品 ${i + 1}/${files.length}…`);
        const upload = await client.storage.from('evidence').upload(path, item.file, { upsert: false, contentType: item.file.type });
        if (upload.error) { setStatus('submit-status', `申請已建立，但第 ${i + 1} 個作品上傳失敗；未宣稱全部成功。請勿重複提交，請聯絡管理員。`, 'error'); return; }
        const meta = await client.from('evidence').insert({ submission_id: submissionId, owner_id: session.user.id, storage_path: path, filename: item.file.name, mime_type: item.file.type, size_bytes: item.file.size, media_kind: item.kind, caption: item.caption, location: item.location });
        if (meta.error) { setStatus('submit-status', `第 ${i + 1} 個作品已存入私有儲存，但 evidence 記錄失敗；私有孤兒檔案可能需要管理員清理。請勿重複提交。`, 'error'); return; }
      }
      setStatus('submit-status', '作品已全部上傳，正在送出人工審核佇列…');
      const finalized = await client.rpc('finalize_creator_submission', { p_id: submissionId });
      if (finalized.error) { setStatus('submit-status', '作品與 evidence 已完整記錄，但 finalize 審核狀態失敗；請勿重複提交，請聯絡管理員處理。', 'error'); return; }
      setStatus('submit-status', '申請已完成收件；資料與檔案保持私有、待人工審核，不會自動公開。', 'success');
      await refreshQuota();
    } catch (_) { setStatus('submit-status', '提交過程發生網路或服務錯誤；狀態可能已部分建立，請勿重複提交並聯絡管理員。', 'error'); }
  };

  $('login-button')?.addEventListener('click', login); $('logout-button')?.addEventListener('click', logout); form?.addEventListener('submit', submit); updateMotivationCount();
  client.auth.getSession().then(({ data, error }) => { if (error) setStatus('auth-status', '無法確認登入狀態，請重新整理後再試。', 'error'); else updateAuth(data.session); }).catch(() => setStatus('auth-status', '無法確認登入狀態，請重新整理後再試。', 'error'));
  client.auth.onAuthStateChange((_event, next) => updateAuth(next));
})();
