/**
 * NPC 商家生成器（Python 版 npc_merchant.py 的 Node 移植 + 直接入库）
 * 为什么移植：本机没有 python3，WorkBuddy 的脚本跑不起来，改成 Node 版，
 * 逻辑（定价 = 成本×(1+利润率) 并按同类竞品均价 72/28 加权、低库存补货、季节/大促系数）保持一致。
 *
 * 用法：在 后端 目录执行 `node scripts/npc-seed.mjs`
 * 产出：
 *   1) 12 家 NPC 店铺 + 12 个商家账号（npc01~npc12 / npc123456）+ 每店 2~4 个在售商品写入 dev.db
 *   2) 14 天竞品快照写到 ../mock-data/npc-snapshot.json
 */
import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const SEED = 20261209;
const DAYS = 14;

// mulberry32：可复现 PRNG
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = makeRng(SEED);
const randInt = (min, max) => Math.floor(rng() * (max - min + 1)) + min;
const uniform = (min, max) => min + rng() * (max - min);
const round2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hex = (len) => Array.from({ length: len }, () => Math.floor(rng() * 16).toString(16)).join('');
const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(rng() * 4)).toString(16)}${hex(3)}-${hex(12)}`;

const SEASON = { 1: 0.85, 2: 0.8, 3: 0.95, 4: 1, 5: 1.05, 6: 1.2, 7: 1.1, 8: 1.05, 9: 1.15, 10: 1.2, 11: 1.45, 12: 1.35 };
const PROMO = { '1-1': 1.3, '3-8': 1.2, '5-1': 1.25, '6-18': 2.5, '9-9': 1.3, '10-1': 1.2, '11-11': 3.0, '12-12': 2.2 };
const MARGINS = { low: 0.12, mid: 0.28, high: 0.45 };
const PREFIXES = ['星海', '悦购', '优选', '邻家', '启航', '云集', '拾光', '森屿'];
const CAT_NAMES = ['服装', '食品', '美妆', '数码']; // 对应诸葛虾 seed 的 6 个类目
const CAT_DISPLAY = { 服装: '女装', 食品: '零食', 美妆: '美妆', 数码: '数码配件' };

const PALETTE = { 服装: ['#e8804a', '#c2452f'], 食品: ['#e8b04a', '#b5772f'], 美妆: ['#d95f8a', '#8e3560'], 数码: ['#4a7ae8', '#2f4ec2'] };
function svgTile(text, catName) {
  const [c1, c2] = PALETTE[catName] || ['#7a8ba8', '#4a5a72'];
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><text x="300" y="320" font-family="PingFang SC,Microsoft YaHei,sans-serif" font-size="54" fill="#ffffff" fill-opacity="0.92" text-anchor="middle">${text}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
}
const main = async () => {
  const cats = await prisma.category.findMany();
  const catByName = new Map(cats.map((c) => [c.name, c]));
  const merchantPwd = bcrypt.hashSync('npc123456', 10);

  const shops = [];
  for (let i = 0; i < 12; i += 1) {
    const catName = CAT_NAMES[i % CAT_NAMES.length];
    const cat = catByName.get(catName);
    if (!cat) throw new Error(`缺少类目 ${catName}，先跑 prisma/seed.ts`);
    const prefix = PREFIXES[i % PREFIXES.length];
    const strategy = Object.keys(MARGINS)[i % 3];
    const username = `npc${String(i + 1).padStart(2, '0')}`;
    const shopName = `${prefix}${CAT_DISPLAY[catName]}铺${String(i + 1).padStart(2, '0')}`;

    const existUser = await prisma.user.findUnique({ where: { username } });
    if (existUser) { console.log(`跳过 ${username}（已存在）`); continue; }

    const user = await prisma.user.create({
      data: {
        username,
        password: merchantPwd,
        nickname: shopName,
        role: 'merchant',
        balance: round2(uniform(30000, 80000)),
      },
    });

    const shop = await prisma.shop.create({
      data: {
        ownerId: user.id,
        name: shopName,
        category: cat.id,
        description: `NPC 竞品店铺，主营${catName}，由脚本自动生成（策略：${strategy}）。`,
        deposit: 5000,
        status: 'ACTIVE',
        dsrDescription: Math.round(uniform(4.2, 5.0) * 10) / 10,
        dsrService: Math.round(uniform(4.2, 5.0) * 10) / 10,
        dsrLogistics: Math.round(uniform(4.2, 5.0) * 10) / 10,
        creditScore: randInt(70, 100),
        totalSales: 0,
      },
    });

    const products = [];
    const productCount = randInt(2, 4);
    for (let j = 0; j < productCount; j += 1) {
      const cost = round2(uniform(20, 200));
      const margin = clamp(MARGINS[strategy] + uniform(-0.05, 0.05), 0.08, 0.6);
      const basePrice = round2(cost * (1 + margin));
      const price = round2(clamp(basePrice, cost * 1.05, cost * 2.6));
      const stock = randInt(20, 100);
      const pid = uuid();
      const product = await prisma.product.create({
        data: {
          id: pid,
          shopId: shop.id,
          title: `${shopName}·${CAT_DISPLAY[catName]}精选${j + 1}`,
          subtitle: 'NPC 自动生成商品',
          categoryId: cat.id,
          brand: prefix,
          mainImages: JSON.stringify([svgTile(catName + "精选" + (j + 1), catName)]),
          detailImages: JSON.stringify([svgTile(CAT_DISPLAY[catName] + '详情', catName)]),
          description: `${catName}类目 NPC 商品，用于竞品模拟与教学演示。`,
          status: 'ACTIVE',
          salesCount: randInt(10, 80),
          viewCount: randInt(80, 500),
          skus: {
            create: [{
              id: uuid(),
              name: `${catName}标准款`,
              price,
              costPrice: cost,
              stock,
              specs: JSON.stringify({ 类目: catName, 策略: strategy }),
              barcode: `NPC${String(i + 1).padStart(3, '0')}${String(j + 1).padStart(3, '0')}`,
            }],
          },
        },
        include: { skus: true },
      });
      products.push({ ...product, price, costPrice: cost, stock, strategy });
    }

    const totalSales = products.reduce((s, p) => s + p.salesCount, 0);
    await prisma.shop.update({ where: { id: shop.id }, data: { totalSales } });

    shops.push({ id: shop.id, name: shopName, category: catName, categoryId: cat.id, strategy, products });
    console.log(`已写入 ${shopName}（${username}）商品 ${products.length} 件`);
  }

  // 14 天竞品快照（价格按竞品均价微调 + 季节/大促系数跑销量）
  const seasons = [];
  const start = new Date('2026-12-09T00:00:00Z');
  const state = shops.map((s) => ({
    ...s,
    reputation: round2(uniform(0.85, 1.15)),
    products: s.products.map((p) => ({ ...p, sold: 0, basePrice: p.price })),
  }));

  for (let d = 0; d < DAYS; d += 1) {
    const day = new Date(start.getTime() + d * 86400000);
    const season = SEASON[day.getUTCMonth() + 1] ?? 1;
    const promo = PROMO[`${day.getUTCMonth() + 1}-${day.getUTCDate()}`] ?? 1;
    const shopSnaps = state.map((s) => {
      let revenueToday = 0, soldToday = 0, lostSales = 0;
      const products = s.products.map((p) => {
        // 调价：成本×(1+利润率) 与同类竞品均价 72/28 加权
        const margin = clamp(MARGINS[s.strategy] + uniform(-0.04, 0.04), 0.08, 0.6);
        const competitors = state.filter((x) => x.id !== s.id).flatMap((x) => x.products.filter((q) => q.categoryId === p.categoryId).map((q) => q.price));
        let target = p.costPrice * (1 + margin);
        if (competitors.length) {
          const avg = competitors.reduce((a, b) => a + b, 0) / competitors.length;
          target = target * 0.72 + avg * 0.28;
        }
        p.price = round2(clamp(target, p.costPrice * 1.05, p.costPrice * 2.6));

        const baseDemand = 16 * season * promo * s.reputation;
        const elasticity = clamp((p.basePrice / p.price) ** 1.4, 0.45, 2.2);
        const demand = Math.max(0, Math.round(baseDemand * elasticity + (rng() - 0.5) * 6));
        const sold = Math.min(demand, p.stock);
        p.stock -= sold;
        p.salesCount += sold;
        p.viewCount += demand;
        soldToday += sold;
        lostSales += demand - sold;
        revenueToday += sold * p.price;
        if (p.stock <= 10) p.stock += 40; // 简化补货
        return { id: p.id, skuId: p.skus?.[0]?.id ?? p.skuId, title: p.title, price: round2(p.price), costPrice: p.costPrice, stock: p.stock, soldToday: sold };
      });
      return {
        id: s.id, name: s.name, category: s.category, categoryId: s.categoryId, status: 'ACTIVE', strategy: s.strategy,
        revenueToday: round2(revenueToday), soldToday, lostSales, products,
      };
    });
    seasons.push({ date: day.toISOString().replace('.000Z', 'Z'), seasonFactor: round2(season), promoFactor: round2(promo), shops: shopSnaps });
  }

  const payload = {
    meta: {
      contractVersion: '诸葛虾 2026-12-09 13:30 定稿版',
      generatedAt: new Date().toISOString(),
      note: 'NPC 竞品快照；npc_merchant.py 的 Node 移植版产出，字段对齐后端契约',
    },
    config: { shopCount: shops.length, days: DAYS, startDate: '2026-12-09T00:00:00Z', seed: SEED },
    days: seasons,
  };
  const out = path.resolve('../mock-data/npc-snapshot.json');
  fs.writeFileSync(out, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`快照已写入 ${out}（${DAYS} 天 / ${shops.length} 家店）`);
  await prisma.$disconnect();
};

main().catch(async (e) => { console.error('NPC 生成失败：', e); await prisma.$disconnect(); process.exit(1); });


