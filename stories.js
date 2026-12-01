(() => {
  'use strict';

  const fields = ['id', 'type', 'title', 'body', 'display_name', 'route_theme', 'region', 'travel_mode', 'trip_date', 'created_at'];
  const state = { rows: [], filter: 'all' };
  const grid = document.getElementById('story-grid');
  const status = document.getElementById('board-status');
  const count = document.getElementById('result-count');
  const filterButtons = Array.from(document.querySelectorAll('[data-filter]'));

  const text = (value) => value === null || value === undefined ? '' : String(value).trim();
  const label = (value, fallback) => text(value) || fallback;
  const escapeDate = (value) => {
    const raw = text(value);
    if (!raw) return '';
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? raw : new Intl.DateTimeFormat('zh-Hant-TW', { year: 'numeric', month: 'numeric', day: 'numeric' }).format(date);
  };
  const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };
  const node = (tag, className, content) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  };

  function showStatus(title, message, kind) {
    clear(status);
    status.className = `status${kind ? ` ${kind}` : ''}`;
    status.append(node('strong', '', title));
    status.append(node('span', '', message));
    status.hidden = false;
  }

  function hideStatus() {
    status.hidden = true;
    clear(status);
  }

  function metaItem(name, value) {
    if (!text(value)) return null;
    const item = node('span');
    const strong = node('b', '', name);
    item.append(strong, document.createTextNode(` ${text(value)}`));
    return item;
  }

  function makeCard(row) {
    const type = row.type === 'route' ? 'route' : 'story';
    const card = node('article', `story-card ${type}`);
    const kicker = node('div', 'card-kicker');
    kicker.append(node('span', 'type-pill', type === 'route' ? '路線特色' : '旅人故事'));
    const region = text(row.region) || text(row.route_theme);
    if (region) kicker.append(node('span', '', region));
    card.append(kicker);

    const title = node('h2', '', label(row.title, type === 'route' ? '未命名路線' : '未命名故事'));
    const body = node('p', 'story-body', label(row.body, '這則公開內容尚未提供文字。'));
    card.append(title, body);

    const meta = node('div', 'meta');
    const details = [
      ['分享者', row.display_name],
      ['主題', row.route_theme],
      ['地區', row.region],
      ['方式', row.travel_mode],
      ['日期', escapeDate(row.trip_date)],
      ['發布', escapeDate(row.created_at)]
    ];
    details.forEach(([name, value]) => { const item = metaItem(name, value); if (item) meta.append(item); });
    if (meta.childNodes.length) card.append(meta);
    return card;
  }

  function render() {
    clear(grid);
    const visible = state.filter === 'all' ? state.rows : state.rows.filter((row) => row.type === state.filter);
    count.textContent = `顯示 ${visible.length} 則`;
    if (!state.rows.length) return;
    if (!visible.length) {
      const empty = node('div', 'status empty');
      empty.append(node('strong', '', '這個分類目前沒有公開內容'), node('span', '', '請切換其他分類，或稍後再回來看看。'));
      grid.append(empty);
      return;
    }
    visible.forEach((row) => grid.append(makeCard(row)));
  }

  function setFilter(filter) {
    state.filter = filter;
    filterButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.filter === filter)));
    render();
  }

  async function loadStories() {
    const config = window.SUPABASE_CONFIG;
    const url = text(config?.url);
    const anonKey = text(config?.anonKey);
    const validConfig = Boolean(url && anonKey && /^https:\/\//.test(url) && !/YOUR_PROJECT|YOUR_PUBLIC|YOUR_ANON|YOUR_KEY/.test(`${url}${anonKey}`));
    if (!validConfig) {
      showStatus('尚未連接故事資料庫', '請在 site/config.js 設定 window.SUPABASE_CONFIG={url, anonKey} 後，才能讀取已授權公開內容。', 'error');
      count.textContent = '尚未連接';
      return;
    }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      showStatus('無法載入資料服務', 'Supabase browser SDK 尚未載入；請確認網路連線或 CDN 設定。', 'error');
      return;
    }
    try {
      const client = window.supabase.createClient(url, anonKey);
      const result = await client.rpc('public_stories');
      if (result.error) throw result.error;
      const payload = Array.isArray(result.data) ? result.data : (result.data && Array.isArray(result.data.data) ? result.data.data : []);
      state.rows = payload.filter((row) => row && (row.type === 'route' || row.type === 'story')).map((row) => {
        const clean = {};
        fields.forEach((field) => { clean[field] = row[field]; });
        return clean;
      }).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      hideStatus();
      if (!state.rows.length) showStatus('目前還沒有公開故事', '通過授權的路線特色與旅人故事，會在這裡出現。', 'empty');
      render();
    } catch (error) {
      console.error('public_stories RPC failed', error);
      showStatus('故事資料暫時無法載入', '目前無法取得已授權公開內容，請稍後再試。', 'error');
      count.textContent = '讀取失敗';
    }
  }

  filterButtons.forEach((button) => button.addEventListener('click', () => setFilter(button.dataset.filter)));
  loadStories();
})();
