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
  const textValue = (v, fallback = '未提供') => esc(v || fallback);
  const listValue = (v) => Array.isArray(v) && v.length ? v.map(esc).join('、') : '未提供';
  const creatorFields = (s) => `<div class="creator-review-grid">
    <div><span class="review-label">聯絡 Email</span><strong>${textValue(s.contact_email)}</strong></div>
    <div><span class="review-label">作品集</span>${s.portfolio_url ? `<a class="review-link" href="${esc(s.portfolio_url)}" target="_blank" rel="noopener noreferrer">開啟 https 連結</a>` : '<strong>未提供</strong>'}</div>
    <div><span class="review-label">社群連結</span><strong>${listValue(s.social_links)}</strong></div>
    <div><span class="review-label">申請路線</span><strong>${listValue(s.routes)}</strong></div>
    <div><span class="review-label">路線類型</span><strong>${textValue(s.route_type)}</strong></div>
    <div><span class="review-label">自訂路線</span><strong>${textValue(s.custom_route)}</strong></div>
    <div><span class="review-label">預計期間</span><strong>${textValue(s.schedule_start)} 至 ${textValue(s.schedule_end)}</strong></div>
    <div><span class="review-label">贊助裝備</span><strong>${s.sponsor_requested ? '申請' : '不申請'}</strong></div>
    <div class="review-wide"><span class="review-label">夢想</span><p>${textValue(s.dream)}</p></div>
    <div class="review-wide"><span class="review-label">最想完成的事</span><p>${textValue(s.most_want)}</p></div>
    <div class="review-wide"><span class="review-label">選擇路線原因</span><p>${textValue(s.route_reason)}</p></div>
    <div class="review-wide"><span class="review-label">故事企劃</span><p>${textValue(s.story_plan)}</p></div>
    <div class="review-wide"><span class="review-label">分享計畫</span><p>${textValue(s.sharing_plan)}</p></div>
    <div class="review-wide"><span class="review-label">同意與發布範圍</span><strong>原創 ${s.consent_originality ? '是' : '否'} ・ 權利 ${s.consent_rights ? '是' : '否'} ・ 安全 ${s.consent_safety ? '是' : '否'} ・ 隱私 ${s.consent_privacy ? '是' : '否'} ・ ${textValue(s.publication_scope)}</strong></div>
  </div>`;

  if ($('config-status')) setStatus('config-status', validConfig ? 'Supabase 公開設定已載入；功能將依登入與 RLS 權限運作。' : '尚未設定公開 Supabase URL / anon（或 publishable）key；登入、投稿、審核與文件功能已停用。請參照專案根目錄的 config.js.example 設定公開值。', validConfig ? 'success' : 'warn');
  if (!client) {
    if ($('auth-status')) setStatus('auth-status', '尚未設定 Supabase，無法登入。', 'warn');
    ['login-button','logout-button','refresh-button'].forEach(id => { if ($(id)) $(id).disabled = true; });
    $('submission-form')?.querySelectorAll('input,textarea,select,button').forEach((el) => { el.disabled = true; });
    return;
  }

  let session = null;
  const login = async () => { setStatus('auth-status', '正在前往 Google 登入…'); const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: currentUrl() } }); if (error) setStatus('auth-status', safeError(error, '登入服務目前無法使用，請稍後再試。'), 'error'); };
  const logout = async () => { const { error } = await client.auth.signOut(); if (error) setStatus('auth-status', safeError(error, '登出服務目前無法使用，請稍後再試。'), 'error'); };
  const updateAuthUI = async (next) => {
    session = next; const loggedIn = Boolean(session?.user);
    if ($('login-button')) $('login-button').hidden = loggedIn;
    if ($('logout-button')) $('logout-button').hidden = !loggedIn;
    if ($('submission-form')) $('submission-form').querySelectorAll('input,textarea,select,button').forEach((e) => { e.disabled = !loggedIn; });
    if ($('auth-status')) setStatus('auth-status', loggedIn ? '已登入，可投稿並查看自己的審核狀態。' : '尚未登入；請使用 Google 登入後投稿。', loggedIn ? 'success' : 'warn');
    if (page === 'member') loggedIn ? loadMine() : renderMineMessage('登入後查看你的審核狀態。');
    if (page === 'admin') loggedIn ? verifyAdmin() : denyAdmin('請先登入，系統才會檢查管理員權限。');
  };
  async function loadMine() {
    const box = $('my-submissions'); if (!box) return; box.innerHTML = '<div class="muted">載入中…</div>';
    const { data, error } = await client.from('submissions').select('id,type,title,body,display_name,route_theme,region,travel_mode,trip_date,consent_public,review_status,review_note,published,created_at,updated_at').eq('owner_id', session.user.id).order('created_at', {ascending:false});
    if (error) { renderMineMessage('無法載入投稿，請稍後再試。', 'error'); console.error('member submissions load failed', error); return; }
    if (!data?.length) { renderMineMessage('目前沒有投稿。提交後，這裡會顯示審核狀態。'); return; }
    box.innerHTML = data.map((s) => `<article class="submission"><div class="submission-head"><div><p class="submission-title">${esc(s.title)}</p><div class="meta">${s.type === 'story' ? '故事' : s.type === 'creator' ? '創作者' : '路線'} ・ ${dateText(s.created_at)}</div></div>${statusBadge(s.review_status)}</div><p class="hint">${esc((s.body || '').slice(0, 180))}${(s.body || '').length > 180 ? '…' : ''}</p>${s.review_note ? `<div class="status ${s.review_status === 'rejected' ? 'error' : 'warn'}">審核備註：${esc(s.review_note)}</div>` : ''}<div class="meta">公開設定：${s.consent_public ? '同意公開（仍須審核通過並發布）' : '不公開'} ・ ${s.published ? '已發布' : '未發布'}</div></article>`).join('');
  }
  function renderMineMessage(text, type = '') { if ($('my-submissions')) $('my-submissions').innerHTML = `<div class="status ${type}">${esc(text)}</div>`; }
  async function submitForm(event) {
    event.preventDefault(); if (!session?.user) { setStatus('submit-status', '請先登入再投稿。', 'warn'); return; }
    const form = event.currentTarget, fd = new FormData(form), submit = form.querySelector('button[type=submit]');
    const files = Array.from($('evidence')?.files || []); const invalidFile = files.find((file) => !allowedFileTypes.has(file.type) || file.size > maxFileBytes || !file.size);
    if (files.length > maxFiles) { setStatus('submit-status', `最多只能選擇 ${maxFiles} 個文件。`, 'warn'); return; }
    if (invalidFile) { setStatus('submit-status', '文件格式或大小不符合限制（支援常見圖片、PDF、MP4/WebM/MOV，單檔上限 25 MB）。', 'warn'); return; }
    submit.disabled = true; setStatus('submit-status', '正在建立投稿…');
    const payload = { owner_id: session.user.id, type: fd.get('type'), title: fd.get('title')?.trim(), body: fd.get('body')?.trim(), display_name: fd.get('display_name')?.trim() || null, route_theme: fd.get('route_theme')?.trim() || null, region: fd.get('region')?.trim() || null, travel_mode: fd.get('travel_mode')?.trim() || null, trip_date: fd.get('trip_date') || null, consent_public: fd.get('consent_public') === 'on', review_status:'pending', published:false };
    if (!payload.title || !payload.body) { setStatus('submit-status', '請填寫標題與內容。', 'warn'); submit.disabled = false; return; }
    const { data: created, error: createError } = await client.from('submissions').insert(payload).select('id').single();
    if (createError || !created) { setStatus('submit-status', '投稿建立失敗，未上傳文件。請稍後再試。', 'error'); console.error('submission insert failed', createError); submit.disabled = false; return; }
    const submissionId = created.id; let uploaded = 0;
    for (const file of files) { const safeOriginalName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 140) || 'evidence'; const safeName = `${crypto.randomUUID ? crypto.randomUUID() : Date.now()}-${safeOriginalName}`; const path = `${session.user.id}/${submissionId}/${safeName}`; setStatus('submit-status', `正在上傳文件（${uploaded + 1}/${files.length}）…`); const upload = await client.storage.from('evidence').upload(path, file, {upsert:false, contentType:file.type || 'application/octet-stream'}); if (upload.error) { setStatus('submit-status', `投稿已建立，但第 ${uploaded + 1} 個文件上傳失敗；系統未宣稱全部成功，請聯絡管理者。`, 'error'); console.error('evidence upload failed', upload.error); submit.disabled = false; await loadMine(); return; } const meta = await client.from('evidence').insert({submission_id:submissionId, owner_id:session.user.id, storage_path:path, filename:file.name, mime_type:file.type || null, size_bytes:file.size}); if (meta.error) { setStatus('submit-status', '文件已上傳，但 metadata 寫入失敗，請聯絡管理者處理。', 'error'); console.error('evidence metadata insert failed', meta.error); submit.disabled = false; await loadMine(); return; } uploaded++; }
    setStatus('submit-status', `投稿已建立${files.length ? `，${uploaded} 個文件已完成上傳` : ''}，目前狀態為待審核。`, 'success'); form.reset(); submit.disabled = false; await loadMine();
  }
  async function verifyAdmin() { const { data, error } = await client.rpc('is_admin'); if (error || data !== true) { if (error) console.error('admin verification failed', error); denyAdmin(error ? '目前無法確認管理員權限，請稍後再試。' : '目前帳號沒有管理員權限。'); return; } $('admin-console').hidden = false; setStatus('admin-status', '管理員權限已確認。'); loadAdminSubmissions(); }
  function denyAdmin(message) { if ($('admin-console')) $('admin-console').hidden = true; setStatus('auth-status', message, 'error'); }
  async function loadAdminSubmissions() {
    const box = $('admin-submissions'); if (!box) return; box.innerHTML = '<div class="muted">載入中…</div>'; const filter = $('status-filter')?.value || 'all';
    let query = client.from('submissions').select('id,type,title,body,display_name,route_theme,region,travel_mode,trip_date,consent_public,review_status,review_note,published,created_at,updated_at,contact_email,portfolio_url,social_links,routes,route_type,custom_route,schedule_start,schedule_end,sponsor_requested,dream,most_want,route_reason,story_plan,sharing_plan,consent_originality,consent_rights,consent_safety,consent_privacy,publication_scope,creator_ready');
    query = query.order('created_at',{ascending:false}); if (filter !== 'all') query = query.eq('review_status', filter);
    const { data, error } = await query; if (error) { setStatus('admin-status', '投稿載入失敗，請稍後再試。', 'error'); console.error('admin submissions load failed', error); return; }
    if (!data?.length) { box.innerHTML = '<div class="status">沒有符合條件的投稿。</div>'; return; }
    box.innerHTML = data.map(adminCard).join('');
    for (const s of data) { const ev = await client.from('evidence').select('id,submission_id,storage_path,filename,mime_type,size_bytes,media_kind,caption,location,created_at').eq('submission_id', s.id).order('created_at'); renderEvidence(s.id, ev.data || [], ev.error); if (s.type === 'creator') await renderReviewEvents(s.id); }
    box.querySelectorAll('[data-review]').forEach((form) => form.addEventListener('submit', review)); box.querySelectorAll('[data-sign]').forEach((button) => button.addEventListener('click', signEvidence));
  }
  function adminCard(s) {
    const creator = s.type === 'creator';
    return `<article class="submission ${creator ? 'creator-submission' : ''}"><div class="submission-head"><div><p class="submission-title">${esc(s.title)}</p><div class="meta">${creator ? '創作者申請' : s.type === 'story' ? '故事' : '路線'} ・ ${dateText(s.created_at)}${creator ? ` ・ ready=${s.creator_ready ? '是' : '否'}` : ''}</div></div>${statusBadge(s.review_status)}</div><p class="hint">${esc(s.body)}</p><div class="meta">顯示名稱：${textValue(s.display_name)} ・ 公開同意：${s.consent_public ? '是' : '否'} ・ 發布：${s.published ? '是' : '否'}</div><div class="meta">主題：${textValue(s.route_theme)} ・ 地區：${textValue(s.region)} ・ 移動方式：${textValue(s.travel_mode)} ・ 旅行日期：${textValue(s.trip_date)}</div>${creator ? creatorFields(s) : ''}<div class="review-section"><h3>照片／影片與 metadata</h3><div id="evidence-${esc(s.id)}" class="evidence-list"><span class="muted">文件載入中…</span></div></div>${creator ? `<div class="review-section"><h3>審核記錄</h3><div id="events-${esc(s.id)}" class="review-events"><span class="muted">記錄載入中…</span></div></div>` : ''}<form class="admin-toolbar" data-review data-id="${esc(s.id)}" data-type="${esc(s.type)}"><select name="status" aria-label="審核狀態"><option value="pending" ${s.review_status==='pending'?'selected':''}>待審核</option><option value="needs_info" ${s.review_status==='needs_info'?'selected':''}>需要補件</option><option value="approved" ${s.review_status==='approved'?'selected':''}>已通過</option><option value="rejected" ${s.review_status==='rejected'?'selected':''}>已退件</option></select><input name="score" type="number" min="0" max="100" step="1" placeholder="分數 0–100（creator）" aria-label="創作者評分" ${creator ? '' : 'hidden'}><input name="note" aria-label="審核備註" placeholder="審核備註（選填）"><label class="check" ${creator ? 'hidden' : ''}><input name="publish" type="checkbox" ${s.published?'checked':''}>發布</label><button class="button primary" type="submit">儲存審核</button></form></article>`;
  }
  function renderEvidence(id, rows, error) { const box = $(`evidence-${id}`); if (!box) return; if (error) { box.innerHTML = '<span class="status error">文件載入失敗，請稍後再試。</span>'; console.error('evidence metadata load failed', error); return; } if (!rows.length) { box.innerHTML = '<span class="muted">沒有佐證文件。</span>'; return; } box.innerHTML = rows.map((e) => `<div class="evidence-card"><button class="evidence-item" type="button" data-sign data-path="${esc(e.storage_path)}">開啟 ${esc(e.filename)}</button><span class="meta">${esc(e.media_kind || '未分類')} ・ ${esc(e.mime_type || '未知 MIME')} ・ ${Math.round((e.size_bytes || 0)/1024)} KB ・ ${dateText(e.created_at)}</span>${e.caption ? `<span class="meta">說明：${esc(e.caption)}</span>` : ''}${e.location ? `<span class="meta">地點：${esc(e.location)}</span>` : ''}</div>`).join(''); }
  async function renderReviewEvents(id) { const box = $(`events-${id}`); if (!box) return; const {data,error} = await client.from('review_events').select('previous_status,next_status,review_note,published,reviewer_score,created_at').eq('submission_id', id).order('created_at',{ascending:false}); if (error) { box.innerHTML = '<span class="status error">審核記錄載入失敗。</span>'; console.error('review events load failed', error); return; } if (!data?.length) { box.innerHTML = '<span class="muted">尚無審核記錄。</span>'; return; } box.innerHTML = data.map((e) => `<div class="review-event"><strong>${esc(statusText[e.previous_status] || e.previous_status || '—')} → ${esc(statusText[e.next_status] || e.next_status || '—')}</strong><span class="meta">${dateText(e.created_at)} ・ 分數：${e.reviewer_score == null ? '未評分' : esc(e.reviewer_score)} ・ ${e.published ? '發布' : '未發布'}</span>${e.review_note ? `<p>${esc(e.review_note)}</p>` : ''}</div>`).join(''); }
  async function signEvidence(event) { const b = event.currentTarget; b.disabled = true; const {data,error} = await client.storage.from('evidence').createSignedUrl(b.dataset.path, 300); if (error) { setStatus('admin-status', '無法產生短時文件連結，請稍後再試。', 'error'); console.error('signed URL failed', error); b.disabled=false; return; } window.open(data.signedUrl, '_blank', 'noopener,noreferrer'); b.disabled=false; }
  async function review(event) { event.preventDefault(); const form=event.currentTarget, button=form.querySelector('button'), status=form.status.value, note=form.note.value.trim() || null, creator=form.dataset.type === 'creator'; const score = form.score?.value === '' ? null : Number(form.score?.value); if (creator && (score !== null && (!Number.isInteger(score) || score < 0 || score > 100))) { setStatus('admin-status','創作者分數必須是 0–100 的整數。','warn'); return; } button.disabled=true; setStatus('admin-status','正在儲存審核…'); const result = creator ? await client.rpc('review_creator_submission',{p_id:form.dataset.id,p_status:status,p_note:note,p_score:score}) : await client.rpc('review_submission',{p_id:form.dataset.id,p_status:status,p_note:note,p_publish:form.publish.checked}); if(result.error){setStatus('admin-status',creator ? '創作者審核失敗，可能尚未 finalize 或無權限。':'審核失敗，請稍後再試。','error'); console.error('review failed', result.error);button.disabled=false;return;} setStatus('admin-status','審核已儲存。','success'); await loadAdminSubmissions(); }

  $('login-button')?.addEventListener('click', login); $('logout-button')?.addEventListener('click', logout); $('submission-form')?.addEventListener('submit', submitForm); $('refresh-button')?.addEventListener('click', loadAdminSubmissions); $('status-filter')?.addEventListener('change', loadAdminSubmissions);
  client.auth.getSession().then(({data}) => updateAuthUI(data.session)); client.auth.onAuthStateChange((_event, next) => updateAuthUI(next));
})();
