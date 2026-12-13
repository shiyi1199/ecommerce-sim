// 前端调用面对后端的连通性自检：node scripts/smoke.mjs [baseUrl]
const BASE = process.argv[2] || 'http://127.0.0.1:3000';

async function call(path, opts = {}, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + '/api' + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  const ok = res.ok && json && json.success !== false;
  return { ok, status: res.status, data: json && json.data, err: json && json.error };
}

async function login(username, password) {
  const r = await call('/auth/login', { method: 'POST', body: { username, password } });
  if (!r.ok) throw new Error(username + ' 登录失败: ' + (r.err && r.err.message));
  return r.data.token;
}

const out = [];
function rec(role, path, r, note = '') {
  out.push({ role, path, ok: r.ok, status: r.status, note: note || (r.err && r.err.message) || '' });
}

const buyer = await login('buyer1', 'buyer123');
const merchant = await login('merchant1', 'merchant123');
const admin = await login('admin', 'admin123');

// 买家端
for (const [p, o] of [
  ['/products?page=1&limit=20'],
  ['/categories'],
  ['/cart'],
  ['/addresses'],
  ['/orders'],
  ['/finance/balance'],
  ['/finance/transactions'],
]) rec('buyer', p, await call(p, o, buyer));

const firstProduct = (await call('/products?page=1&limit=1', {}, buyer)).data;
const pid = firstProduct && firstProduct.items && firstProduct.items[0] && firstProduct.items[0].id;
if (pid) {
  const detail = await call('/products/' + pid, {}, buyer);
  rec('buyer', '/products/:id', detail);
  rec('buyer', '/reviews?productId', await call('/reviews?productId=' + pid, {}, buyer));
}
const addr = (await call('/addresses', {}, buyer)).data;
let addrId = addr && ((addr.items && addr.items[0]) || (addr.addresses && addr.addresses[0]))?.id;
if (!addrId) {
  const created = await call('/addresses', { method: 'POST', body: { name: '自检收货人', phone: '13800000000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文三路 1 号', isDefault: true } }, buyer);
  addrId = created.id || (created.items && created.items[0] && created.items[0].id);
}
rec('buyer', '/addresses/:id/default (PUT)', await call('/addresses/' + (addrId || 'none') + '/default', { method: 'PUT' }, buyer));

// 商家端
for (const p of [
  '/shops/my',
  '/products/my',
  '/orders/merchant',
  '/statistics/dashboard',
  '/statistics/sales',
  '/statistics/products/ranking',
  '/promotions?shopId=&page=1&limit=20',
  '/advertisements?page=1&limit=20',
  '/simulate/state?days=14',
  '/simulate/week',
]) rec('merchant', p, await call(p, {}, merchant));

// 沙盘推进（推 1 天，验证写接口）
rec('merchant', '/simulate/tick', await call('/simulate/tick', { method: 'POST', body: { days: 1 } }, merchant));
// 教师端一键推进（仅校验权限：商家应被拒，管理员应通过）
const ctDenied = await call('/simulate/class-tick', { method: 'POST', body: { days: 1 } }, merchant);
rec('merchant', '/simulate/class-tick (应 403)', { ok: ctDenied.status === 403, status: ctDenied.status }, ctDenied.status === 403 ? '按预期拒绝' : '未拒绝，权限有漏洞');

// 平台端
for (const p of ['/admin/shops', '/admin/users', '/admin/statistics']) rec('admin', p, await call(p, {}, admin));

const bad = out.filter((x) => !x.ok);
console.log('总计 ' + out.length + ' 项，失败 ' + bad.length + ' 项');
for (const x of out) console.log((x.ok ? 'OK   ' : 'FAIL ') + x.role.padEnd(8) + x.path.padEnd(36) + x.status + ' ' + x.note);
if (bad.length) process.exitCode = 1;

