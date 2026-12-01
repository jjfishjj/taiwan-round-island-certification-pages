(() => {
  'use strict';

  // Keep this false until the creator schema/RPC is deployed and the test-account
  // allowlist is enforced and verified in database policies/functions. This flag
  // is a UX gate only; it is not a substitute for server-side authorization.
  const COLLECTION_ENABLED = false;
  const cfg = window.SUPABASE_CONFIG || {};
  const validConfig = Boolean(cfg.url && cfg.anonKey && /^https:\/\//.test(String(cfg.url)) && !/YOUR_PROJECT|YOUR_PUBLIC|YOUR_ANON|YOUR_KEY/.test(String(cfg.url) + String(cfg.anonKey)));
  const client = validConfig && window.supabase ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;
  const $ = (id) => document.getElementById(id);
  const form = $('creator-form');
  const MAX_VIDEO = 25 * 1024 * 1024;
  const MAX_PHOTO = 10 * 1024 * 1024;
  const textFields = ['dream', 'most_want', 'route_reason', 'story_plan', 'sharing_plan'];
  const countedTextFields = ['dream', 'most_want', 'route_reason'];
  const officialThemes = ['landscape', 'ecology', 'technology', 'food', 'indigenous', 'taichi'];
  let session = null;
  let terminalSubmission = false;

  const setStatus = (id, message, type = '') => {
    const el = $(id);
    if (!el) return;
    el.textContent = message;
    el.className = `status ${type}`;
    el.hidden = !message;
  };
  const currentUrl = () => { const url = new URL(window.location.href); url.hash = ''; return url.href; };
  const sizeMiB = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
  const codepoints = (text) => Array.from(text || '').length;
  const extension = (name) => (String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [, ''])[1];
  const safeName = (name) => {
    const id = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return `${id}-${String(name || 'evidence').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120)}`;
  };
  const value = (id) => ($(id)?.value || '').trim();
  const setFormEnabled = (enabled) => {
    form?.querySelectorAll('fieldset').forEach((fieldset) => { fieldset.disabled = !enabled; });
    form?.querySelectorAll('input,textarea,select,button').forEach((control) => { control.disabled = !enabled; });
  };

  if ($('config-status')) {
    setStatus('config-status', validConfig ? 'Supabase 公開設定已載入；目前只用於登入預覽，未啟用資料提交。' : '尚未設定公開 Supabase URL / anon key；登入與提交功能已停用。', validConfig ? 'success' : 'warn');
  }
  if (!client) {
    if ($('login-button')) $('login-button').disabled = true;
    setFormEnabled(false);
    return;
  }

  const login = async () => {
    setStatus('auth-status', '正在前往 Google 登入…');
    try {
      const result = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: currentUrl() } });
      if (result.error) setStatus('auth-status', '登入服務目前無法使用，請稍後再試。', 'error');
    } catch (_) { setStatus('auth-status', '登入服務目前無法使用，請稍後再試。', 'error'); }
  };
  const logout = async () => {
    try {
      const result = await client.auth.signOut();
      if (result.error) setStatus('auth-status', '登出失敗，請稍後再試。', 'error');
    } catch (_) { setStatus('auth-status', '登出失敗，請稍後再試。', 'error'); }
  };
  const updateAuth = (next) => {
    session = next;
    const user = session?.user;
    if ($('login-button')) $('login-button').hidden = Boolean(user);
    if ($('logout-button')) $('logout-button').hidden = !user;
    if (!user) {
      $('form-guard').hidden = false;
      $('form-guard').textContent = '登入後可預覽欄位；目前尚未開放填寫或送件。';
      $('creator-form-panel').hidden = true;
      setStatus('auth-status', '尚未登入；Google OAuth 仍在測試模式。', 'warn');
      setFormEnabled(false);
      return;
    }
    $('form-guard').hidden = false;
    $('creator-form-panel').hidden = false;
    if (!COLLECTION_ENABLED) {
      $('form-guard').textContent = '已登入測試帳號，可檢視欄位預覽；收件功能尚未啟用，控制項維持鎖定。';
      setStatus('auth-status', '測試登入成功；目前只顯示欄位預覽，不建立投稿或上傳檔案。', 'warn');
      setFormEnabled(false);
      return;
    }
    $('form-guard').hidden = true;
    setStatus('auth-status', '已登入，可填寫創作者申請。', 'success');
    setFormEnabled(true);
  };

  const updateMotivationCount = () => {
    const total = countedTextFields.reduce((sum, id) => sum + codepoints($(id)?.value), 0);
    const el = $('motivation-count');
    if (el) {
      el.textContent = `${total} / 300–600`;
      el.className = total >= 300 && total <= 600 ? 'count-ok' : 'count-bad';
    }
    return total;
  };
  textFields.forEach((id) => $(id)?.addEventListener('input', updateMotivationCount));
  $('route_type')?.addEventListener('change', () => {
    const custom = $('route_type').value === 'custom';
    $('custom-route-field').hidden = !custom;
    $('custom_route').required = custom;
    if (!custom) $('custom_route').value = '';
  });
  $('video')?.addEventListener('change', () => { $('video-name').textContent = $('video').files[0]?.name || '尚未選擇檔案'; });
  $('photos')?.addEventListener('change', () => {
    const files = Array.from($('photos').files || []);
    $('photo-count').textContent = files.length ? `已選擇 ${files.length} 張；每張都需填寫說明與地點` : '尚未選擇檔案';
    $('photo-meta').replaceChildren(...files.map((file, index) => {
      const row = document.createElement('div'); row.className = 'photo-row';
      const label = document.createElement('span'); label.className = 'photo-label'; label.textContent = `${index + 1}. ${file.name}`;
      const caption = document.createElement('input'); caption.id = `caption_${index}`; caption.name = `caption_${index}`; caption.maxLength = 300; caption.required = true; caption.placeholder = '照片說明';
      const location = document.createElement('input'); location.id = `location_${index}`; location.name = `location_${index}`; location.maxLength = 180; location.required = true; location.placeholder = '拍攝地點';
      row.append(label, caption, location);
      return row;
    }));
  });

  const validateFile = (file, kind) => {
    if (!file || !file.size) return '檔案不存在或為空檔。';
    const ext = extension(file.name);
    if (kind === 'video' && (!['mp4', 'mov'].includes(ext) || !['video/mp4', 'video/quicktime'].includes(file.type))) return '影片僅支援 MP4/QuickTime（.mp4/.mov）；檔案類型須與瀏覽器回報 MIME 相符。前端不驗證 codec。';
    if (kind === 'photo' && (!['jpg', 'jpeg', 'png'].includes(ext) || !['image/jpeg', 'image/png'].includes(file.type))) return '照片僅支援 JPEG/PNG（.jpg/.jpeg/.png），不支援 HEIC。';
    const limit = kind === 'video' ? MAX_VIDEO : MAX_PHOTO;
    return file.size > limit ? `${kind === 'video' ? '影片' : '照片'}超過上限 ${kind === 'video' ? '25' : '10'} MiB（目前 ${sizeMiB(file.size)}）。` : '';
  };
  const validHttpsUrls = (raw) => raw.split(/\n|,/).map((item) => item.trim()).filter(Boolean);
  const validDate = (raw) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw || '');
    if (!match) return false;
    const [, year, month, day] = match.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!COLLECTION_ENABLED) {
      setStatus('submit-status', '收件尚未開放；目前不會建立資料或上傳檔案。', 'warn');
      return;
    }
    if (terminalSubmission) { setStatus('submit-status', '這筆申請已進入處理，請勿重複提交；依畫面提示聯絡管理員。', 'warn'); return; }
    if (!session?.user) { setStatus('submit-status', '請先使用核准的 Google 測試帳號登入。', 'warn'); return; }

    const submitButton = form.querySelector('button[type=submit]');
    const video = $('video').files[0];
    const photos = Array.from($('photos').files || []);
    const routeValues = Array.from(form.querySelectorAll('input[name=routes]:checked')).map((item) => item.value);
    const motivationTotal = updateMotivationCount();
    const socialLinks = validHttpsUrls(value('social_links'));
    const portfolioUrl = value('portfolio_url');
    if (!form.checkValidity()) { form.reportValidity(); setStatus('submit-status', '請完成所有必要欄位與四項分開的權利／安全確認。', 'warn'); return; }
    if (routeValues.length < 1 || routeValues.length > 3 || routeValues.some((route) => !officialThemes.includes(route))) { setStatus('submit-status', '請選擇 1–3 個官方主題：景觀、生態、科技、美食、原民或太極。', 'warn'); return; }
    if (motivationTotal < 300 || motivationTotal > 600) { setStatus('submit-status', '夢想、想做的事、選路理由三欄合計需為 300–600 個 Unicode 字元。', 'warn'); return; }
    if (!value('story_plan') || !value('sharing_plan')) { setStatus('submit-status', '請完整填寫故事主題與分享方式。', 'warn'); return; }
    if (portfolioUrl && !/^https:\/\/[^\s]+$/i.test(portfolioUrl)) { setStatus('submit-status', '作品集連結必須使用 HTTPS。', 'warn'); return; }
    if (socialLinks.length > 5 || socialLinks.some((url) => !/^https:\/\/[^\s]+$/i.test(url))) { setStatus('submit-status', '社群連結最多 5 個，且每個都必須是 HTTPS URL。', 'warn'); return; }
    if (!validDate($('schedule_start').value) || !validDate($('schedule_end').value) || $('schedule_end').value < $('schedule_start').value) { setStatus('submit-status', '請填寫有效日期，且結束日期不可早於出發日期。', 'warn'); return; }
    if ($('route_type').value === 'custom' && !value('custom_route')) { setStatus('submit-status', '請說明自訂路線。', 'warn'); return; }
    if (!value('video_caption') || !value('video_location')) { setStatus('submit-status', '請填寫影片說明與拍攝地點。', 'warn'); return; }
    if (!video || photos.length < 3 || photos.length > 5) { setStatus('submit-status', '請上傳 1 支影片與 3–5 張照片。', 'warn'); return; }
    const videoError = validateFile(video, 'video');
    const photoError = photos.map((file) => validateFile(file, 'photo')).find(Boolean);
    if (videoError || photoError) { setStatus('submit-status', videoError || photoError, 'warn'); return; }
    const body = textFields.map((id) => `${id}: ${value(id)}`).join('\n\n');
    if (codepoints(body) > 20000) { setStatus('submit-status', '文字總長度超過目前資料庫上限 20,000 字元；請縮短故事規劃或分享計畫。', 'warn'); return; }

    terminalSubmission = true;
    setFormEnabled(false);
    if (submitButton) submitButton.disabled = true;
    setStatus('submit-status', '正在建立私有申請…');
    const payload = {
      owner_id: session.user.id,
      type: 'creator',
      title: value('title'),
      body,
      display_name: value('display_name'),
      route_theme: routeValues[0],
      travel_mode: value('travel_mode'),
      consent_public: $('publication_scope').value === 'approved',
      contact_email: value('contact_email'),
      portfolio_url: portfolioUrl || null,
      social_links: socialLinks,
      routes: routeValues,
      route_type: $('route_type').value,
      custom_route: $('route_type').value === 'custom' ? value('custom_route') : null,
      schedule_start: $('schedule_start').value,
      schedule_end: $('schedule_end').value,
      sponsor_requested: $('sponsor_requested').checked,
      dream: value('dream'),
      most_want: value('most_want'),
      route_reason: value('route_reason'),
      story_plan: value('story_plan'),
      sharing_plan: value('sharing_plan'),
      consent_originality: form.elements.consent_originality.checked,
      consent_rights: form.elements.consent_rights.checked,
      consent_safety: form.elements.consent_safety.checked,
      consent_privacy: form.elements.consent_privacy.checked,
      publication_scope: $('publication_scope').value
    };
    try {
      const created = await client.from('submissions').insert(payload).select('id').single();
      if (created.error || !created.data?.id) { setFormEnabled(true); terminalSubmission = false; setStatus('submit-status', '申請建立失敗，尚未上傳檔案；請稍後再試。', 'error'); return; }
      const submissionId = created.data.id;
      const files = [
        { file: video, kind: 'video', caption: value('video_caption'), location: value('video_location') },
        ...photos.map((file, index) => ({ file, kind: 'photo', caption: value(`caption_${index}`), location: value(`location_${index}`) }))
      ];
      for (let index = 0; index < files.length; index += 1) {
        const item = files[index];
        const path = `${session.user.id}/${submissionId}/${safeName(item.file.name)}`;
        setStatus('submit-status', `正在上傳作品 ${index + 1}/${files.length}…`);
        const upload = await client.storage.from('evidence').upload(path, item.file, { upsert: false, contentType: item.file.type });
        if (upload.error) { setStatus('submit-status', `申請已建立，但第 ${index + 1} 個作品上傳失敗。請勿重複提交並聯絡管理員。`, 'error'); return; }
        const meta = await client.from('evidence').insert({ submission_id: submissionId, owner_id: session.user.id, storage_path: path, filename: item.file.name, mime_type: item.file.type, size_bytes: item.file.size, media_kind: item.kind, caption: item.caption, location: item.location });
        if (meta.error) { setStatus('submit-status', `第 ${index + 1} 個作品已存入私有儲存，但 evidence 記錄失敗；請勿重複提交並聯絡管理員。`, 'error'); return; }
      }
      setStatus('submit-status', '作品已全部上傳，正在送出人工審核佇列…');
      const finalized = await client.rpc('finalize_creator_submission', { p_id: submissionId });
      if (finalized.error) { setStatus('submit-status', '作品與 evidence 已記錄，但送交審核失敗；請勿重複提交並聯絡管理員。', 'error'); return; }
      setStatus('submit-status', '申請已完成收件，目前仍為私有、待人工審核，不會自動公開。', 'success');
    } catch (_) {
      setStatus('submit-status', '提交過程發生網路或服務錯誤；狀態可能已部分建立，請勿重複提交並聯絡管理員。', 'error');
    }
  };

  $('login-button')?.addEventListener('click', login);
  $('logout-button')?.addEventListener('click', logout);
  form?.addEventListener('submit', submit);
  updateMotivationCount();
  client.auth.getSession().then(({ data, error }) => {
    if (error) setStatus('auth-status', '無法確認登入狀態，請重新整理後再試。', 'error');
    else updateAuth(data.session);
  }).catch(() => setStatus('auth-status', '無法確認登入狀態，請重新整理後再試。', 'error'));
  client.auth.onAuthStateChange((_event, next) => updateAuth(next));
})();
