import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * 经营沙盘推演
 * 规则（与 scripts/npc-seed.mjs 的 14 天快照同源）：
 *  - 每家店有自己的定价策略（低/中/高毛利），声誉由 creditScore + DSR 映射
 *  - 商品价格 = 成本×(1+毛利) 与同类竞品均价 72/28 加权，夹在成本 1.05~2.6 倍之间
 *  - 需求 = 6 × 季节系数 × 大促系数 × 声誉 × 价格弹性（× 事件系数）+ 噪声
 *  - 库存不足会丢单；库存 ≤10 自动补 40
 *  - 每天有概率发生市场事件：全站大促 / 品类日 / 价格战 / 平台补贴；NPC 有概率上新
 * 学生能施加的动作：在「商品管理」里改价、上下架，推进后用销量/排名看到结果。
 */

const SEASON: Record<number, number> = { 1: 0.85, 2: 0.8, 3: 0.95, 4: 1, 5: 1.05, 6: 1.2, 7: 1.1, 8: 1.05, 9: 1.15, 10: 1.2, 11: 1.45, 12: 1.35 };
const PROMO: Record<string, number> = { '1-1': 1.3, '3-8': 1.2, '5-1': 1.25, '6-18': 2.5, '9-9': 1.3, '10-1': 1.2, '11-11': 3.0, '12-12': 2.2 };
const MARGINS = [0.12, 0.28, 0.45];

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

function strategyOf(shopId: string) {
  let h = 0;
  for (let i = 0; i < shopId.length; i += 1) h = (h * 31 + shopId.charCodeAt(i)) % 997;
  return MARGINS[h % 3];
}

function reputationOf(shop: { creditScore: number; dsrDescription: number; dsrService: number; dsrLogistics: number }) {
  const dsr = (shop.dsrDescription + shop.dsrService + shop.dsrLogistics) / 3;
  return clamp(0.85 + (dsr - 4.2) * 0.35 + (shop.creditScore - 70) * 0.004, 0.8, 1.35);
}

const PALETTE: Record<string, [number, number]> = { 服装: [14, 62], 食品: [34, 58], 美妆: [336, 50], 数码: [220, 62], 家居: [150, 40], 运动: [200, 55] };
function svgTile(text: string, cat: string, seed: number) {
  const [h0, s0] = PALETTE[cat] || [215, 40];
  const h = (h0 + ((seed % 5) - 2) * 3 + 360) % 360;
  const c1 = `hsl(${h} ${s0}% ${58 - (seed % 3) * 6}%)`;
  const c2 = `hsl(${(h + 18) % 360} ${s0}% ${32 - (seed % 3) * 4}%)`;
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="${520 - (seed % 5) * 40}" cy="${80 + (seed % 4) * 50}" r="150" fill="#ffffff" fill-opacity="0.07"/><text x="300" y="330" font-family="PingFang SC,Microsoft YaHei,sans-serif" font-size="50" fill="#ffffff" fill-opacity="0.94" text-anchor="middle">${text}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
}

async function ensureState() {
  const exist = await prisma.simState.findUnique({ where: { id: 1 } });
  if (exist) return exist;
  return prisma.simState.create({ data: { id: 1, day: 0, simDate: new Date(), ticks: 0 } });
}

/** 当日市场事件：促销系数 + 类目系数 + 类目降价压力 */
type DayEvent = { type: string; text: string };
function rollEvents(cats: string[], recent: Set<string> = new Set()): { events: DayEvent[]; promoMul: number; catMul: Map<string, number>; catPriceMul: Map<string, number> } {
  const events: DayEvent[] = [];
  let promoMul = 1;
  const catMul = new Map<string, number>();
  const catPriceMul = new Map<string, number>();
  const r = Math.random();

  if (r < 0.22) {
    if (recent.has('promo')) return { events, promoMul, catMul, catPriceMul };
    promoMul = 1.55;
    events.push({ type: 'promo', text: '平台大促：全站流量上涨，成交系数 ×1.55' });
  } else if (r < 0.42) {
    const cat = pick(cats);
    catMul.set(cat, 1.8);
    events.push({ type: 'catday', text: `品类日：${cat}类目流量 ×1.8，其它类目不变` });
  } else if (r < 0.58) {
    if (recent.has('pricewar')) return { events, promoMul, catMul, catPriceMul };
    const cat = pick(cats);
    catPriceMul.set(cat, 0.92);
    events.push({ type: 'pricewar', text: `价格战：${cat}类目竞品普遍降价约 8%，跟进才有量` });
  } else if (r < 0.72) {
    promoMul = 1.18;
    events.push({ type: 'subsidy', text: '平台补贴：全站成交系数 ×1.18' });
  }
  return { events, promoMul, catMul, catPriceMul };
}

/** 读最近几天已发生的事件类型，避免大促/价格战连着刷 */
async function recentEventTypes(days = 3) {
  const rows = await prisma.simDay.findMany({ orderBy: { day: 'desc' }, take: days });
  const set = new Set<string>();
  for (const row of rows) {
    const p = JSON.parse(row.payload);
    (p.events || []).forEach((e: any) => set.add(e.type));
  }
  return set;
}

const NEW_PRODUCT_NAMES: Record<string, string[]> = {
  服装: ['醋酸缎面半裙', '轻薄防风外套', '针织开衫', '直筒牛仔裤', '真丝方领上衣'],
  食品: ['每日坚果礼盒', '手工牛轧糖', '云南小粒咖啡', '冻干水果脆', '低糖燕麦饼干'],
  美妆: ['玻尿酸精华水', '持妆粉底液', '氨基酸洁面', '防晒喷雾', '唇釉套装'],
  数码: ['GaN 快充头', '磁吸无线充', '编织数据线', '蓝牙小音箱', '桌面支架'],
  家居: ['棉麻收纳筐', '香薰蜡烛', '记忆棉靠垫', '折叠晾衣架', '玻璃冷水壶'],
  运动: ['速干运动短袖', '跳绳计数器', '瑜伽弹力带', '运动水杯', '护腕'],
};

async function launchNpcProduct(shop: { id: string; name: string; category: string }, day: number) {
  const cat = shop.category || '服装';
  const names = NEW_PRODUCT_NAMES[cat] || NEW_PRODUCT_NAMES.服装;
  const title = `${shop.name}·${pick(names)}`;
  const cost = round2(20 + Math.random() * 180);
  const margin = clamp(strategyOf(shop.id) + (Math.random() - 0.5) * 0.08, 0.08, 0.6);
  const price = round2(clamp(cost * (1 + margin), cost * 1.05, cost * 2.6));
  const stock = Math.round(40 + Math.random() * 80);

  const created = await prisma.product.create({
    data: {
      shopId: shop.id,
      title,
      subtitle: `沙盘第 ${day} 天上新`,
      categoryId: cat,
      brand: shop.name.slice(0, 2),
      mainImages: JSON.stringify([svgTile(title.split('·').pop() || '新品', cat, day + Math.floor(Math.random() * 9))]),
      description: `${cat}类目新品，NPC 商家在沙盘第 ${day} 天自动上架。`,
      status: 'ACTIVE',
      skus: { create: [{ name: '标准款', price, costPrice: cost, stock, specs: JSON.stringify({ 规格: '标准' }) }] },
    },
    include: { skus: true },
  });
  return { id: created.id, title, shopName: shop.name, price, stock };
}

export const router = Router();

/** 读取沙盘状态：当前天数、市场排名、我的走势、最近事件 */
router.get('/state', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const state = await ensureState();
    const days = Math.min(Number((req.query.days as string) || 14), 60);
    const simDays = await prisma.simDay.findMany({ orderBy: { day: 'desc' }, take: days });
    simDays.reverse();

    const myShop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const shops = await prisma.shop.findMany({ include: { owner: { select: { username: true } } } });
    const nameById = new Map(shops.map((s) => [s.id, s.name]));

    const history = simDays.map((d) => {
      const p = JSON.parse(d.payload);
      const mine = myShop ? p.shops.find((s: any) => s.shopId === myShop.id) : null;
      return {
        day: d.day,
        date: d.date,
        marketGmv: p.marketGmv,
        marketOrders: p.marketOrders,
        myRevenue: mine ? mine.revenue : 0,
        myUnits: mine ? mine.units : 0,
        events: p.events || [],
        newProducts: p.newProducts || [],
      };
    });

    const latest = simDays.length ? JSON.parse(simDays[simDays.length - 1].payload) : null;
    const rankList = latest
      ? latest.shops.map((s: any) => ({ ...s, name: nameById.get(s.shopId) || s.name })).sort((a: any, b: any) => b.revenue - a.revenue)
      : [];
    const myRank = myShop ? rankList.findIndex((s: any) => s.shopId === myShop.id) + 1 : 0;

    const myProducts = myShop
      ? await prisma.product.findMany({
          where: { shopId: myShop.id },
          include: { skus: true },
          orderBy: { salesCount: 'desc' },
        })
      : [];

    const myCats = new Set(myProducts.map((p) => p.categoryId));
    const allProducts = await prisma.product.findMany({ where: { status: 'ACTIVE' }, include: { skus: true } });
    const categoryAvg = Array.from(myCats).map((cat) => {
      const list = allProducts.filter((p) => p.categoryId === cat);
      const avg = (arr: any[]) => (arr.length ? round2(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);
      const mine = list.filter((p) => myShop && p.shopId === myShop.id).flatMap((p) => p.skus.map((s) => s.price));
      const others = list.filter((p) => !myShop || p.shopId !== myShop.id).flatMap((p) => p.skus.map((s) => s.price));
      return { category: cat, myAvgPrice: avg(mine), marketAvgPrice: avg(others) };
    });

    // 最近 5 天的事件流（含新品）
    const feed = simDays
      .slice(-5)
      .reverse()
      .flatMap((d) => {
        const p = JSON.parse(d.payload);
        const rows = (p.events || []).map((e: any) => ({ day: d.day, date: d.date, kind: e.type, text: e.text }));
        (p.newProducts || []).forEach((np: any) => rows.push({ day: d.day, date: d.date, kind: 'newProduct', text: `${np.shopName} 上新「${np.title}」¥${np.price}` }));
        return rows;
      })
      .slice(0, 8);

    const board = await weekBoard();
    const myWeek = myShop ? board.classShops.find((s) => s.shopId === myShop.id) || board.shops.find((s) => s.shopId === myShop.id) : null;

    successResponse(res, {
      day: state.day,
      simDate: state.simDate.toISOString().slice(0, 10),
      ticks: state.ticks,
      dayCount: simDays.length,
      history,
      feed,
      market: latest
        ? { gmv: latest.marketGmv, orders: latest.marketOrders, day: latest.day, date: latest.date, seasonFactor: latest.seasonFactor, promoFactor: latest.promoFactor }
        : { gmv: 0, orders: 0, seasonFactor: 1, promoFactor: 1 },
      rank: rankList.map((s: any, i: number) => ({ rank: i + 1, shopId: s.shopId, name: s.name, revenue: s.revenue, units: s.units, avgPrice: s.avgPrice, isMine: !!myShop && s.shopId === myShop.id })),
      myShop: myShop ? { id: myShop.id, name: myShop.name, rank: myRank, totalShops: rankList.length } : null,
      myProducts: myProducts.map((p: any) => ({
        id: p.id, title: p.title, status: p.status, salesCount: p.salesCount, viewCount: p.viewCount,
        price: p.skus.length ? Math.min(...p.skus.map((s: any) => s.price)) : 0,
        stock: p.skus.reduce((a: number, s: any) => a + s.stock, 0),
      })),
      categoryAvg,
      weekInfo: {
        week: board.week,
        totalWeeks: board.totalWeeks,
        startDay: board.startDay,
        endDay: board.endDay,
        marketGmv: board.marketGmv,
        classCount: board.classShops.length,
        complete: board.endDay - board.startDay + 1 >= 7,
        my: myWeek
          ? { revenue: myWeek.revenue, units: myWeek.units, rank: myWeek.rank, classRank: (myWeek as any).classRank || null }
          : null,
      },
    });
  } catch (error) {
    console.error('读取沙盘状态失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

/** 推进 step 天，返回每天的快照（供 tick / class-tick 复用） */
async function advanceDays(raw: unknown) {
  const step = clamp(Number(raw ?? 1), 1, 14);
  {
    const state = await ensureState();

    const shops = await prisma.shop.findMany({ where: { status: 'ACTIVE' }, include: { owner: { select: { username: true } } } });
    const products = await prisma.product.findMany({
      where: { status: 'ACTIVE' },
      include: { skus: true, shop: true },
    });

    if (!products.length) throw new Error('没有在售商品，无法推演');

    const cats = Array.from(new Set(products.map((p) => p.categoryId)));
    const npcShops = shops.filter((s) => /^npc/i.test(s.owner?.username || ''));

    const created: any[] = [];
    let day = state.day;
    let simDate = new Date(state.simDate);

    for (let s = 0; s < step; s += 1) {
      day += 1;
      simDate = new Date(simDate.getTime() + 86400000);
      const month = simDate.getMonth() + 1;
      const season = SEASON[month] ?? 1;
      const calendarPromo = PROMO[`${month}-${simDate.getDate()}`] ?? 1;

      // 市场事件
      const recent = await recentEventTypes(3);
      const { events, promoMul, catMul, catPriceMul } = rollEvents(cats, recent);
      if (calendarPromo > 1.5) {
        events.push({ type: 'calendar', text: `节点大促：${month} 月 ${simDate.getDate()} 日成交系数 ×${calendarPromo}` });
      }
      const promo = calendarPromo * promoMul;

      // NPC 上新（每天最多一个）
      const newProducts: any[] = [];
      if (npcShops.length && Math.random() < 0.35) {
        const shop = pick(npcShops);
        try {
          const np = await launchNpcProduct(shop, day);
          const full = await prisma.product.findUnique({ where: { id: np.id }, include: { skus: true, shop: true } });
          if (full) products.push(full as any);
          newProducts.push(np);
        } catch (e) {
          console.error('NPC 上新失败:', e);
        }
      }

      // 竞品均价（按类目）
      const byCat = new Map<string, number[]>();
      for (const p of products) {
        for (const sku of p.skus) {
          const list = byCat.get(p.categoryId) || [];
          list.push(sku.price);
          byCat.set(p.categoryId, list);
        }
      }

      const shopAgg = new Map<string, { revenue: number; units: number; prices: number[] }>();

      for (const p of products) {
        const strategy = strategyOf(p.shopId);
        const reputation = reputationOf(p.shop);
        const catPrices = (byCat.get(p.categoryId) || []).filter((x) => x > 0);
        const marketAvg = catPrices.length ? catPrices.reduce((a, b) => a + b, 0) / catPrices.length : 0;
        const pricePressure = catPriceMul.get(p.categoryId) || 1;
        const demandMul = promo * (catMul.get(p.categoryId) || 1);

        for (const sku of p.skus) {
          const cost = sku.costPrice || sku.price * 0.6;
          const target = (cost * (1 + strategy) * 0.72 + (marketAvg || cost * 1.3) * 0.28) * pricePressure;
          const price = round2(clamp(target, cost * 1.05, cost * 2.6));

          const basePrice = cost * 1.28;
          const elasticity = clamp((basePrice / price) ** 1.4, 0.45, 2.2);
          const base = 6 * season * demandMul * reputation * elasticity;
          const demand = Math.max(0, Math.round(base * (0.75 + Math.random() * 0.6)));
          const sold = Math.min(demand, sku.stock);
          const revenue = round2(sold * price);

          const nextStock = sku.stock - sold <= 10 ? sku.stock - sold + 40 : sku.stock - sold;

          await prisma.productSKU.update({ where: { id: sku.id }, data: { price, stock: nextStock } });
          sku.price = price;
          sku.stock = nextStock;

          if (sold > 0) {
            await prisma.product.update({
              where: { id: p.id },
              data: { salesCount: { increment: sold }, viewCount: { increment: demand } },
            });
            p.salesCount += sold;
            p.viewCount += demand;
          }

          const agg = shopAgg.get(p.shopId) || { revenue: 0, units: 0, prices: [] };
          agg.revenue = round2(agg.revenue + revenue);
          agg.units += sold;
          agg.prices.push(price);
          shopAgg.set(p.shopId, agg);
        }
      }

      const shopRows = Array.from(shopAgg.entries()).map(([shopId, v]) => {
        const shop = shops.find((x) => x.id === shopId) || products.find((p) => p.shopId === shopId)?.shop;
        return {
          shopId,
          name: shop ? shop.name : '未命名店铺',
          category: shop ? shop.category : '',
          revenue: v.revenue,
          units: v.units,
          avgPrice: v.prices.length ? round2(v.prices.reduce((a, b) => a + b, 0) / v.prices.length) : 0,
        };
      });

      const marketGmv = round2(shopRows.reduce((a, b) => a + b.revenue, 0));
      const marketOrders = shopRows.reduce((a, b) => a + b.units, 0);
      const payload = JSON.stringify({
        day,
        date: simDate.toISOString().slice(0, 10),
        seasonFactor: round2(season),
        promoFactor: round2(promo),
        marketGmv,
        marketOrders,
        events,
        newProducts,
        shops: shopRows,
      });

      const row = await prisma.simDay.upsert({
        where: { day },
        create: { day, date: simDate.toISOString().slice(0, 10), payload },
        update: { date: simDate.toISOString().slice(0, 10), payload },
      });
      created.push({ day, date: row.date, marketGmv, marketOrders, events, newProducts });
    }

    await prisma.simState.update({ where: { id: 1 }, data: { day, simDate, ticks: { increment: 1 } } });

    return { day, simDate: simDate.toISOString().slice(0, 10), advanced: step, days: created };
  }
}

/** 周榜：按每 7 天一个窗口聚合各班学生店的营收 */
async function weekBoard(weekNo?: number) {
  const rows = await prisma.simDay.findMany({ orderBy: { day: 'asc' } });
  if (!rows.length) {
    return { week: 0, totalWeeks: 0, startDay: 0, endDay: 0, marketGmv: 0, marketOrders: 0, shops: [] as any[] };
  }
  const shops = await prisma.shop.findMany({ include: { owner: { select: { username: true, nickname: true } } } });
  const ownerById = new Map(shops.map((s) => [s.id, s.owner]));
  const totalWeeks = Math.ceil(rows[rows.length - 1].day / 7);
  const week = clamp(Number(weekNo || totalWeeks), 1, totalWeeks);
  const startDay = (week - 1) * 7 + 1;
  const endDay = week * 7;

  const agg = new Map<string, { revenue: number; units: number; prices: number[]; name: string }>();
  let marketGmv = 0;
  let marketOrders = 0;
  for (const row of rows) {
    if (row.day < startDay || row.day > endDay) continue;
    const p = JSON.parse(row.payload);
    marketGmv = round2(marketGmv + (p.marketGmv || 0));
    marketOrders += p.marketOrders || 0;
    for (const s of p.shops || []) {
      const cur = agg.get(s.shopId) || { revenue: 0, units: 0, prices: [], name: s.name };
      cur.revenue = round2(cur.revenue + s.revenue);
      cur.units += s.units;
      cur.prices.push(s.avgPrice);
      cur.name = s.name;
      agg.set(s.shopId, cur);
    }
  }

  const list = Array.from(agg.entries())
    .map(([shopId, v]) => {
      const owner = ownerById.get(shopId);
      const username = owner?.username || '';
      return {
        shopId,
        name: v.name,
        owner: username,
        nickname: owner?.nickname || '',
        isNpc: /^npc/i.test(username),
        revenue: v.revenue,
        units: v.units,
        avgPrice: v.prices.length ? round2(v.prices.reduce((a, b) => a + b, 0) / v.prices.length) : 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const shopsRanked = list.map((s, i) => ({ ...s, rank: i + 1 }));
  const classRanked = shopsRanked.filter((s) => !s.isNpc).map((s, i) => ({ ...s, classRank: i + 1 }));

  return {
    week,
    totalWeeks,
    startDay,
    endDay: Math.min(endDay, rows[rows.length - 1].day),
    marketGmv,
    marketOrders,
    shops: shopsRanked,
    classShops: classRanked,
  };
}

/** 推进仿真：?days=1 或 7 */
router.post('/tick', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const r = await advanceDays(req.body?.days ?? req.query.days ?? 1);
    successResponse(res, r);
  } catch (error: any) {
    console.error('推进沙盘失败:', error);
    if (String(error?.message || '').includes('没有在售商品')) return errorResponse(res, 'NOT_FOUND', '没有在售商品，无法推演', 400);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

/** 教师端：一键把整个班推进 N 天（管理员） */
router.post('/class-tick', authMiddleware, async (req: AuthRequest, res) => {
  try {
    if (String(req.user!.role).toLowerCase() !== 'admin') return errorResponse(res, 'FORBIDDEN', '只有教师端可以一键推进全班', 403);
    const r = await advanceDays(req.body?.days ?? 1);
    const board = await weekBoard();
    successResponse(res, {
      ...r,
      week: board.week,
      totalWeeks: board.totalWeeks,
      classShops: board.classShops,
      classCount: board.classShops.length,
    });
  } catch (error: any) {
    console.error('班级推进失败:', error);
    if (String(error?.message || '').includes('没有在售商品')) return errorResponse(res, 'NOT_FOUND', '没有在售商品，无法推演', 400);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

/** 周榜：默认最近一周，?week=1 */
router.get('/week', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const board = await weekBoard(Number(req.query.week) || undefined);
    const myShop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    let mine = null;
    if (myShop) {
      const prev = board.week > 1 ? await weekBoard(board.week - 1) : null;
      const comparable = !!prev && board.endDay - board.startDay + 1 === 7 && prev.endDay - prev.startDay + 1 === 7;
      const cur = board.classShops.find((s) => s.shopId === myShop.id) || board.shops.find((s) => s.shopId === myShop.id);
      const prevRow = prev ? prev.shops.find((s) => s.shopId === myShop.id) : null;
      if (cur) {
        mine = {
          ...cur,
          deltaRevenue: comparable && prevRow ? round2(cur.revenue - prevRow.revenue) : null,
          deltaRank: comparable && prevRow ? prevRow.rank - cur.rank : null,
        };
      }
    }
    successResponse(res, { ...board, my: mine });
  } catch (error) {
    console.error('读取周榜失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

/** 重置沙盘时钟（不清商品数据） */
router.post('/reset', authMiddleware, async (req: AuthRequest, res) => {
  try {
    await prisma.simDay.deleteMany({});
    await ensureState();
    await prisma.simState.update({ where: { id: 1 }, data: { day: 0, simDate: new Date(), ticks: 0 } });
    successResponse(res, { day: 0 });
  } catch (error) {
    console.error('重置沙盘失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;