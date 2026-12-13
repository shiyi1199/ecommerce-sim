/* 云集电商经营沙盘 · 前端（真实接口版） */
(function () {
  const App = {};
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => '¥' + Number(n || 0).toFixed(2);
  // 图片字段兼容：数组或 JSON 字符串
  const firstImage = (v) => {
    if (!v) return '';
    if (Array.isArray(v)) return v[0] || '';
    if (typeof v === 'string') {
      if (v.startsWith('[') || v.startsWith('{')) {
        try { const a = JSON.parse(v); return Array.isArray(a) ? (a[0] || '') : (a.url || ''); } catch { return ''; }
      }
      return v;
    }
    return '';
  };
  const dt = (s) => (s ? new Date(s).toLocaleString('zh-CN', { hour12: false }) : '-');
  const toast = (msg, bad) => {
    const t = el('toast');
    t.textContent = msg;
    t.style.background = bad ? '#e11d48' : '#1f2532';
    t.hidden = false;
    clearTimeout(t._h);
    t._h = setTimeout(() => (t.hidden = true), 2600);
  };

  const ST = {
    PENDING_PAYMENT: ['待付款', 'warn'],
    PAID: ['待发货', 'warn'],
    SHIPPED: ['待收货', 'on'],
    RECEIVED: ['待评价', 'on'],
    COMPLETED: ['已完成', 'on'],
    CANCELLED: ['已取消', 'off'],
    REFUNDING: ['退款中', 'bad'],
    REFUNDED: ['已退款', 'off'],
  };
  const stTag = (s) => {
    const m = ST[s] || [s || '-', 'off'];
    return '<span class="tag ' + m[1] + '">' + esc(m[0]) + '</span>';
  };

  const state = { view: 'mall', kw: '', cat: '', ostatus: 'ALL', cats: [], curSku: null, curProduct: null };

  const NAV = {
    buyer: [
      ['mall', '商城', '商'],
      ['cart', '购物车', '车'],
      ['orders', '我的订单', '单'],
      ['addresses', '收货地址', '址'],
      ['wallet', '钱包', '钱'],
    ],
    merchant: [
      ['mshop', '我的店铺', '店'],
      ['mproducts', '商品管理', '品'],
      ['morders', '订单发货', '单'],
      ['stats', '数据看板', '数'],
      ['sim', '沙盘推演', '盘'],
      ['marketing', '营销工具', '营'],
      ['wallet', '钱包', '钱'],
    ],
    admin: [
      ['ashops', '店铺审核', '审'],
      ['ausers', '平台用户', '用'],
      ['astats', '平台概览', '览'],
      ['asim', '市场沙盘', '盘'],
    ],
  };

  async function init() {
    if (Api.token() && Api.user()) {
      showShell(true);
      await boot();
    } else {
      showShell(false);
    }
    bindLogin();
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (H[act]) {
        e.preventDefault();
        Promise.resolve(H[act](b.dataset, b)).catch((err) => toast(err.message || '操作失败', true));
      }
    });
  }

  function showShell(on) {
    el('loginPage').hidden = on;
    el('appShell').hidden = !on;
  }

  async function boot() {
    const u = Api.user();
    el('roleChip').textContent = { buyer: '买家', merchant: '商家', admin: '平台' }[u.role] || u.role;
    el('whoNum').textContent = u.nickname || u.username;
    el('footHint').textContent = '接口：' + Api.base;
    state.view = (NAV[u.role] || NAV.buyer)[0][0];
    await refreshCash();
    try { state.cats = (await Api.req('/categories')).items || []; } catch (e) { state.cats = []; }
    await render();
  }

  async function refreshCash() {
    try {
      const d = await Api.req('/finance/balance');
      el('cashNum').textContent = money(d.balance);
    } catch (e) { el('cashNum').textContent = '-'; }
  }

  function renderNav() {
    const u = Api.user();
    const items = NAV[u.role] || NAV.buyer;
    el('nav').innerHTML = items
      .map(([k, label, ico]) =>
        '<button class="nav-item ' + (state.view === k ? 'active' : '') + '" data-act="go" data-view="' + k + '">' +
        '<span class="nav-ico">' + ico + '</span><span>' + label + '</span></button>')
      .join('');
    const cur = items.find((i) => i[0] === state.view);
    el('pageTitle').textContent = cur ? cur[1] : '';
  }

  async function render() {
    renderNav();
    el('content').innerHTML = '<div class="empty">加载中…</div>';
    const fn = VIEW[state.view];
    if (!fn) { el('content').innerHTML = '<div class="empty">页面不存在</div>'; return; }
    try {
      el('content').innerHTML = await fn();
      refreshCash();
    } catch (err) {
      el('content').innerHTML = '<div class="empty">加载失败：' + esc(err.message) + '</div>';
    }
  }

  /* ---------------- 通用 ---------------- */
  function openModal(kicker, title, body, foot) {
    el('modalKicker').textContent = kicker || '';
    el('modalTitle').textContent = title || '';
    el('modalBody').innerHTML = body || '';
    el('modalFoot').innerHTML = foot || '<button class="btn-secondary" data-act="closeModal">关闭</button>';
    el('modalMask').hidden = false;
  }
  function closeModal() { el('modalMask').hidden = true; }

  /* ---------------- 买家：商城 ---------------- */
  const VIEW = {};
  VIEW.mall = async () => {
    const qs = [];
    if (state.kw) qs.push('keyword=' + encodeURIComponent(state.kw));
    if (state.cat) qs.push('categoryId=' + state.cat);
    const d = await Api.req('/products?' + qs.join('&'));
    const items = d.items || [];
    const catOpts = state.cats.map((c) => '<option value="' + c.id + '"' + (state.cat === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
    const cards = items.map((p) => {
      const prices = (p.skus || []).map((s) => Number(s.price));
      const low = prices.length ? Math.min.apply(null, prices) : 0;
      const stock = (p.skus || []).reduce((a, s) => a + Number(s.stock || 0), 0);
      const img = firstImage(p.mainImages);
      const catName = (p.category && p.category.name)
        || (state.cats.find((c) => c.id === p.categoryId) || {}).name || '';
      return '<div class="card clickable-card" data-act="openProduct" data-id="' + p.id + '">' +
        (img ? '<img class="tile-thumb" src="' + esc(img) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' : '<div class="tile-thumb tile-thumb-empty">无图</div>') +
        '<div class="card-title">' + esc(p.title) + '</div>' +
        '<div class="card-sub">' + esc(p.shop ? p.shop.name : '') + ' · ' + esc(catName) + '</div>' +
        '<div class="tile-price">' + money(low) + ' 起</div>' +
        '<div class="tile-meta"><span>销量 ' + (p.salesCount || 0) + '</span><span>库存 ' + stock + '</span></div>' +
        '</div>';
    }).join('');
    return '<div class="page-head"><div><h1>商品列表</h1><p>共 ' + (d.total || 0) + ' 件在售商品，点击卡片查看详情</p></div></div>' +
      '<div class="card" style="margin-bottom:16px"><div class="form-row">' +
      '<div class="field wide"><label>关键词</label><input id="kwInput" value="' + esc(state.kw) + '" placeholder="商品标题"></div>' +
      '<div class="field"><label>类目</label><select id="catSel"><option value="">全部类目</option>' + catOpts + '</select></div>' +
      '<button class="btn-primary" data-act="doSearch">搜索</button>' +
      '<button class="btn-secondary" data-act="doReset">重置</button>' +
      '</div></div>' +
      (items.length ? '<div class="grid grid-3">' + cards + '</div>' : '<div class="empty">没有匹配的商品</div>');
  };

  const H = {};

  H.go = async (ds) => { state.view = ds.view; await render(); };
  H.closeModal = () => closeModal();
  H.doSearch = async () => {
    state.kw = (el('kwInput').value || '').trim();
    state.cat = el('catSel').value;
    await render();
  };
  H.doReset = async () => { state.kw = ''; state.cat = ''; await render(); };

  H.openProduct = async (ds) => {
    const p = await Api.req('/products/' + ds.id);
    state.curProduct = p;
    state.curSku = (p.skus || [])[0];
    const skus = (p.skus || []).map((s) =>
      '<button class="' + (s.id === state.curSku.id ? 'active' : '') + '" data-act="pickSku" data-id="' + s.id + '">' +
      esc(s.name) + ' · ' + money(s.price) + ' · 库存 ' + s.stock + '</button>').join('');
    const reviews = await Api.req('/reviews?productId=' + p.id).catch(() => ({ items: [] }));
    const rv = (reviews.items || []).slice(0, 3).map((r) =>
      '<div class="tip info"><div class="tip-dot"></div><div>' + '★'.repeat(r.rating) + ' ' + esc(r.content || '（无内容）') + ' <span class="card-sub">— ' + esc(r.buyer ? r.buyer.nickname : '买家') + '</span></div></div>').join('');
    openModal('商品详情', p.title,
      (firstImage(p.mainImages) ? '<img class="detail-thumb" src="' + esc(firstImage(p.mainImages)) + '" alt="">' : '') +
      '<div class="kv" style="margin-bottom:14px">' +
      '<span>店铺</span><div>' + esc(p.shop ? p.shop.name : '') + '</div>' +
      '<span>类目</span><div>' + esc((p.category && p.category.name) || (state.cats.find((c) => c.id === p.categoryId) || {}).name || '') + '</div>' +
      '<span>销量</span><div>' + (p.salesCount || 0) + '</div>' +
      '<span>描述</span><div>' + esc(p.description || '—') + '</div>' +
      '</div>' +
      '<div class="card-title" style="margin-bottom:8px">选择规格</div>' +
      '<div class="sku-pick" id="skuPick">' + skus + '</div>' +
      '<div class="form-row" style="margin-top:14px"><div class="field"><label>数量</label><input id="qtyInput" type="number" min="1" value="1" style="width:90px"></div></div>' +
      '<div class="divider"></div><div class="card-sub" style="margin-bottom:6px">买家评价</div><div class="tip-list">' + (rv || '<div class="empty">暂无评价</div>') + '</div>',
      '<button class="btn-secondary" data-act="closeModal">关闭</button><button class="btn-primary" data-act="addCart" data-id="' + p.id + '">加入购物车</button>');
  };

  H.pickSku = async (ds) => {
    const p = state.curProduct;
    state.curSku = (p.skus || []).find((s) => s.id === ds.id);
    Array.from(el('skuPick').children).forEach((b) => b.classList.toggle('active', b.dataset.id === ds.id));
  };

  H.addCart = async (ds) => {
    const p = state.curProduct;
    const sku = state.curSku;
    const qty = Number(el('qtyInput').value || 1);
    if (!sku) throw new Error('请选择规格');
    await Api.req('/cart', { method: 'POST', body: { productId: p.id, skuId: sku.id, quantity: qty } });
    closeModal();
    toast('已加入购物车');
  };

  /* ---------------- 买家：购物车 ---------------- */
  VIEW.cart = async () => {
    const d = await Api.req('/cart');
    const items = d.items || [];
    if (!items.length) return '<div class="page-head"><div><h1>购物车</h1><p>空空如也</p></div></div><div class="empty">去商城挑点东西吧</div>';
    const sum = items.reduce((a, i) => a + Number(i.subtotal !== undefined ? i.subtotal : (Number(i.sku.price) * i.quantity)), 0);
    const rows = items.map((i) => {
      const price = Number(i.sku.price);
      return '<div class="order-line">' +
        '<div class="nm">' + esc(i.product ? i.product.title : i.sku.name) + '<small>' + esc(i.sku.name) + ' · 单价 ' + money(price) + '</small></div>' +
        '<div class="am"><input type="number" min="1" value="' + i.quantity + '" style="width:64px" data-act="none" id="q_' + i.id + '" onchange="App.setQty(\'' + i.id + '\', this.value)"></div>' +
        '<div class="am">' + money(price * i.quantity) + '</div>' +
        '<div class="btn-mini-wrap"><button class="btn-danger btn-mini" data-act="delCart" data-id="' + i.id + '">删除</button></div>' +
        '</div>';
    }).join('');
    return '<div class="page-head"><div><h1>购物车</h1><p>共 ' + items.length + ' 项</p></div></div>' +
      '<div class="cart-bar"><div class="cart-info">合计 <b>' + money(sum) + '</b>（运费满 88 包邮，否则 10 元）</div>' +
      '<button class="btn-primary" data-act="checkout">去结算</button></div>' +
      '<div class="card">' + rows + '</div>';
  };

  App.setQty = async (id, v) => {
    try {
      await Api.req('/cart/' + id, { method: 'PUT', body: { quantity: Number(v) } });
      await render();
    } catch (e) { toast(e.message, true); }
  };

  H.delCart = async (ds) => {
    await Api.req('/cart/' + ds.id, { method: 'DELETE' });
    toast('已删除');
    await render();
  };

  H.checkout = async () => {
    const [cart, addr] = await Promise.all([Api.req('/cart'), Api.req('/addresses')]);
    const items = cart.items || [];
    const addrs = addr.items || [];
    if (!items.length) throw new Error('购物车为空');
    if (!addrs.length) throw new Error('请先在「收货地址」里添加地址');
    const sum = items.reduce((a, i) => a + Number(i.sku.price) * i.quantity, 0);
    const ship = sum >= 88 ? 0 : 10;
    const addrOpts = addrs.map((a) => '<option value="' + a.id + '">' + esc(a.name + ' ' + a.phone + ' ' + a.province + a.city + a.district + a.detail) + '</option>').join('');
    openModal('结算', '确认订单',
      '<div class="kv" style="margin-bottom:12px"><span>商品金额</span><div>' + money(sum) + '</div>' +
      '<span>运费</span><div>' + money(ship) + '</div>' +
      '<span>应付</span><div class="coin">' + money(sum + ship) + '</div></div>' +
      '<div class="field wide"><label>收货地址</label><select id="ckAddr">' + addrOpts + '</select></div>' +
      '<div class="card-sub" style="margin-top:10px">下单按店铺自动拆单，每单独立支付</div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="submitOrder">提交订单</button>');
  };

  H.submitOrder = async () => {
    const cart = await Api.req('/cart');
    const items = (cart.items || []).map((i) => ({ skuId: i.skuId, quantity: i.quantity }));
    const d = await Api.req('/orders', { method: 'POST', body: { items, addressId: el('ckAddr').value } });
    await Api.req('/cart/clear', { method: 'DELETE' }).catch(() => { });
    closeModal();
    toast('下单成功，共 ' + ((d.orders || []).length) + ' 笔订单待支付');
    state.view = 'orders';
    state.ostatus = 'PENDING_PAYMENT';
    await render();
  };

  /* ---------------- 买家：订单 ---------------- */
  VIEW.orders = async () => {
    const q = state.ostatus && state.ostatus !== 'ALL' ? '?status=' + state.ostatus : '';
    const d = await Api.req('/orders' + q);
    const items = d.items || [];
    const tabs = ['ALL', 'PENDING_PAYMENT', 'PAID', 'SHIPPED', 'RECEIVED', 'COMPLETED', 'REFUNDING', 'REFUNDED', 'CANCELLED'];
    const tabHtml = tabs.map((t) =>
      '<button class="status-tab ' + (state.ostatus === t ? 'active' : '') + '" data-act="setOStatus" data-status="' + t + '">' + (t === 'ALL' ? '全部' : ST[t][0]) + '</button>').join('');
    const cards = items.map((o) => {
      const lines = (o.items || []).map((it) =>
        '<div class="order-line"><div class="nm">' + esc(it.productName) + '<small>' + esc(it.skuName) + ' × ' + it.quantity + '</small></div>' +
        '<div class="am">' + money(it.totalAmount) + '</div>' +
        '<div class="btn-mini-wrap">' + (['RECEIVED', 'COMPLETED'].includes(o.status) ? '<button class="btn-secondary btn-mini" data-act="reviewOrder" data-id="' + o.id + '" data-pid="' + it.productId + '" data-name="' + esc(it.productName) + '">评价</button>' : '') + '</div></div>').join('');
      const acts = [];
      if (o.status === 'PENDING_PAYMENT') {
        acts.push('<button class="btn-primary btn-mini" data-act="payOrder" data-id="' + o.id + '">立即支付</button>');
        acts.push('<button class="btn-secondary btn-mini" data-act="cancelOrder" data-id="' + o.id + '">取消</button>');
      }
      if (o.status === 'SHIPPED') acts.push('<button class="btn-primary btn-mini" data-act="receiveOrder" data-id="' + o.id + '">确认收货</button>');
      if (['PAID', 'SHIPPED', 'RECEIVED'].includes(o.status)) acts.push('<button class="btn-secondary btn-mini" data-act="refundOrder" data-id="' + o.id + '">申请退款</button>');
      return '<div class="order-card">' +
        '<div class="order-head"><div>订单号 <b>' + esc(o.orderNo) + '</b> · ' + esc(o.shop ? o.shop.name : '') + '</div><div>' + stTag(o.status) + '</div></div>' +
        '<div class="order-items">' + lines + '</div>' +
        '<div class="order-foot"><div class="sum">' + dt(o.createdAt) + ' 下单 · 实付<b>' + money(o.payAmount) + '</b></div><div class="action-bar">' + acts.join('') + '</div></div>' +
        '</div>';
    }).join('');
    return '<div class="page-head"><div><h1>我的订单</h1><p>共 ' + (d.total || 0) + ' 笔</p></div></div>' +
      '<div class="status-tabs">' + tabHtml + '</div>' +
      (items.length ? cards : '<div class="empty">暂无订单</div>');
  };

  H.setOStatus = async (ds) => { state.ostatus = ds.status; await render(); };

  H.payOrder = async (ds) => {
    await Api.req('/orders/' + ds.id + '/pay', { method: 'PUT' });
    toast('支付成功');
    await render();
  };
  H.cancelOrder = async (ds) => {
    await Api.req('/orders/' + ds.id + '/cancel', { method: 'PUT' });
    toast('订单已取消');
    await render();
  };
  H.receiveOrder = async (ds) => {
    await Api.req('/orders/' + ds.id + '/receive', { method: 'PUT' });
    toast('已确认收货，商家收入已入账');
    await render();
  };
  H.refundOrder = async (ds) => {
    openModal('售后', '申请退款',
      '<div class="field wide"><label>退款原因</label><textarea id="rfReason" rows="3" style="padding:8px;border:1px solid var(--line);border-radius:8px"></textarea></div>' +
      '<div class="card-sub" style="margin-top:10px">提交后进入「退款中」，等商家审核</div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="doRefund" data-id="' + ds.id + '">提交申请</button>');
  };
  H.doRefund = async (ds) => {
    await Api.req('/orders/' + ds.id + '/refund', { method: 'POST', body: { reason: el('rfReason').value || '未说明' } });
    closeModal();
    toast('退款申请已提交');
    await render();
  };
  H.reviewOrder = async (ds) => {
    openModal('评价', '评价商品：' + ds.name,
      '<div class="field"><label>评分</label><select id="rvRate"><option value="5">5 星</option><option value="4">4 星</option><option value="3">3 星</option><option value="2">2 星</option><option value="1">1 星</option></select></div>' +
      '<div class="field wide" style="margin-top:10px"><label>评价内容</label><textarea id="rvText" rows="3" style="padding:8px;border:1px solid var(--line);border-radius:8px"></textarea></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="doReview" data-id="' + ds.id + '" data-pid="' + ds.pid + '">提交评价</button>');
  };
  H.doReview = async (ds) => {
    const r = await Api.req('/reviews', { method: 'POST', body: { orderId: ds.id, productId: ds.pid, rating: Number(el('rvRate').value), content: el('rvText').value } });
    closeModal();
    toast(r && r.orderCompleted ? '评价成功，订单已完成' : '评价成功');
    await render();
  };

  /* ---------------- 买家：地址 ---------------- */
  VIEW.addresses = async () => {
    const d = await Api.req('/addresses');
    const items = d.items || [];
    const cards = items.map((a) =>
      '<div class="addr-card ' + (a.isDefault ? 'default' : '') + '"><div class="ln1">' + esc(a.name) + ' ' + esc(a.phone) + (a.isDefault ? ' <span class="tag on">默认</span>' : '') + '</div>' +
      '<div class="ln2">' + esc(a.province + a.city + a.district + a.detail) + '</div>' +
      '<div class="addr-ops">' + (a.isDefault ? '' : '<button class="btn-secondary btn-mini" data-act="setDefault" data-id="' + a.id + '">设为默认</button>') +
      '<button class="btn-secondary btn-mini" data-act="editAddr" data-id="' + a.id + '">编辑</button>' +
      '<button class="btn-danger btn-mini" data-act="delAddr" data-id="' + a.id + '">删除</button></div></div>').join('');
    return '<div class="page-head"><div><h1>收货地址</h1><p>共 ' + items.length + ' 个</p></div>' +
      '<button class="btn-primary" data-act="editAddr">新增地址</button></div>' +
      (items.length ? cards : '<div class="empty">还没有收货地址</div>');
  };

  H.editAddr = async (ds) => {
    let a = { name: '', phone: '', province: '', city: '', district: '', detail: '', isDefault: false };
    if (ds.id) {
      const d = await Api.req('/addresses');
      a = (d.items || []).find((x) => x.id === ds.id) || a;
    }
    openModal('地址', ds.id ? '编辑地址' : '新增地址',
      '<div class="form-row"><div class="field"><label>收货人</label><input id="aName" value="' + esc(a.name) + '"></div>' +
      '<div class="field"><label>手机号</label><input id="aPhone" value="' + esc(a.phone) + '"></div></div>' +
      '<div class="form-row" style="margin-top:12px"><div class="field"><label>省</label><input id="aProv" value="' + esc(a.province) + '"></div>' +
      '<div class="field"><label>市</label><input id="aCity" value="' + esc(a.city) + '"></div>' +
      '<div class="field"><label>区</label><input id="aDist" value="' + esc(a.district) + '"></div></div>' +
      '<div class="field wide" style="margin-top:12px"><label>详细地址</label><input id="aDetail" value="' + esc(a.detail) + '"></div>' +
      '<div class="field" style="margin-top:12px"><label>默认</label><select id="aDef"><option value="0"' + (a.isDefault ? '' : ' selected') + '>否</option><option value="1"' + (a.isDefault ? ' selected' : '') + '>是</option></select></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="saveAddr" data-id="' + (ds.id || '') + '">保存</button>');
  };

  H.saveAddr = async (ds) => {
    const body = {
      name: el('aName').value, phone: el('aPhone').value, province: el('aProv').value,
      city: el('aCity').value, district: el('aDist').value, detail: el('aDetail').value,
      isDefault: el('aDef').value === '1',
    };
    if (ds.id) await Api.req('/addresses/' + ds.id, { method: 'PUT', body });
    else await Api.req('/addresses', { method: 'POST', body });
    closeModal();
    toast('已保存');
    await render();
  };
  H.setDefault = async (ds) => { await Api.req('/addresses/' + ds.id + '/default', { method: 'PUT' }); toast('已设为默认'); await render(); };
  H.delAddr = async (ds) => { await Api.req('/addresses/' + ds.id, { method: 'DELETE' }); toast('已删除'); await render(); };

  /* ---------------- 通用：钱包 ---------------- */
  VIEW.wallet = async () => {
    const [b, tx] = await Promise.all([Api.req('/finance/balance'), Api.req('/finance/transactions')]);
    const rows = (tx.items || []).map((t) =>
      '<tr><td>' + dt(t.createdAt) + '</td><td>' + esc(t.type) + '</td>' +
      '<td class="' + (Number(t.amount) >= 0 ? 'up' : 'down') + '">' + (Number(t.amount) >= 0 ? '+' : '-') + '¥' + Math.abs(Number(t.amount)).toFixed(2) + '</td>' +
      '<td>' + money(t.balance) + '</td><td>' + esc(t.description || '-') + '</td></tr>').join('');
    return '<div class="page-head"><div><h1>钱包</h1><p>教学模拟资金，非真实支付</p></div></div>' +
      '<div class="grid grid-3" style="margin-bottom:16px">' +
      '<div class="kpi"><div class="kpi-label">可用余额</div><div class="kpi-value coin">' + money(b.balance) + '</div></div>' +
      '<div class="kpi clickable-card" data-act="depositModal"><div class="kpi-label">充值</div><div class="kpi-value">+</div><div class="kpi-foot">点击模拟充值</div></div>' +
      '<div class="kpi clickable-card" data-act="withdrawModal"><div class="kpi-label">提现</div><div class="kpi-value">−</div><div class="kpi-foot">点击模拟提现</div></div>' +
      '</div>' +
      '<div class="card"><div class="card-head"><div class="card-title">资金流水</div><div class="card-sub">共 ' + (tx.total || 0) + ' 条</div></div>' +
      (rows ? '<table><thead><tr><th>时间</th><th>类型</th><th>金额</th><th>结余</th><th>说明</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="empty">暂无流水</div>') +
      '</div>';
  };
  H.depositModal = async () => {
    openModal('钱包', '模拟充值', '<div class="field"><label>金额</label><input id="amt" type="number" value="1000" style="width:160px"></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="doDeposit">确认充值</button>');
  };
  H.withdrawModal = async () => {
    openModal('钱包', '模拟提现', '<div class="field"><label>金额</label><input id="amt" type="number" value="100" style="width:160px"></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="doWithdraw">确认提现</button>');
  };
  H.doDeposit = async () => { await Api.req('/finance/deposit', { method: 'POST', body: { amount: Number(el('amt').value) } }); closeModal(); toast('充值成功'); await render(); };
  H.doWithdraw = async () => { await Api.req('/finance/withdraw', { method: 'POST', body: { amount: Number(el('amt').value) } }); closeModal(); toast('提现成功'); await render(); };

  /* ---------------- 商家：店铺 ---------------- */
  VIEW.mshop = async () => {
    let shop = null;
    try { shop = await Api.req('/shops/my'); } catch (e) { shop = null; }
    if (!shop) {
      const cats = state.cats.map((c) => '<option value="' + esc(c.name) + '">' + esc(c.name) + '</option>').join('');
      return '<div class="page-head"><div><h1>开一家店</h1><p>提交后等平台审核，审核通过才能上架商品</p></div></div>' +
        '<div class="card"><div class="form-row">' +
        '<div class="field wide"><label>店铺名称</label><input id="shName" placeholder="例如：山野零食铺"></div>' +
        '<div class="field"><label>主营类目</label><select id="shCat">' + cats + '</select></div></div>' +
        '<div class="field wide" style="margin-top:12px"><label>店铺简介</label><input id="shDesc" placeholder="一句话介绍"></div>' +
        '<div style="margin-top:16px"><button class="btn-primary" data-act="createShop">提交开店申请</button></div></div>';
    }
    const st = { ACTIVE: ['营业中', 'on'], PENDING: ['待审核', 'warn'], pending: ['待审核', 'warn'], REJECTED: ['已驳回', 'bad'], SUSPENDED: ['已暂停', 'bad'] }[shop.status] || [shop.status, 'off'];
    const catName = (state.cats.find((c) => c.id === shop.category) || {}).name || shop.category;
    return '<div class="page-head"><div><h1>我的店铺</h1><p>' + esc(shop.name) + '</p></div><span class="tag ' + st[1] + '">' + st[0] + '</span></div>' +
      '<div class="grid grid-4" style="margin-bottom:16px">' +
      '<div class="kpi"><div class="kpi-label">累计销量</div><div class="kpi-value">' + (shop.totalSales || 0) + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">描述相符</div><div class="kpi-value">' + Number(shop.dsrDescription).toFixed(1) + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">服务态度</div><div class="kpi-value">' + Number(shop.dsrService).toFixed(1) + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">物流服务</div><div class="kpi-value">' + Number(shop.dsrLogistics).toFixed(1) + '</div></div>' +
      '</div>' +
      '<div class="card"><div class="card-head"><div class="card-title">店铺信息</div><button class="btn-secondary btn-mini" data-act="editShop" data-id="' + shop.id + '">编辑</button></div>' +
      '<div class="kv"><span>类目</span><div>' + esc(catName) + '</div><span>简介</span><div>' + esc(shop.description || '—') + '</div>' +
      '<span>保证金</span><div>' + money(shop.deposit) + '</div><span>信用分</span><div>' + (shop.creditScore || 100) + '</div></div></div>';
  };
  H.createShop = async () => {
    await Api.req('/shops', { method: 'POST', body: { name: el('shName').value, category: el('shCat').value, description: el('shDesc').value } });
    toast('开店申请已提交，等待平台审核');
    await render();
  };
  H.editShop = async (ds) => {
    const shop = await Api.req('/shops/' + ds.id).catch(() => null);
    openModal('店铺', '编辑店铺信息',
      '<div class="field wide"><label>店铺名称</label><input id="eName" value="' + esc(shop ? shop.name : '') + '"></div>' +
      '<div class="field wide" style="margin-top:10px"><label>简介</label><input id="eDesc" value="' + esc(shop ? shop.description || '' : '') + '"></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="saveShop" data-id="' + ds.id + '">保存</button>');
  };
  H.saveShop = async (ds) => {
    await Api.req('/shops/' + ds.id, { method: 'PUT', body: { name: el('eName').value, description: el('eDesc').value } });
    closeModal(); toast('已保存'); await render();
  };

  /* ---------------- 商家：商品 ---------------- */
  VIEW.mproducts = async () => {
    const list = await Api.list('/products/my');
    const rows = list.map((p) => {
      const skus = p.skus || [];
      const prices = skus.map((s) => Number(s.price));
      const stock = skus.reduce((a, s) => a + Number(s.stock || 0), 0);
      const on = p.status === 'ACTIVE';
      return '<tr><td class="product-name">' + esc(p.title) + '<br><span class="card-sub">' + skus.map((s) => esc(s.name) + ' / ' + money(s.price) + ' / 库存' + s.stock).join('；') + '</span></td>' +
        '<td><span class="tag ' + (on ? 'on' : 'off') + '">' + (on ? '在售' : '未上架') + '</span></td>' +
        '<td>' + (prices.length ? money(Math.min.apply(null, prices)) : '-') + '</td>' +
        '<td>' + stock + '</td><td>' + (p.salesCount || 0) + '</td>' +
        '<td class="action-bar">' + (on ? '<button class="btn-secondary btn-mini" data-act="offshelf" data-id="' + p.id + '">下架</button>' : '<button class="btn-primary btn-mini" data-act="onshelf" data-id="' + p.id + '">上架</button>') +
        '<button class="btn-secondary btn-mini" data-act="editStock" data-id="' + p.id + '">改库存</button>' +
        '<button class="btn-danger btn-mini" data-act="delProduct" data-id="' + p.id + '">删除</button></td></tr>';
    }).join('');
    const catOpts = state.cats.map((c) => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
    return '<div class="page-head"><div><h1>商品管理</h1><p>共 ' + list.length + ' 件</p></div>' +
      '<button class="btn-primary" data-act="newProduct">新增商品</button></div>' +
      '<div class="card">' + (rows ? '<table><thead><tr><th>商品 / 规格</th><th>状态</th><th>最低价</th><th>库存</th><th>销量</th><th>操作</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="empty">还没有商品，点右上角新增</div>') + '</div>' +
      '<div id="catData" hidden>' + catOpts + '</div>';
  };
  H.newProduct = async () => {
    const catOpts = state.cats.map((c) => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
    openModal('商品', '新增商品',
      '<div class="form-row"><div class="field wide"><label>标题</label><input id="pTitle"></div>' +
      '<div class="field"><label>类目</label><select id="pCat">' + catOpts + '</select></div></div>' +
      '<div class="form-row" style="margin-top:10px"><div class="field wide"><label>副标题</label><input id="pSub"></div>' +
      '<div class="field"><label>品牌</label><input id="pBrand"></div></div>' +
      '<div class="field wide" style="margin-top:10px"><label>描述</label><input id="pDesc"></div>' +
      '<div class="divider"></div><div class="card-title" style="margin-bottom:8px">规格（一个）</div>' +
      '<div class="form-row"><div class="field"><label>规格名</label><input id="sName" value="默认"></div>' +
      '<div class="field"><label>售价</label><input id="sPrice" type="number" value="49" style="width:100px"></div>' +
      '<div class="field"><label>成本</label><input id="sCost" type="number" value="20" style="width:100px"></div>' +
      '<div class="field"><label>库存</label><input id="sStock" type="number" value="100" style="width:100px"></div></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="saveProduct">创建</button>');
  };
  H.saveProduct = async () => {
    const body = {
      title: el('pTitle').value, subtitle: el('pSub').value, categoryId: el('pCat').value,
      brand: el('pBrand').value, description: el('pDesc').value, mainImages: ['#ff6a2b'],
      skus: [{ name: el('sName').value || '默认', price: Number(el('sPrice').value), costPrice: Number(el('sCost').value), stock: Number(el('sStock').value) }],
    };
    if (!body.title) throw new Error('标题必填');
    await Api.req('/products', { method: 'POST', body });
    closeModal(); toast('已创建，记得上架'); await render();
  };
  H.onshelf = async (ds) => { await Api.req('/products/' + ds.id + '/onshelf', { method: 'PUT' }); toast('已上架'); await render(); };
  H.offshelf = async (ds) => { await Api.req('/products/' + ds.id + '/offshelf', { method: 'PUT' }); toast('已下架'); await render(); };
  H.delProduct = async (ds) => { await Api.req('/products/' + ds.id, { method: 'DELETE' }); toast('已删除'); await render(); };
  H.editStock = async (ds) => {
    const list = await Api.list('/products/my');
    const p = list.find((x) => x.id === ds.id);
    const rows = (p.skus || []).map((s) =>
      '<div class="order-line"><div class="nm">' + esc(s.name) + '<small>当前库存 ' + s.stock + ' / 价格 ' + money(s.price) + '</small></div>' +
      '<div class="am"><input type="number" min="0" value="' + s.stock + '" id="st_' + s.id + '" style="width:80px"></div>' +
      '<div class="btn-mini-wrap"><button class="btn-primary btn-mini" data-act="saveStock" data-pid="' + p.id + '" data-sid="' + s.id + '">保存</button></div></div>').join('');
    openModal('库存', p.title, rows, '<button class="btn-secondary" data-act="closeModal">关闭</button>');
  };
  H.saveStock = async (ds) => {
    await Api.req('/products/' + ds.pid + '/skus/' + ds.sid + '/stock', { method: 'PUT', body: { stock: Number(el('st_' + ds.sid).value) } });
    toast('库存已更新'); await render(); closeModal();
  };

  /* ---------------- 商家：订单 ---------------- */
  VIEW.morders = async () => {
    const d = await Api.req('/orders/merchant');
    const items = d.items || [];
    const cards = items.map((o) => {
      const lines = (o.items || []).map((it) => '<div class="order-line"><div class="nm">' + esc(it.productName) + '<small>' + esc(it.skuName) + ' × ' + it.quantity + '</small></div><div class="am">' + money(it.totalAmount) + '</div></div>').join('');
      const acts = [];
      if (o.status === 'PAID') acts.push('<button class="btn-primary btn-mini" data-act="shipModal" data-id="' + o.id + '">发货</button>');
      if (o.status === 'REFUNDING') {
        acts.push('<button class="btn-primary btn-mini" data-act="approveRefund" data-id="' + o.id + '">同意退款</button>');
        acts.push('<button class="btn-secondary btn-mini" data-act="rejectRefund" data-id="' + o.id + '">拒绝</button>');
      }
      return '<div class="order-card"><div class="order-head"><div>订单号 <b>' + esc(o.orderNo) + '</b> · ' + esc(o.buyer ? o.buyer.nickname : '') + '</div><div>' + stTag(o.status) + '</div></div>' +
        '<div class="order-items">' + lines + '</div>' +
        '<div class="order-foot"><div class="sum">' + dt(o.createdAt) + ' · 实付<b>' + money(o.payAmount) + '</b> · 佣金 ' + money(o.commission) + '</div>' +
        '<div class="action-bar">' + acts.join('') + '</div></div></div>';
    }).join('');
    return '<div class="page-head"><div><h1>订单发货</h1><p>共 ' + (d.total || 0) + ' 笔</p></div></div>' +
      (items.length ? cards : '<div class="empty">暂无订单</div>');
  };
  H.shipModal = async (ds) => {
    openModal('履约', '填写发货信息',
      '<div class="field wide"><label>快递公司</label><input id="expComp" value="顺丰速运"></div>' +
      '<div class="field wide" style="margin-top:10px"><label>运单号</label><input id="expNo" placeholder="SF123456789"></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="doShip" data-id="' + ds.id + '">确认发货</button>');
  };
  H.doShip = async (ds) => {
    await Api.req('/orders/' + ds.id + '/ship', { method: 'PUT', body: { company: el('expComp').value, trackingNo: el('expNo').value } });
    closeModal(); toast('已发货'); await render();
  };
  H.approveRefund = async (ds) => { await Api.req('/orders/' + ds.id + '/refund/approve', { method: 'PUT' }); toast('已同意退款，库存已回补'); await render(); };
  H.rejectRefund = async (ds) => {
    openModal('售后', '拒绝退款',
      '<div class="field wide"><label>拒绝原因</label><input id="rjReason" placeholder="例如：商品已发出，请收到后退回"></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="doReject" data-id="' + ds.id + '">确认拒绝</button>');
  };
  H.doReject = async (ds) => {
    await Api.req('/orders/' + ds.id + '/refund/reject', { method: 'PUT', body: { reason: el('rjReason').value } });
    closeModal(); toast('已拒绝退款'); await render();
  };

  /* ---------------- 商家：数据 ---------------- */
  VIEW.stats = async () => {
    const [db, sales, rank] = await Promise.all([
      Api.req('/statistics/dashboard'), Api.req('/statistics/sales'), Api.req('/statistics/products/ranking'),
    ]);
    const rows = (rank.items || []).map((p, i) => '<div class="rank-row"><b>' + (i + 1) + '</b><span class="rank-name">' + esc(p.title) + '</span>' +
      '<span class="rank-num">销 ' + (p.salesCount || 0) + '</span><span class="rank-num">浏 ' + (p.viewCount || 0) + '</span></div>').join('');
    const bars = (sales.items || []).map((s) => {
      const max = Math.max.apply(null, (sales.items || []).map((x) => x.amount).concat([1]));
      return '<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><span class="card-sub" style="width:74px">' + s.date.slice(5) + '</span>' +
        '<div class="bar" style="flex:1"><i style="width:' + Math.round((s.amount / max) * 100) + '%"></i></div><b style="width:90px;text-align:right">' + money(s.amount) + '</b></div>';
    }).join('');
    if (db.role !== 'merchant') return '<div class="empty">只有商家能看经营数据</div>';
    return '<div class="page-head"><div><h1>数据看板</h1><p>' + esc(db.shop.name) + '</p></div></div>' +
      '<div class="grid grid-4" style="margin-bottom:16px">' +
      '<div class="kpi"><div class="kpi-label">累计 GMV</div><div class="kpi-value coin">' + money(db.gmv) + '</div><div class="kpi-foot">有效订单 ' + db.orderCount + ' 笔</div></div>' +
      '<div class="kpi"><div class="kpi-label">已入账收入</div><div class="kpi-value">' + money(db.income) + '</div><div class="kpi-foot">已扣平台佣金</div></div>' +
      '<div class="kpi"><div class="kpi-label">在售商品</div><div class="kpi-value">' + db.productCount + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">待发货</div><div class="kpi-value ' + (db.pendingShip ? 'down' : '') + '">' + db.pendingShip + '</div></div></div>' +
      '<div class="grid grid-2"><div class="card"><div class="card-head"><div class="card-title">近 7 天销售额</div></div>' + (bars || '<div class="empty">暂无销售</div>') + '</div>' +
      '<div class="card"><div class="card-head"><div class="card-title">商品排行</div></div>' +
      (rows ? '<div class="rank-list">' + rows + '</div>' : '<div class="empty">暂无数据</div>') +
      '</div></div>';
  };

  /* ---------------- 商家：沙盘推演 ---------------- */
  function simBars(list, key, labelKey) {
    const max = Math.max.apply(null, list.map((x) => x[key] || 0).concat([1]));
    return list.map((x) =>
      '<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">' +
      '<span class="card-sub" style="width:56px">' + esc(String(x[labelKey]).slice(5)) + '</span>' +
      '<div class="bar" style="flex:1"><i style="width:' + Math.round(((x[key] || 0) / max) * 100) + '%"></i></div>' +
      '<b style="width:96px;text-align:right">' + money(x[key] || 0) + '</b></div>').join('');
  }

  function simToolbar(isAdmin) {
    return '<div class="action-bar">' +
      '<button class="btn-primary btn-mini" data-act="simTick" data-days="1">推进 1 天</button>' +
      '<button class="btn-primary btn-mini" data-act="simTick" data-days="7">推进 1 周</button>' +
      (isAdmin ? '<button class="btn-primary btn-mini" data-act="classTick">一键推进全班</button>' : '') +
      '<button class="btn-secondary btn-mini" data-act="simReset">重置时钟</button>' +
      (isAdmin ? '' : '<button class="btn-secondary btn-mini" data-act="go" data-view="mproducts">去改价</button>') +
      '</div>';
  }

  function myWeekCard(info) {
    if (!info || !info.week) return '';
    const my = info.my;
    const cmp = my && my.classRank ? (my.classRank === 1 ? '<span class="tag on">班级第一</span>' : '<span class="tag warn">班级第 ' + my.classRank + '</span>') : '<span class="tag off">暂无数据</span>';
    return '<div class="card" style="margin-top:16px"><div class="card-head"><div class="card-title">本周战绩 · 第 ' + info.week + ' 周' + (info.complete ? '' : '（进行中）') + '</div>' +
      '<span class="card-sub">第 ' + info.startDay + '–' + info.endDay + ' 天 · 全市场 ' + money(info.marketGmv) + '</span></div>' +
      '<div class="grid grid-3">' +
      '<div class="kpi"><div class="kpi-label">本周营收</div><div class="kpi-value coin">' + money(my ? my.revenue : 0) + '</div><div class="kpi-foot">成交 ' + (my ? my.units : 0) + ' 件</div></div>' +
      '<div class="kpi"><div class="kpi-label">全市场排名</div><div class="kpi-value">' + (my && my.rank ? my.rank : '—') + '</div><div class="kpi-foot">共 15 家店</div></div>' +
      '<div class="kpi"><div class="kpi-label">班级排名</div><div class="kpi-value">' + (my && my.classRank ? my.classRank : '—') + ' / ' + info.classCount + '</div><div class="kpi-foot">' + cmp + '</div></div>' +
      '</div></div>';
  }

  function eventFeed(feed) {
    if (!feed || !feed.length) return '<div class="empty">推进后出现市场事件</div>';
    const label = { promo: '大促', calendar: '节点', catday: '品类日', pricewar: '价格战', subsidy: '补贴', newProduct: '上新' };
    const cls = { promo: 'on', calendar: 'on', catday: 'warn', pricewar: 'bad', subsidy: 'on', newProduct: 'off' };
    return '<div class="tip-list">' + feed.map((e) =>
      '<div class="tip ' + (e.kind === 'pricewar' ? 'warn' : e.kind === 'newProduct' ? 'info' : 'info') + '">' +
      '<span class="tag ' + (cls[e.kind] || 'off') + '">' + (label[e.kind] || '事件') + '</span>' +
      '<div style="margin-left:8px">第 ' + e.day + ' 天 · ' + esc(e.date.slice(5)) + '　' + esc(e.text) + '</div></div>').join('') + '</div>';
  }

  function rankTable(rank) {
    const rows = rank.map((s) =>
      '<tr' + (s.isMine ? ' style="background:#fff6ef"' : '') + '><td>' + s.rank + '</td>' +
      '<td class="product-name">' + esc(s.name) + (s.isMine ? ' <span class="tag on">我的店</span>' : '') + '</td>' +
      '<td>' + money(s.revenue) + '</td><td>' + s.units + '</td><td>' + money(s.avgPrice) + '</td></tr>').join('');
    return '<table><thead><tr><th>排名</th><th>店铺</th><th>日营收</th><th>成交件</th><th>均价</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  VIEW.sim = async () => {
    const d = await Api.req('/simulate/state?days=14');
    const empty = !d.history.length;
    const mine = d.myShop;
    return '<div class="page-head"><div><h1>沙盘推演</h1><p>第 ' + d.day + ' 天 · ' + esc(d.simDate) +
      '（季节系数 ' + d.market.seasonFactor + ' / 大促系数 ' + d.market.promoFactor + '）</p></div>' + simToolbar(false) + '</div>' +
      (empty ? '<div class="tip info"><div class="tip-dot"></div><div>还没开始推演。先到「商品管理」调价，再点「推进 1 天」，市场会按价格弹性给出销量与排名。</div></div>' : '') +
      '<div class="grid grid-4" style="margin-bottom:16px">' +
      '<div class="kpi"><div class="kpi-label">市场日 GMV</div><div class="kpi-value coin">' + money(d.market.gmv) + '</div><div class="kpi-foot">成交 ' + (d.market.orders || 0) + ' 件</div></div>' +
      '<div class="kpi"><div class="kpi-label">我的日营收</div><div class="kpi-value">' + money(empty ? 0 : d.history[d.history.length - 1].myRevenue) + '</div><div class="kpi-foot">最近一天</div></div>' +
      '<div class="kpi"><div class="kpi-label">我的排名</div><div class="kpi-value">' + (mine && mine.rank ? mine.rank + ' / ' + mine.totalShops : '—') + '</div><div class="kpi-foot">按日营收</div></div>' +
      '<div class="kpi"><div class="kpi-label">累计推演</div><div class="kpi-value">' + d.ticks + ' 次</div><div class="kpi-foot">共 ' + d.history.length + ' 天快照</div></div></div>' +
      '<div class="grid grid-2">' +
      '<div class="card"><div class="card-head"><div class="card-title">我的日营收走势</div></div>' +
      (empty ? '<div class="empty">推进后出现走势</div>' : simBars(d.history, 'myRevenue', 'date')) + '</div>' +
      '<div class="card"><div class="card-head"><div class="card-title">市场日 GMV</div></div>' +
      (empty ? '<div class="empty">推进后出现走势</div>' : simBars(d.history, 'marketGmv', 'date')) + '</div></div>' +
      '<div class="card" style="margin-top:16px"><div class="card-head"><div class="card-title">竞品排名（最近一天）</div></div>' +
      (d.rank.length ? rankTable(d.rank) : '<div class="empty">暂无数据</div>') + '</div>' +
      myWeekCard(d.weekInfo) +
      '<div class="card" style="margin-top:16px"><div class="card-head"><div class="card-title">市场事件</div>' +
      '<span class="card-sub">最近 5 天 · 大促 / 品类日 / 价格战 / NPC 上新</span></div>' +
      eventFeed(d.feed) + '</div>' +
      '<div class="grid grid-2" style="margin-top:16px">' +
      '<div class="card"><div class="card-head"><div class="card-title">类目价格带</div></div>' +
      (d.categoryAvg.length ? '<table><thead><tr><th>类目</th><th>我的均价</th><th>市场均价</th><th>判断</th></tr></thead><tbody>' +
        d.categoryAvg.map((c) => {
          const diff = c.marketAvgPrice ? (c.myAvgPrice - c.marketAvgPrice) / c.marketAvgPrice : 0;
          const tag = diff > 0.08 ? '<span class="tag bad">偏高</span>' : diff < -0.08 ? '<span class="tag on">偏低</span>' : '<span class="tag warn">接近</span>';
          return '<tr><td>' + esc(c.category) + '</td><td>' + money(c.myAvgPrice) + '</td><td>' + money(c.marketAvgPrice) + '</td><td>' + tag + '</td></tr>';
        }).join('') + '</tbody></table>' : '<div class="empty">暂无商品</div>') + '</div>' +
      '<div class="card"><div class="card-head"><div class="card-title">我的商品</div></div>' +
      (d.myProducts.length ? '<table><thead><tr><th>商品</th><th>售价</th><th>库存</th><th>累计销量</th></tr></thead><tbody>' +
        d.myProducts.map((p) => '<tr><td class="product-name">' + esc(p.title) + '<br><span class="card-sub">' + esc(p.status) + '</span></td>' +
          '<td>' + money(p.price) + '</td><td>' + p.stock + '</td><td>' + p.salesCount + '</td></tr>').join('') + '</tbody></table>'
        : '<div class="empty">还没有商品</div>') + '</div></div>';
  };

  H.simTick = async (ds) => {
    const days = Number(ds.days || 1);
    const r = await Api.req('/simulate/tick', { method: 'POST', body: { days } });
    const list = r.days || [];
    const last = list[list.length - 1];
    const notes = [];
    if (last && last.events && last.events.length) notes.push(last.events[0].text);
    if (last && last.newProducts && last.newProducts.length) notes.push(last.newProducts[0].shopName + ' 上新');
    toast('推进 ' + r.advanced + ' 天' + (last ? '，市场 GMV ' + money(last.marketGmv) : '') + (notes.length ? '｜' + notes.join('；') : ''));
    await render();
  };
  H.simReset = async () => {
    await Api.req('/simulate/reset', { method: 'POST', body: {} });
    toast('沙盘时钟已重置');
    await render();
  };

  H.classTick = async () => {
    const r = await Api.req('/simulate/class-tick', { method: 'POST', body: { days: 1 } });
    const top = (r.classShops || [])[0];
    toast('全班已推进到第 ' + r.day + ' 天 · 第 ' + r.week + ' 周｜' + (top ? '暂列第一 ' + top.name + ' ' + money(top.revenue) : '暂无学生数据'));
    await render();
  };

  /* ---------------- 平台：市场沙盘 ---------------- */
  VIEW.asim = async () => {
    const [d, wk] = await Promise.all([Api.req('/simulate/state?days=21'), Api.req('/simulate/week').catch(() => null)]);
    const empty = !d.history.length;
    const total = d.rank.reduce((a, b) => a + b.revenue, 0);
    const classRows = wk && wk.classShops ? wk.classShops : [];
    const classTable = classRows.length
      ? '<table><thead><tr><th>班级排名</th><th>店铺 / 学生</th><th>本周营收</th><th>成交件</th><th>均价</th></tr></thead><tbody>' +
        classRows.map((s) => '<tr><td>' + s.classRank + '</td><td class="product-name">' + esc(s.name) +
          '<br><span class="card-sub">' + esc(s.nickname || s.owner || '—') + '</span></td>' +
          '<td>' + money(s.revenue) + '</td><td>' + s.units + '</td><td>' + money(s.avgPrice) + '</td></tr>').join('') +
        '</tbody></table>'
      : '<div class="empty">还没有学生店参与推演</div>';
    return '<div class="page-head"><div><h1>市场沙盘</h1><p>第 ' + d.day + ' 天 · ' + esc(d.simDate) +
      '（季节系数 ' + d.market.seasonFactor + ' / 大促系数 ' + d.market.promoFactor + '）</p></div>' + simToolbar(true) + '</div>' +
      '<div class="grid grid-4" style="margin-bottom:16px">' +
      '<div class="kpi"><div class="kpi-label">市场日 GMV</div><div class="kpi-value coin">' + money(d.market.gmv) + '</div><div class="kpi-foot">成交 ' + (d.market.orders || 0) + ' 件</div></div>' +
      '<div class="kpi"><div class="kpi-label">参与店铺</div><div class="kpi-value">' + d.rank.length + '</div><div class="kpi-foot">在营</div></div>' +
      '<div class="kpi"><div class="kpi-label">店铺日均营收</div><div class="kpi-value">' + money(d.rank.length ? total / d.rank.length : 0) + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">累计推演</div><div class="kpi-value">' + d.ticks + ' 次</div><div class="kpi-foot">' + d.history.length + ' 天快照</div></div></div>' +
      '<div class="card"><div class="card-head"><div class="card-title">市场日 GMV 走势</div></div>' +
      (empty ? '<div class="empty">推进后出现走势</div>' : simBars(d.history, 'marketGmv', 'date')) + '</div>' +
      '<div class="card" style="margin-top:16px"><div class="card-head"><div class="card-title">班级周榜' +
      (wk && wk.week ? ' · 第 ' + wk.week + ' 周（第 ' + wk.startDay + '–' + wk.endDay + ' 天）' : '') + '</div>' +
      '<span class="card-sub">只统计学生店，NPC 不计入排名</span></div>' + classTable + '</div>' +
      '<div class="card" style="margin-top:16px"><div class="card-head"><div class="card-title">店铺营收榜（最近一天）</div></div>' +
      (d.rank.length ? rankTable(d.rank) : '<div class="empty">暂无数据</div>') + '</div>' +
      '<div class="card" style="margin-top:16px"><div class="card-head"><div class="card-title">市场事件</div>' +
      '<span class="card-sub">最近 5 天 · 大促 / 品类日 / 价格战 / NPC 上新</span></div>' +
      eventFeed(d.feed) + '</div>';
  };

  /* ---------------- 商家：营销 ---------------- */
  VIEW.marketing = async () => {
    const [prom, ads, myprods] = await Promise.all([
      Api.req('/promotions?shopId=&page=1&limit=20'), Api.req('/advertisements?page=1&limit=20'), Api.list('/products/my').catch(() => []),
    ]);
    const pl = (prom.items || []).map((p) =>
      '<div class="ticket"><div class="ticket-main"><div class="ticket-type">' + esc(p.name) + '</div>' +
      '<div class="ticket-meta">' + esc(p.type) + ' · ' + dt(p.startTime) + ' ~ ' + dt(p.endTime) + ' · ' + esc(p.status) + '</div></div>' +
      '<div class="action-bar">' +
      (p.status === 'ACTIVE' ? '<button class="btn-secondary btn-mini" data-act="stopProm" data-id="' + p.id + '">停止</button>' : '') +
      '<button class="btn-danger btn-mini" data-act="delProm" data-id="' + p.id + '">删除</button></div></div>').join('');
    const al = (ads.items || []).map((a) =>
      '<div class="ticket"><div class="ticket-main"><div class="ticket-type">' + esc(a.type) + ' · 关键词 ' + esc(a.keyword || '—') + '</div>' +
      '<div class="ticket-meta">出价 ' + money(a.bidPrice) + ' · 预算 ' + money(a.budget) + ' · 曝光 ' + (a.impressions || 0) + ' / 点击 ' + (a.clicks || 0) + '</div></div>' +
      '<div class="action-bar">' + (a.status === 'ACTIVE'
        ? '<button class="btn-secondary btn-mini" data-act="pauseAd" data-id="' + a.id + '">暂停</button>'
        : '<button class="btn-primary btn-mini" data-act="resumeAd" data-id="' + a.id + '">恢复</button>') +
      '</div></div>').join('');
    const prodOpts = (myprods || []).map((p) => '<option value="' + p.id + '">' + esc(p.title) + '</option>').join('');
    return '<div class="page-head"><div><h1>营销工具</h1><p>优惠活动 + 广告推广（教学模拟）</p></div></div>' +
      '<div class="grid grid-2">' +
      '<div class="card"><div class="card-head"><div class="card-title">优惠活动</div><button class="btn-secondary btn-mini" data-act="newProm">新建活动</button></div>' +
      (pl || '<div class="empty">暂无活动</div>') + '</div>' +
      '<div class="card"><div class="card-head"><div class="card-title">广告推广</div><button class="btn-secondary btn-mini" data-act="newAd">新建推广</button></div>' +
      (al || '<div class="empty">暂无推广</div>') + '</div></div>' +
      '<div id="prodOpts" hidden>' + prodOpts + '</div>';
  };
  H.newProm = async () => {
    const today = new Date().toISOString().slice(0, 10);
    openModal('营销', '新建优惠活动',
      '<div class="form-row"><div class="field"><label>类型</label><select id="prType"><option value="discount">满减</option><option value="coupon">优惠券</option><option value="seckill">秒杀</option></select></div>' +
      '<div class="field wide"><label>名称</label><input id="prName"></div></div>' +
      '<div class="form-row" style="margin-top:10px"><div class="field"><label>开始</label><input id="prStart" type="date" value="' + today + '"></div>' +
      '<div class="field"><label>结束</label><input id="prEnd" type="date" value="' + today + '"></div>' +
      '<div class="field"><label>门槛</label><input id="prMin" type="number" value="88" style="width:90px"></div>' +
      '<div class="field"><label>减免</label><input id="prCut" type="number" value="10" style="width:90px"></div></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="saveProm">创建</button>');
  };
  H.saveProm = async () => {
    await Api.req('/promotions', {
      method: 'POST', body: {
        type: el('prType').value, name: el('prName').value,
        startTime: el('prStart').value, endTime: el('prEnd').value,
        rules: { minAmount: Number(el('prMin').value), discount: Number(el('prCut').value) },
      },
    });
    closeModal(); toast('活动已创建'); await render();
  };
  H.stopProm = async (ds) => { await Api.req('/promotions/' + ds.id, { method: 'PUT', body: { status: 'ended' } }); toast('已停止'); await render(); };
  H.delProm = async (ds) => { await Api.req('/promotions/' + ds.id, { method: 'DELETE' }); toast('已删除'); await render(); };
  H.newAd = async () => {
    const prodOpts = el('prodOpts') ? el('prodOpts').innerHTML : '';
    openModal('推广', '新建广告推广',
      '<div class="field wide"><label>推广商品</label><select id="adProd">' + (prodOpts || '<option value="">（先创建商品）</option>') + '</select></div>' +
      '<div class="form-row" style="margin-top:10px"><div class="field"><label>类型</label><select id="adType"><option value="search">搜索推广</option><option value="display">展示推广</option></select></div>' +
      '<div class="field"><label>关键词</label><input id="adKw" value="零食"></div></div>' +
      '<div class="form-row" style="margin-top:10px"><div class="field"><label>出价</label><input id="adBid" type="number" value="2" style="width:90px"></div>' +
      '<div class="field"><label>预算</label><input id="adBudget" type="number" value="500" style="width:100px"></div></div>',
      '<button class="btn-secondary" data-act="closeModal">取消</button><button class="btn-primary" data-act="saveAd">创建</button>');
  };
  H.saveAd = async () => {
    const productId = el('adProd').value;
    if (!productId) throw new Error('请先创建商品');
    await Api.req('/advertisements', {
      method: 'POST', body: { productId, type: el('adType').value, keyword: el('adKw').value, bidPrice: Number(el('adBid').value), budget: Number(el('adBudget').value) },
    });
    closeModal(); toast('推广已创建'); await render();
  };
  H.pauseAd = async (ds) => { await Api.req('/advertisements/' + ds.id + '/pause', { method: 'PUT' }); toast('已暂停'); await render(); };
  H.resumeAd = async (ds) => { await Api.req('/advertisements/' + ds.id + '/resume', { method: 'PUT' }); toast('已恢复'); await render(); };

  /* ---------------- 平台 ---------------- */
  VIEW.ashops = async () => {
    const d = await Api.req('/admin/shops');
    const items = d.items || [];
    const rows = items.map((s) => {
      const st = { ACTIVE: ['营业中', 'on'], PENDING: ['待审核', 'warn'], pending: ['待审核', 'warn'], REJECTED: ['已驳回', 'bad'], SUSPENDED: ['已暂停', 'bad'] }[s.status] || [s.status, 'off'];
      const catName = (state.cats.find((c) => c.id === s.category) || {}).name || s.category;
      return '<tr><td class="product-name">' + esc(s.name) + '<br><span class="card-sub">' + esc(catName) + ' · 店主 ' + esc(s.owner ? s.owner.nickname : '') + '</span></td>' +
        '<td><span class="tag ' + st[1] + '">' + st[0] + '</span></td><td>' + (s.totalSales || 0) + '</td>' +
        '<td class="action-bar">' + (s.status === 'ACTIVE' ? '' : '<button class="btn-primary btn-mini" data-act="auditShop" data-id="' + s.id + '" data-ok="1">通过</button>') +
        (['PENDING', 'pending'].includes(s.status) ? '<button class="btn-secondary btn-mini" data-act="auditShop" data-id="' + s.id + '" data-ok="0">驳回</button>' : '') +
        (s.status === 'ACTIVE' ? '<button class="btn-danger btn-mini" data-act="suspendShop" data-id="' + s.id + '">暂停</button>' : '') + '</td></tr>';
    }).join('');
    return '<div class="page-head"><div><h1>店铺审核</h1><p>共 ' + (d.total || 0) + ' 家</p></div></div>' +
      '<div class="card">' + (rows ? '<table><thead><tr><th>店铺</th><th>状态</th><th>销量</th><th>操作</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="empty">暂无店铺</div>') + '</div>';
  };
  H.auditShop = async (ds) => {
    await Api.req('/admin/shops/' + ds.id + '/audit', { method: 'PUT', body: { approved: ds.ok === '1' } });
    toast(ds.ok === '1' ? '已通过审核' : '已驳回');
    await render();
  };
  H.suspendShop = async (ds) => { await Api.req('/admin/shops/' + ds.id + '/suspend', { method: 'PUT' }); toast('已暂停'); await render(); };

  VIEW.ausers = async () => {
    const d = await Api.req('/admin/users');
    const rows = (d.items || []).map((u) =>
      '<tr><td>' + esc(u.username) + '</td><td class="pname">' + esc(u.nickname) + '</td><td><span class="tag nowrap ' + (u.role === 'admin' ? 'bad' : u.role === 'merchant' ? 'warn' : 'on') + '">' + esc({ buyer: '买家', merchant: '商家', admin: '平台' }[u.role] || u.role) + '</span></td>' +
      '<td>' + money(u.balance) + '</td><td>' + dt(u.createdAt) + '</td></tr>').join('');
    return '<div class="page-head"><div><h1>平台用户</h1><p>共 ' + (d.total || 0) + ' 个</p></div></div>' +
      '<div class="card">' + (rows ? '<table><thead><tr><th>账号</th><th>昵称</th><th>角色</th><th>余额</th><th>注册时间</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="empty">暂无用户</div>') + '</div>';
  };

  VIEW.astats = async () => {
    const s = await Api.req('/admin/statistics');
    return '<div class="page-head"><div><h1>平台概览</h1><p>全站数据</p></div></div>' +
      '<div class="grid grid-3">' +
      '<div class="kpi"><div class="kpi-label">注册用户</div><div class="kpi-value">' + s.users + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">店铺数</div><div class="kpi-value">' + s.shops + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">商品数</div><div class="kpi-value">' + s.products + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">订单数</div><div class="kpi-value">' + s.orders + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">平台 GMV</div><div class="kpi-value coin">' + money(s.gmv) + '</div></div>' +
      '<div class="kpi"><div class="kpi-label">佣金收入</div><div class="kpi-value up">' + money(s.commission) + '</div></div>' +
      '</div>';
  };

  /* ---------------- 登录 / 注册 ---------------- */
  function bindLogin() {
    document.querySelectorAll('.login-tab').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('.login-tab').forEach((x) => x.classList.toggle('active', x === b));
        el('loginForm').hidden = b.dataset.tab !== 'login';
        el('registerForm').hidden = b.dataset.tab !== 'register';
      });
    });
    el('doLogin').addEventListener('click', async () => {
      try {
        const d = await Api.req('/auth/login', { method: 'POST', body: { username: el('loginUser').value.trim(), password: el('loginPass').value } });
        Api.setAuth(d.token, d.user);
        showShell(true);
        await boot();
        toast('登录成功');
      } catch (e) { toast(e.message, true); }
    });
    el('doRegister').addEventListener('click', async () => {
      try {
        const d = await Api.req('/auth/register', {
          method: 'POST', body: { username: el('regUser').value.trim(), nickname: el('regNick').value.trim(), password: el('regPass').value, role: el('regRole').value },
        });
        Api.setAuth(d.token, d.user);
        showShell(true);
        await boot();
        toast('注册成功');
      } catch (e) { toast(e.message, true); }
    });
    el('logoutBtn').addEventListener('click', () => {
      Api.setAuth(null, null);
      showShell(false);
      el('loginUser').value = '';
      el('loginPass').value = '';
    });
    el('modalClose').addEventListener('click', closeModal);
  }

  App.render = render;
  window.App = App;
  init();
})();
