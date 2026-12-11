/* 云集电商沙盘 · 接口客户端 */
(function () {
  const API = (location.protocol === 'file:' || !location.port || location.port === '5500')
    ? 'http://localhost:3000/api'
    : '/api';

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
    return json ? json.data : null;
  }

  window.Api = { req, token, setAuth, user, base: API };
})();
