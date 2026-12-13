/**
 * 演示数据补全：商家2/3 的店铺、买家2/3、过去 14 天的订单流水、评价、商家入账
 * 依赖：先跑 prisma/seed.ts（类目/账号）与 scripts/npc-seed.mjs（12 家 NPC 店）
 * 用法：npx tsx scripts/demo-fill.mjs
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const SEED = 20261213;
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
const randInt = (a, b) => Math.floor(rng() * (b - a + 1)) + a;
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const round2 = (n) => Math.round(n * 100) / 100;
const DAY = 86400000;

function svgTile(text, c1, c2) {
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><text x="300" y="320" font-family="PingFang SC,Microsoft YaHei,sans-serif" font-size="56" fill="#ffffff" fill-opacity="0.92" text-anchor="middle">${text}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
}
const PALETTE = {
  服装: ['#e8804a', '#c2452f'],
  食品: ['#e8b04a', '#b5772f'],
  美妆: ['#d95f8a', '#8e3560'],
  数码: ['#4a7ae8', '#2f4ec2'],
};

async function ensureUser(username, password, nickname, role, balance) {
  const exist = await prisma.user.findUnique({ where: { username } });
  if (exist) return exist;
  return prisma.user.create({
    data: { username, password: bcrypt.hashSync(password, 10), nickname, role, balance },
  });
}

async function ensureAddress(userId, name) {
  const exist = await prisma.address.findFirst({ where: { userId } });
  if (exist) return exist;
  return prisma.address.create({
    data: {
      userId, name, phone: '138' + randInt(10000000, 99999999),
      province: '浙江省', city: '杭州市', district: '西湖区',
      detail: '文三路 ' + randInt(1, 300) + ' 号', isDefault: true,
    },
  });
}

async function ensureShop(ownerId, name, categoryId, catName, description) {
  const exist = await prisma.shop.findUnique({ where: { ownerId } });
  if (exist) return exist;
  return prisma.shop.create({
    data: {
      ownerId, name, category: categoryId, description, deposit: 3000, status: 'ACTIVE',
      dsrDescription: round2(4.5 + rng() * 0.5), dsrService: round2(4.4 + rng() * 0.6),
      dsrLogistics: round2(4.3 + rng() * 0.7), creditScore: randInt(85, 100),
    },
  });
}

async function main() {
  const cats = await prisma.category.findMany();
  const catByName = new Map(cats.map((c) => [c.name, c]));
  if (!catByName.size) throw new Error('没有类目，先跑 prisma/seed.ts');

  // 商家 2 / 3
  const m2 = await ensureUser('merchant2', 'merchant123', '山野掌柜', 'merchant', 100000);
  const m3 = await ensureUser('merchant3', 'merchant123', '极客仓管', 'merchant', 100000);
  const shop2 = await ensureShop(m2.id, '山野零食铺', catByName.get('食品').id, '食品', '云南山里的小零食，产地直发');
  const shop3 = await ensureShop(m3.id, '极客配件仓', catByName.get('数码').id, '数码', '数码配件一站式采购');
  console.log('店铺：', shop2.name, shop3.name);

  // 买家 2 / 3
  const b2 = await ensureUser('buyer2', 'buyer123', '李同学', 'buyer', 88000);
  const b3 = await ensureUser('buyer3', 'buyer123', '陈同学', 'buyer', 66000);
  await ensureAddress(b2.id, '李同学');
  await ensureAddress(b3.id, '陈同学');

  // 给商家店铺补商品
  const fillProducts = [
    { shop: shop2, cat: '食品', items: [['云南鲜花饼 8 枚装', 39.9, 16], ['古法红糖麻花 500g', 26.8, 11]] },
    { shop: shop3, cat: '数码', items: [['65W 氮化镓充电器', 89, 42], ['磁吸手机支架', 45, 20]] },
  ];
  for (const g of fillProducts) {
    const count = await prisma.product.count({ where: { shopId: g.shop.id } });
    if (count > 1) continue;
    for (const [title, price, cost] of g.items) {
      const cat = catByName.get(g.cat);
      const p = await prisma.product.create({
        data: {
          shopId: g.shop.id, title, subtitle: g.cat + '精选', categoryId: cat.id, brand: g.shop.name.slice(0, 2),
          mainImages: JSON.stringify([svgTile(title.slice(0, 6), ...PALETTE[g.cat])]),
          description: `${title}，${g.cat}类目演示商品。`,
          status: 'ACTIVE',
          skus: { create: [{ name: '标准款', price, costPrice: cost, stock: randInt(50, 200), specs: JSON.stringify({ 规格: '标准' }) }] },
        },
        include: { skus: true },
      });
      await prisma.product.update({ where: { id: p.id }, data: { viewCount: randInt(100, 900) } });
    }
  }

  // 清空历史订单（只清本脚本造成的演示订单：全部订单重置更干净）
  await prisma.review.deleteMany({});
  await prisma.orderItem.deleteMany({});
  await prisma.transaction.deleteMany({});
  await prisma.order.deleteMany({});

  // 所有在售商品，按店铺分组
  const products = await prisma.product.findMany({
    where: { status: 'ACTIVE' },
    include: { skus: true, shop: true, category: true },
  });
  const usable = products.filter((p) => p.skus.length && p.skus.some((s) => s.stock > 0));
  console.log('可下单商品数：', usable.length);

  const mainShop = await prisma.shop.findFirst({ where: { name: '测试旗舰店' } });
  const mainProducts = usable.filter((p) => p.shopId === (mainShop && mainShop.id));
  const otherProducts = usable.filter((p) => p.shopId !== (mainShop && mainShop.id));
  const buyers = [await prisma.user.findUnique({ where: { username: 'buyer1' } }), b2, b3];
  const addrs = [];
  for (const b of buyers) addrs.push(await ensureAddress(b.id, b.nickname));

  // 生成 14 天订单
  let seq = 0;
  const today = new Date();
  const createdReviews = [];
  for (let d = 13; d >= 0; d -= 1) {
    const day = new Date(today.getTime() - d * DAY);
    const ordersToday = randInt(5, 9);
    for (let k = 0; k < ordersToday; k += 1) {
      const p = (mainProducts.length && rng() < 0.45) ? pick(mainProducts) : pick(otherProducts);
      const sku = p.skus.find((s) => s.stock > 0);
      const qty = randInt(1, 2);
      const total = round2(sku.price * qty);
      const shipping = total >= 88 ? 0 : 10;
      const commission = round2(total * (p.category.commissionRate || 0.05));
      // 不能落到未来：最晚到当前时间前 10 分钟
      const createdAt = new Date(Math.min(
        day.getTime() + randInt(0, 20) * 3600000,
        Date.now() - 10 * 60000,
      ));
      // 状态分布：越早越接近完成
      let status;
      if (d > 10) status = rng() < 0.8 ? 'COMPLETED' : 'CANCELLED';
      else if (d > 6) status = pick(['COMPLETED', 'RECEIVED', 'REFUNDED', 'CANCELLED']);
      else if (d > 2) status = pick(['RECEIVED', 'SHIPPED', 'PAID', 'REFUNDING']);
      else status = rng() < 0.35 ? 'RECEIVED' : pick(['PAID', 'SHIPPED', 'PENDING_PAYMENT']);

      const bidx = randInt(0, 2);
      const buyer = buyers[bidx];
      const addr = addrs[bidx];
      seq += 1;
      const ymd = createdAt.toISOString().slice(0, 10).replace(/-/g, '');
      const orderNo = `SO${ymd}${String(seq).padStart(6, '0')}`;
      const paid = status !== 'PENDING_PAYMENT' && status !== 'CANCELLED';
      const shipped = ['SHIPPED', 'RECEIVED', 'COMPLETED', 'REFUNDING', 'REFUNDED'].includes(status);
      const done = ['RECEIVED', 'COMPLETED', 'REFUNDED'].includes(status);

      const order = await prisma.order.create({
        data: {
          orderNo, buyerId: buyer.id, shopId: p.shopId,
          totalAmount: total, discountAmount: 0, shippingFee: shipping,
          payAmount: round2(total + shipping), commission, status,
          shippingAddress: JSON.stringify({
            name: addr.name, phone: addr.phone, province: addr.province,
            city: addr.city, district: addr.district, detail: addr.detail,
          }),
          createdAt,
          payTime: paid ? new Date(createdAt.getTime() + 3600000) : null,
          shippingTime: shipped ? new Date(createdAt.getTime() + 2 * 3600000) : null,
          trackingNo: shipped ? 'SF' + randInt(100000000, 999999999) : null,
          shippingCompany: shipped ? '顺丰速运' : null,
          receiveTime: done ? new Date(createdAt.getTime() + randInt(24, 72) * 3600000) : null,
          items: {
            create: [{
              productId: p.id, skuId: sku.id, productName: p.title, skuName: sku.name,
              price: sku.price, quantity: qty, totalAmount: total,
            }],
          },
        },
      });

      // 销量/浏览量
      if (paid) {
        await prisma.product.update({ where: { id: p.id }, data: { salesCount: { increment: qty } } });
        await prisma.shop.update({ where: { id: p.shopId }, data: { totalSales: { increment: qty } } });
      }

      // 商家入账 + 流水
      if (done && status !== 'REFUNDED') {
        const income = round2(order.payAmount - commission);
        const owner = await prisma.user.findUnique({ where: { id: p.shop.ownerId } });
        await prisma.user.update({ where: { id: owner.id }, data: { balance: { increment: income } } });
        await prisma.transaction.create({
          data: {
            userId: owner.id, type: 'income', amount: income,
            balance: round2(owner.balance + income), relatedId: order.id,
            description: `订单收入 ${order.orderNo}`, createdAt: order.receiveTime || createdAt,
          },
        });
      }

      // 买家支出流水
      if (paid) {
        await prisma.transaction.create({
          data: {
            userId: buyer.id, type: 'expense', amount: -order.payAmount,
            balance: 0, relatedId: order.id, description: `支付订单 ${order.orderNo}`,
            createdAt: order.payTime || createdAt,
          },
        });
      }

      // 评价（已收货/完成，约 60%）
      if (['RECEIVED', 'COMPLETED'].includes(status) && rng() < 0.6) {
        createdReviews.push({
          orderId: order.id, productId: p.id, buyerId: buyer.id, shopId: p.shopId,
          rating: pick([5, 5, 4, 4, 3]),
          content: pick([
            '包装很用心，实物和图片一致，会回购。',
            '发货速度快，第二天就到了。',
            '性价比不错，日常用够了。',
            '质量比预期好，卖家服务态度也好。',
            '有点小瑕疵，但整体还可以。',
          ]),
        });
      }
    }
  }

  for (const r of createdReviews) {
    await prisma.review.create({ data: r }).catch(() => null);
  }

  // 留两家待审核店铺，方便演示平台审核流程
  const pendingShops = await prisma.shop.findMany({ where: { OR: [{ name: { contains: '铺11' } }, { name: { contains: '铺12' } }] } });
  for (const s of pendingShops) {
    await prisma.shop.update({ where: { id: s.id }, data: { status: 'PENDING' } });
  }

  // 浏览量补齐：让商品排行有浏览数据
  const allP = await prisma.product.findMany({ select: { id: true, salesCount: true } });
  for (const p of allP) {
    await prisma.product.update({ where: { id: p.id }, data: { viewCount: { increment: p.salesCount * randInt(15, 40) + randInt(30, 160) } } });
  }

  // 汇总
  const [orderCount, gmv, reviewCount, shopCount, productCount, userCount] = await Promise.all([
    prisma.order.count(),
    prisma.order.aggregate({ _sum: { payAmount: true }, where: { status: { in: ['RECEIVED', 'COMPLETED'] } } }),
    prisma.review.count(),
    prisma.shop.count(),
    prisma.product.count(),
    prisma.user.count(),
  ]);

  console.log(`✅ 演示数据完成：用户 ${userCount} / 店铺 ${shopCount} / 商品 ${productCount} / 订单 ${orderCount} / 评价 ${reviewCount}`);
  console.log(`已收货 GMV：¥${round2(gmv._sum.payAmount || 0)}`);
  await prisma.$disconnect();
}

main().catch(async (e) => { console.error('演示数据生成失败：', e); await prisma.$disconnect(); process.exit(1); });



