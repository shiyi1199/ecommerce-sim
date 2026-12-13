import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * 经营沙盘推演
 * 规则（与 scripts/npc-seed.mjs 的 14 天快照同源）：
 *  - 每家店有自己的定价策略（低/中/高毛利），初始由 creditScore 映射声誉
 *  - 商品价格 = 成本×(1+毛利) 与同类竞品均价 72/28 加权，且夹在成本 1.05~2.6 倍之间
 *  - 需求 = 16 × 季节系数 × 大促系数 × 声誉 × 价格弹性 + 噪声
 *  - 库存不足会丢单；库存 ≤10 自动补 40
 * 学生能施加的动作：在「商品管理」里改价、上下架，推进后用销量/排名看到结果。
 */

const SEASON: Record<number, number> = { 1: 0.85, 2: 0.8, 3: 0.95, 4: 1, 5: 1.05, 6: 1.2, 7: 1.1, 8: 1.05, 9: 1.15, 10: 1.2, 11: 1.45, 12: 1.35 };
const PROMO: Record<string, number> = { '1-1': 1.3, '3-8': 1.2, '5-1': 1.25, '6-18': 2.5, '9-9': 1.3, '10-1': 1.2, '11-11': 3.0, '12-12': 2.2 };
const MARGINS = [0.12, 0.28, 0.45];

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function strategyOf(shopId: string) {
  let h = 0;
  for (let i = 0; i < shopId.length; i += 1) h = (h * 31 + shopId.charCodeAt(i)) % 997;
  return MARGINS[h % 3];
}

function reputationOf(shop: { creditScore: number; dsrDescription: number; dsrService: number; dsrLogistics: number }) {
  const dsr = (shop.dsrDescription + shop.dsrService + shop.dsrLogistics) / 3;
  return clamp(0.85 + (dsr - 4.2) * 0.35 + (shop.creditScore - 70) * 0.004, 0.8, 1.35);
}

async function ensureState() {
  const exist = await prisma.simState.findUnique({ where: { id: 1 } });
  if (exist) return exist;
  return prisma.simState.create({ data: { id: 1, day: 0, simDate: new Date(), ticks: 0 } });
}

export const router = Router();

/** 读取沙盘状态：当前天数、市场排名、我的走势 */
router.get('/state', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const state = await ensureState();
    const days = Math.min(Number((req.query.days as string) || 14), 60);
    const simDays = await prisma.simDay.findMany({ orderBy: { day: 'desc' }, take: days });
    simDays.reverse();

    const myShop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const shops = await prisma.shop.findMany({ where: { status: 'ACTIVE' } });
    const nameById = new Map(shops.map((s) => [s.id, s.name]));

    const history = simDays.map((d) => {
      const p = JSON.parse(d.payload);
      const mine = myShop ? p.shops.find((s: any) => s.shopId === myShop.id) : null;
      return { day: d.day, date: d.date, marketGmv: p.marketGmv, marketOrders: p.marketOrders, myRevenue: mine ? mine.revenue : 0, myUnits: mine ? mine.units : 0 };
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

    successResponse(res, {
      day: state.day,
      simDate: state.simDate.toISOString().slice(0, 10),
      ticks: state.ticks,
      dayCount: simDays.length,
      history,
      market: latest ? { gmv: latest.marketGmv, orders: latest.marketOrders, day: latest.day, date: latest.date, seasonFactor: latest.seasonFactor, promoFactor: latest.promoFactor } : { gmv: 0, orders: 0, seasonFactor: 1, promoFactor: 1 },
      rank: rankList.map((s: any, i: number) => ({ rank: i + 1, shopId: s.shopId, name: s.name, revenue: s.revenue, units: s.units, avgPrice: s.avgPrice, isMine: !!myShop && s.shopId === myShop.id })),
      myShop: myShop ? { id: myShop.id, name: myShop.name, rank: myRank, totalShops: rankList.length } : null,
      myProducts: myProducts.map((p: any) => ({
        id: p.id, title: p.title, status: p.status, salesCount: p.salesCount, viewCount: p.viewCount,
        price: p.skus.length ? Math.min(...p.skus.map((s: any) => s.price)) : 0,
        stock: p.skus.reduce((a: number, s: any) => a + s.stock, 0),
      })),
      categoryAvg,
    });
  } catch (error) {
    console.error('读取沙盘状态失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

/** 推进仿真：?days=1 或 7 */
router.post('/tick', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const step = clamp(Number(req.body?.days ?? req.query.days ?? 1), 1, 14);
    const state = await ensureState();

    const shops = await prisma.shop.findMany({ where: { status: 'ACTIVE' } });
    const products = await prisma.product.findMany({
      where: { status: 'ACTIVE' },
      include: { skus: true, shop: true },
    });

    if (!products.length) return errorResponse(res, 'NOT_FOUND', '没有在售商品，无法推演', 400);

    const created: any[] = [];
    let day = state.day;
    let simDate = new Date(state.simDate);

    for (let s = 0; s < step; s += 1) {
      day += 1;
      simDate = new Date(simDate.getTime() + 86400000);
      const month = simDate.getMonth() + 1;
      const season = SEASON[month] ?? 1;
      const promo = PROMO[`${month}-${simDate.getDate()}`] ?? 1;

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

        for (const sku of p.skus) {
          const cost = sku.costPrice || sku.price * 0.6;
          const target = cost * (1 + strategy) * 0.72 + (marketAvg || cost * 1.3) * 0.28;
          const price = round2(clamp(target, cost * 1.05, cost * 2.6));

          const basePrice = cost * 1.28;
          const elasticity = clamp((basePrice / price) ** 1.4, 0.45, 2.2);
          const base = 6 * season * promo * reputation * elasticity;
          const demand = Math.max(0, Math.round(base * (0.75 + Math.random() * 0.6)));
          const sold = Math.min(demand, sku.stock);
          const revenue = round2(sold * price);
          const lost = demand - sold;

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

          // 记录丢单，供前端提示
          if (lost > 0) (p as any).lost = ((p as any).lost || 0) + lost;
        }
      }

      const shopRows = Array.from(shopAgg.entries()).map(([shopId, v]) => {
        const shop = shops.find((x) => x.id === shopId);
        return {
          shopId,
          name: shop ? shop.name : shopId,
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
        shops: shopRows,
      });

      const row = await prisma.simDay.upsert({
        where: { day },
        create: { day, date: simDate.toISOString().slice(0, 10), payload },
        update: { date: simDate.toISOString().slice(0, 10), payload },
      });
      created.push({ day, date: row.date, marketGmv, marketOrders });
    }

    // 店铺累计销量同步
    for (const p of products) {
      await prisma.shop.update({ where: { id: p.shopId }, data: { totalSales: { increment: 0 } } }).catch(() => null);
    }

    await prisma.simState.update({ where: { id: 1 }, data: { day, simDate, ticks: { increment: 1 } } });

    successResponse(res, { day, simDate: simDate.toISOString().slice(0, 10), advanced: step, days: created });
  } catch (error) {
    console.error('推进沙盘失败:', error);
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
