(() => {
  'use strict';
  const page = document.body.dataset.page;
  const cfg = window.SUPABASE_CONFIG || {};
  const validConfig = Boolean(cfg.url && cfg.anonKey && /^https:\/\//.test(cfg.url) && !/YOUR_PROJECT|YOUR_PUBLIC|YOUR_ANON|YOUR_KEY/.test(String(cfg.url) + String(cfg.anonKey)));
  const safeError = (error, fallback) => { console.error(fallback, error); return fallback; };
  const allowedFileTypes = new Set(['image/jpeg','image/png','image/webp','image/gif','application/pdf','video/mp4','video/webm','video/quicktime']);
  const maxFileBytes = 25 * 1024 * 1024;
  const maxFiles = 10;
  const client = validConfig && window.supabase ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;
  const $ = (id) => document.getElementById(id);
  const setStatus = (id, message, type = '') => { const el = $(id); if (!el) return; el.textContent = message; el.className = `status ${type}`; el.hidden = !message; };
  const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const dateText = (v) => v ? new Date(v).toLocaleString('zh-TW', {dateStyle:'medium', timeStyle:'short'}) : '—';
  const statusText = {pending:'待審核', needs_info:'需要補件', approved:'已通過', rejected:'已退件'};
  const statusBadge = (v) => `<span class="badge ${esc(v)}">${esc(statusText[v] || v || '未知')}</span>`;
  const currentUrl = () => { const url = new URL(window.location.href); url.hash = ''; return url.href; };

  if ($('config-status')) {
    setStatus('config-status', validConfig ? 'Supabase 公開設定已載入；功能將依登入與 RLS 權限運作。' : '尚未設定公開 Supabase URL / anon（或 publishable）key；登入、投稿、審核與文件功能已停用。請參照專案根目錄的 config.js.example 設定公開值。', validConfig ? 'success' : 'warn');
  }
  if (!client) {
    if ($('auth-status')) setStatus('auth-status', '尚未設定 Supabase，無法登入。', 'warn');
    ['login-button','logout-button','refresh-button'].forEach(id => { if ($(id)) $(id).disabled = true; });
    $('submission-form')?.querySelectorAll('input,textarea,select,button').forEach((el) => { el.disabled = true; });
    return;
  }

  let session = null;
  const login = async () => {
    setStatus('auth-status', '正在前往 Google 登入…');
    const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: currentUrl() } });
    if (error) setStatus('auth-status', safeError(error, '登入服務目前無法使用，請稍後再試。'), 'error');
  };
  const logout = async () => { const { error } = await client.auth.signOut(); if (error) setStatus('auth-status', safeError(error, '登出服務目前無法使用，請稍後再試。'), 'error'); };
  const updateAuthUI = async (next) => {
    session = next;
    const loggedIn = Boolean(session?.user);
    if ($('login-button')) $('login-button').hidden = loggedIn;
    if ($('logout-button')) $('logout-button').hidden = !loggedIn;
    if ($('submission-form')) $('submission-form').querySelectorAll('input,textarea,select,button').forEach((e) => { e.disabled = !loggedIn; });
    if ($('auth-status')) setStatus('auth-status', loggedIn ? '已登入，可投稿並查看自己的審核狀態。' : '尚未登入；請使用 Google 登入後投稿。', loggedIn ? 'success' : 'warn');
    if (page === 'member') loggedIn ? loadMine() : renderMineMessage('登入後查看你的審核狀態。');
    if (page === 'admin') loggedIn ? verifyAdmin() : denyAdmin('請先登入，系統才會檢查管理員權限。');
  };

  async function loadMine() {
    const box = $('my-submissions'); if (!box) return;
    box.innerHTML = '<div class="muted">載入中…</div>';
    const { data, error } = await client.from('submissions').select('id,type,title,body,display_name,route_theme,region,travel_mode,trip_date,consent_public,review_status,review_note,published,created_at,updated_at').eq('owner_id', session.user.id).order('created_at', {ascending:false});
    if (error) { renderMineMessage('無法載入投稿，請稍後再試。', 'error'); console.error('member submissions load failed', error); return; }
    if (!data?.length) { renderMineMessage('目前沒有投稿。提交後，這裡會顯示審核狀態。'); return; }
    box.innerHTML = data.map((s) => `<article class="submission"><div class="submission-head"><div><p class="submission-title">${esc(s.title)}</p><div class="meta">${s.type === 'story' ? '故事' : '路線'} ・ ${dateText(s.created_at)}</div></div>${statusBadge(s.review_status)}</div><p class="hint">${esc((s.body || '').slice(0, 180))}${(s.body || '').length > 180 ? '…' : ''}</p>${s.review_note ? `<div class="status ${s.review_status === 'rejected' ? 'error' : 'warn'}">審核備註：${esc(s.review_note)}</div>` : ''}<div class="meta">公開設定：${s.consent_public ? '同意公開（仍須審核通過並發布）' : '不公開'} ・ ${s.published ? '已發布' : '未發布'}</div></article>`).join('');
  }
  function renderMineMessage(text, type = '') { if ($('my-submissions')) $('my-submissions').innerHTML = `<div class="status ${type}">${esc(text)}</div>`; }

  async function submitForm(event) {
    event.preventDefault();
    if (!session?.user) { setStatus('submit-status', '請先登入再投稿。', 'warn'); return; }
    const form = event.currentTarget, fd = new FormData(form), submit = form.querySelector('button[type=submit]');
    const files = Array.from($('evidence')?.files || []);
    const invalidFile = files.find((file) => !allowedFileTypes.has(file.type) || file.size > maxFileBytes || !file.size);
    if (files.length > maxFiles) { setStatus('submit-status', `最多只能選擇 ${maxFiles} 個文件。`, 'warn'); return; }
    if (invalidFile) { setStatus('submit-status', '文件格式或大小不符合限制（支援常見圖片、PDF、MP4/WebM/MOV，單檔上限 25 MB）。', 'warn'); return; }
    submit.disabled = true; setStatus('submit-status', '正在建立投稿…');
    const payload = { owner_id: session.user.id, type: fd.get('type'), title: fd.get('title')?.trim(), body: fd.get('body')?.trim(), display_name: fd.get('display_name')?.trim() || null, route_theme: fd.get('route_theme')?.trim() || null, region: fd.get('region')?.trim() || null, travel_mode: fd.get('travel_mode')?.trim() || null, trip_date: fd.get('trip_date') || null, consent_public: fd.get('consent_public') === 'on', review_status:'pending', published:false };
    if (!payload.title || !payload.body) { setStatus('submit-status', '請填寫標題與內容。', 'warn'); submit.disabled = false; return; }
    const { data: created, error: createError } = await client.from('submissions').insert(payload).select('id').single();
    if (createError || !created) { setStatus('submit-status', '投稿建立失敗，未上傳文件。請稍後再試。', 'error'); console.error('submission insert failed', createError); submit.disabled = false; return; }
    const submissionId = created.id; let uploaded = 0;
    for (const file of files) {
      // The migration caps the random-name component at 181 characters.
      // Keep the client-side path within that contract even for long filenames.
      const safeOriginalName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140) || 'evidence';
      const safeName = `${crypto.randomUUID ? crypto.randomUUID() : Date.now()}-${safeOriginalName}`;
      const path = `${session.user.id}/${submissionId}/${safeName}`;
      setStatus('submit-status', `正在上傳文件（${uploaded + 1}/${files.length}）…`);
      const upload = await client.storage.from('evidence').upload(path, file, {upsert:false, contentType:file.type || 'application/octet-stream'});
      if (upload.error) { setStatus('submit-status', `投稿已建立，但第 ${uploaded + 1} 個文件上傳失敗；系統未宣稱全部成功，請聯絡管理者。`, 'error'); console.error('evidence upload failed', upload.error); submit.disabled = false; await loadMine(); return; }
      const meta = await client.from('evidence').insert({submission_id:submissionId, owner_id:session.user.id, storage_path:path, filename:file.name, mime_type:file.type || null, size_bytes:file.size});
      if (meta.error) { setStatus('submit-status', '文件已上傳，但 metadata 寫入失敗，請聯絡管理者處理。', 'error'); console.error('evidence metadata insert failed', meta.error); submit.disabled = false; await loadMine(); return; }
      uploaded++;
    }
    setStatus('submit-status', `投稿已建立${files.length ? `，${uploaded} 個文件已完成上傳` : ''}，目前狀態為待審核。`, 'success'); form.reset(); submit.disabled = false; await loadMine();
  }

  async function verifyAdmin() {
    const { data, error } = await client.rpc('is_admin');
    if (error || data !== true) { if (error) console.error('admin verification failed', error); denyAdmin(error ? '目前無法確認管理員權限，請稍後再試。' : '目前帳號沒有管理員權限。'); return; }
    $('admin-console').hidden = false; setStatus('admin-status', '管理員權限已確認。'); loadAdminSubmissions();
  }
  function denyAdmin(message) { if ($('admin-console')) $('admin-console').hidden = true; setStatus('auth-status', message, 'error'); }
  async function loadAdminSubmissions() {
    const box = $('admin-submissions'); if (!box) return; box.innerHTML = '<div class="muted">載入中…</div>';
    const filter = $('status-filter')?.value || 'all'; let query = client.from('submissions').select('id,type,title,body,display_name,route_theme,region,travel_mode,trip_date,consent_public,review_status,review_note,published,created_at,updated_at').order('created_at',{ascending:false}); if (filter !== 'all') query = query.eq('review_status', filter);
    const { data, error } = await query; if (error) { setStatus('admin-status', '投稿載入失敗，請稍後再試。', 'error'); console.error('admin submissions load failed', error); return; }
    if (!data?.length) { box.innerHTML = '<div class="status">沒有符合條件的投稿。</div>'; return; }
    box.innerHTML = data.map(adminCard).join('');
    for (const s of data) { const ev = await client.from('evidence').select('id,submission_id,storage_path,filename,mime_type,size_bytes,created_at').eq('submission_id', s.id).order('created_at'); renderEvidence(s.id, ev.data || [], ev.error); }
    box.querySelectorAll('[data-review]').forEach((form) => form.addEventListener('submit', review));
    box.querySelectorAll('[data-sign]').forEach((button) => button.addEventListener('click', signEvidence));
  }
  function adminCard(s) { return `<article class="submission"><div class="submission-head"><div><p class="submission-title">${esc(s.title)}</p><div class="meta">${s.type === 'story' ? '故事' : '路線'} ・ ${dateText(s.created_at)}</div></div>${statusBadge(s.review_status)}</div><p class="hint">${esc(s.body)}</p><div class="meta">顯示名稱：${esc(s.display_name || '未提供')} ・ 公開同意：${s.consent_public ? '是' : '否'} ・ 發布：${s.published ? '是' : '否'}</div><div class="meta">主題：${esc(s.route_theme || '未提供')} ・ 地區：${esc(s.region || '未提供')} ・ 移動方式：${esc(s.travel_mode || '未提供')} ・ 旅行日期：${esc(s.trip_date || '未提供')}</div><div id="evidence-${esc(s.id)}" class="evidence-list"><span class="muted">文件載入中…</span></div><form class="admin-toolbar" data-review data-id="${esc(s.id)}"><select name="status" aria-label="審核狀態"><option value="pending" ${s.review_status==='pending'?'selected':''}>待審核</option><option value="needs_info" ${s.review_status==='needs_info'?'selected':''}>需要補件</option><option value="approved" ${s.review_status==='approved'?'selected':''}>已通過</option><option value="rejected" ${s.review_status==='rejected'?'selected':''}>已退件</option></select><input name="note" aria-label="審核備註" placeholder="審核備註（選填）" value="${esc(s.review_note || '')}"><label class="check"><input name="publish" type="checkbox" ${s.published?'checked':''}>發布</label><button class="button primary" type="submit">儲存審核</button></form></article>`; }
  function renderEvidence(id, rows, error) { const box = $(`evidence-${id}`); if (!box) return; if (error) { box.innerHTML = '<span class="status error">文件載入失敗，請稍後再試。</span>'; console.error('evidence metadata load failed', error); return; } if (!rows.length) { box.innerHTML = '<span class="muted">沒有佐證文件。</span>'; return; } box.innerHTML = rows.map((e) => `<button class="evidence-item" type="button" data-sign data-path="${esc(e.storage_path)}">${esc(e.filename)}（${Math.round((e.size_bytes || 0)/1024)} KB）</button>`).join(''); }
  async function signEvidence(event) { const b = event.currentTarget; b.disabled = true; const {data,error} = await client.storage.from('evidence').createSignedUrl(b.dataset.path, 300); if (error) { setStatus('admin-status', '無法產生短時文件連結，請稍後再試。', 'error'); console.error('signed URL failed', error); b.disabled=false; return; } window.open(data.signedUrl, '_blank', 'noopener,noreferrer'); b.disabled=false; }
  async function review(event) { event.preventDefault(); const form=event.currentTarget, button=form.querySelector('button'), status=form.status.value, note=form.note.value.trim() || null, publish=form.publish.checked; button.disabled=true; setStatus('admin-status','正在儲存審核…'); const {error}=await client.rpc('review_submission',{p_id:form.dataset.id,p_status:status,p_note:note,p_publish:publish}); if(error){setStatus('admin-status','審核失敗，請稍後再試。','error'); console.error('review failed', error);button.disabled=false;return;} setStatus('admin-status','審核已儲存。','success'); await loadAdminSubmissions(); }

  $('login-button')?.addEventListener('click', login); $('logout-button')?.addEventListener('click', logout); $('submission-form')?.addEventListener('submit', submitForm); $('refresh-button')?.addEventListener('click', loadAdminSubmissions); $('status-filter')?.addEventListener('change', loadAdminSubmissions);
  client.auth.getSession().then(({data}) => updateAuthUI(data.session)); client.auth.onAuthStateChange((_event, next) => updateAuthUI(next));
})();
