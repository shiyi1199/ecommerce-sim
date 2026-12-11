/* 云集电商沙盘 · 接口客户端 */
(function () {
  /* 接口基址：由后端托管（同源 3000）走相对 /api；静态预览或其他端口回落到后端地址。
     可在页面里用 window.API_BASE 覆盖，例如 window.API_BASE = 'http://10.0.0.5:3000/api' */
  const API = window.API_BASE || (location.port === '3000' && location.protocol !== 'file:'
    ? '/api'
    : 'http://localhost:3000/api');

  function token() {
    return localStorage.getItem('yj_token') || '';
  }
  function setAuth(t, u) {
    if (t) localStorage.setItem('yj_token', t); else localStorage.removeItem('yj_token');
    if (u) localStorage.setItem('yj_user', JSON.stringify(u)); else localStorage.removeItem('yj_user');
  }
  function user() {
    try { return JSON.parse(localStorage.getItem('yj_user') || 'null'); } catch (e) { return null; }
  }

  async function req(path, options) {
    const opt = options || {};
    const headers = { 'Content-Type': 'application/json' };
    if (token()) headers.Authorization = 'Bearer ' + token();
    const res = await fetch(API + path, {
      method: opt.method || 'GET',
      headers,
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch (e) { /* 空响应 */ }
    if (!res.ok || (json && json.success === false)) {
      const err = new Error((json && json.error && json.error.message) || ('请求失败 ' + res.status));
      err.code = json && json.error && json.error.code;
      err.status = res.status;
      throw err;
    }
    return normalize(json ? json.data : null);
  }

  // 列表响应容错：契约里分页既可能用 items，也可能用 products/shops/orders 等具名数组
  var LIST_KEYS = ['items', 'products', 'shops', 'orders', 'categories', 'reviews', 'transactions', 'promotions', 'advertisements', 'users', 'addresses', 'skus', 'list', 'rows'];
  function normalize(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data;
    for (var i = 0; i < LIST_KEYS.length; i++) {
      var k = LIST_KEYS[i];
      if (Array.isArray(data[k])) { data.items = data[k]; break; }
    }
    if (!data.total && typeof data.count === 'number') data.total = data.count;
    upStatus(data);
    return data;
  }

  // 状态枚举大小写容错：契约文档写小写、后端实现用大写，统一转大写比较
  function upStatus(v) {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(upStatus); return; }
    if (typeof v.status === 'string') v.status = v.status.toUpperCase();
    ['items', 'order', 'shop', 'product', 'user', 'data'].forEach(function (k) {
      if (v[k]) upStatus(v[k]);
    });
  }

  // 取数组：兼容 data 是数组、data.items、或具名数组
  async function list(path, options) {
    var d = await req(path, options);
    if (Array.isArray(d)) return d;
    if (d && Array.isArray(d.items)) return d.items;
    return [];
  }

  window.Api = { req, list, token, setAuth, user, base: API };
})();
