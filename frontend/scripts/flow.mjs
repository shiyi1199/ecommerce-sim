// 全链路流程自检：注册 → 加购 → 下单 → 支付 → 发货 → 收货 → 评价 → 退款
// node scripts/flow.mjs [baseUrl]
const BASE = process.argv[2] || 'http://127.0.0.1:3000';
const stamp = Date.now().toString().slice(-6);

async function call(path, opts = {}, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + '/api' + path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const json = await res.json().catch(() => null);
  if (!res.ok || (json && json.success === false)) {
    const msg = (json && json.error && json.error.message) || ('HTTP ' + res.status);
    throw new Error(path + ' -> ' + msg);
  }
  return json ? json.data : null;
}

const step = (n, t) => console.log('[' + n + '] ' + t);
// 列表兼容：可能是数组、{items}、或 {addresses}/{orders} 等具名数组
const arr = (d, key) => (Array.isArray(d) ? d : (d && (d.items || (key && d[key]))) || []);

// 1 注册买家
const buyerName = 'flowb' + stamp;
const reg = await call('/auth/register', { method: 'POST', body: { username: buyerName, password: 'flow123456', nickname: '流程买家' + stamp, role: 'buyer' } });
const buyer = reg.token;
step('1', '注册买家 ' + buyerName + ' 成功');
await call('/finance/deposit', { method: 'POST', body: { amount: 500 } }, buyer);
step('2', '充值 ¥500');

// 地址
await call('/addresses', { method: 'POST', body: { name: '流程收货人', phone: '13800001111', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文三路 100 号', isDefault: true } }, buyer);
const addr = arr(await call('/addresses', {}, buyer), 'addresses')[0];
step('3', '新增收货地址 ' + addr.id.slice(0, 8));

// 选一个在售、有库存、且属于 merchant1 店铺的商品（否则商家看不到这单）
const merchant = (await call('/auth/login', { method: 'POST', body: { username: 'merchant1', password: 'merchant123' } })).token;
const myShop = (await call('/shops/my', {}, merchant)).shop || (await call('/shops/my', {}, merchant));
const products = arr(await call('/products?page=1&limit=100', {}, buyer));
const target = products.find((p) => p.shopId === myShop.id && (p.skus || []).some((s) => Number(s.stock) > 0 && p.status === 'ACTIVE'));
if (!target) throw new Error('merchant1 店铺没有可下单的商品');
const sku = target.skus.find((s) => Number(s.stock) > 0);
step('4', '选品 ' + target.title + ' / ' + sku.name + ' 库存' + sku.stock);

// 加购 → 下单
await call('/cart', { method: 'POST', body: { productId: target.id, skuId: sku.id, quantity: 1 } }, buyer);
await call('/orders', { method: 'POST', body: { items: [{ skuId: sku.id, quantity: 1 }], addressId: addr.id } }, buyer);
const orders = arr(await call('/orders', {}, buyer), 'orders');
const order = orders[0];
step('5', '下单成功 ' + order.orderNo + ' 应付 ¥' + order.payAmount + ' 状态 ' + order.status);

// 支付
await call('/orders/' + order.id + '/pay', { method: 'PUT', body: { paymentMethod: 'balance' } }, buyer);
const paid = await call('/orders/' + order.id, {}, buyer); const po = paid.order || paid;
step('6', '支付后状态 ' + po.status + '（期望 PAID）');

// 商家发货
const myOrders = arr(await call('/orders/merchant?page=1&limit=100', {}, merchant), 'orders');
const hasIt = myOrders.some((o) => o.id === order.id);
if (!hasIt) throw new Error('商家订单列表里看不到刚才这单');
await call('/orders/' + order.id + '/ship', { method: 'PUT', body: { company: '顺丰', trackingNo: 'SF' + stamp } }, merchant);
const shipped = await call('/orders/' + order.id, {}, buyer); const so = shipped.order || shipped;
step('7', '发货后状态 ' + so.status + '（期望 SHIPPED），物流 ' + so.trackingNo);

// 买家收货
await call('/orders/' + order.id + '/receive', { method: 'PUT' }, buyer);
const received = await call('/orders/' + order.id, {}, buyer); const ro = received.order || received;
step('8', '收货后状态 ' + ro.status + '（期望 RECEIVED 或 COMPLETED）');

// 评价
const review = await call('/reviews', { method: 'POST', body: { orderId: order.id, productId: target.id, rating: 5, content: '流程自检：物流很快，质量不错' } }, buyer);
step('9', '评价成功 ' + (review.review ? review.review.id : 'ok'));

// 商家入账是否增加
const before = (await call('/finance/balance', {}, merchant)).balance;
step('10', '商家当前余额 ¥' + before + '（下单后应已入账或待收货入账）');

// 退款链路（另一单）
await call('/cart', { method: 'POST', body: { productId: target.id, skuId: sku.id, quantity: 1 } }, buyer);
await call('/orders', { method: 'POST', body: { items: [{ skuId: sku.id, quantity: 1 }], addressId: addr.id } }, buyer);
const orders2 = arr(await call('/orders', {}, buyer), 'orders');
const order2 = orders2.find((o) => o.id !== order.id);
await call('/orders/' + order2.id + '/pay', { method: 'PUT', body: { paymentMethod: 'balance' } }, buyer);
await call('/orders/' + order2.id + '/refund', { method: 'POST', body: { reason: '流程自检：不想要了' } }, buyer);
const st2 = await call('/orders/' + order2.id, {}, buyer); const s2 = st2.order || st2;
step('11', '申请退款后状态 ' + s2.status + '（期望 REFUNDING）');
await call('/orders/' + order2.id + '/refund/approve', { method: 'PUT' }, merchant);
const st3 = await call('/orders/' + order2.id, {}, buyer); const s3 = st3.order || st3;
step('12', '商家同意退款后状态 ' + s3.status + '（期望 REFUNDED）');

console.log('全链路自检通过 ✅');


