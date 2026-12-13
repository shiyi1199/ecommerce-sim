import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse } from '../utils/response.js';

const router = Router();

// 数据大盘
router.get('/dashboard', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { shopId, startDate, endDate } = req.query;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    const where: any = { shopId: shop.id, status: { in: ['RECEIVED', 'COMPLETED'] } };
    if (startDate || endDate) {
      where.receiveTime = {};
      if (startDate) where.receiveTime.gte = new Date(startDate as string);
      if (endDate) where.receiveTime.lte = new Date(endDate as string);
    }

    const orders = await prisma.order.findMany({ where });

    const gmv = orders.reduce((sum, o) => sum + o.payAmount, 0);
    const orderCount = orders.length;
    const avgOrderValue = orderCount > 0 ? gmv / orderCount : 0;
    // 商家已入账收入 = 已收货/完成订单的实付 - 平台佣金
    const income = orders.reduce((sum, o) => sum + (o.payAmount - (o.commission || 0)), 0);

    // 商品数据
    const products = await prisma.product.findMany({
      where: { shopId: shop.id },
      select: { viewCount: true, salesCount: true, status: true }
    });

    const totalViews = products.reduce((sum, p) => sum + p.viewCount, 0);
    const totalSales = products.reduce((sum, p) => sum + p.salesCount, 0);
    const conversionRate = totalViews > 0 ? (totalSales / totalViews) * 100 : 0;

    const [productCount, pendingShip] = await Promise.all([
      prisma.product.count({ where: { shopId: shop.id, status: 'ACTIVE' } }),
      prisma.order.count({ where: { shopId: shop.id, status: 'PAID' } })
    ]);

    successResponse(res, {
      role: req.user!.role,
      shop: { id: shop.id, name: shop.name, category: shop.category, status: shop.status },
      // 前端契约字段
      gmv: Math.round(gmv * 100) / 100,
      orderCount,
      income: Math.round(income * 100) / 100,
      productCount,
      pendingShip,
      // 兼容旧字段
      orders: orderCount,
      visitors: totalViews,
      conversionRate: conversionRate.toFixed(2),
      avgOrderValue: avgOrderValue.toFixed(2)
    });
  } catch (error) {
    console.error('获取数据大盘失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 销售统计
router.get('/sales', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { shopId, groupBy = 'day' } = req.query;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    const orders = await prisma.order.findMany({
      where: { shopId: shop.id, status: { in: ['RECEIVED', 'COMPLETED'] } },
      select: { payAmount: true, receiveTime: true }
    });

    // 按日期分组
    const data: Record<string, number> = {};
    const counts: Record<string, number> = {};
    orders.forEach(order => {
      const date = order.receiveTime?.toISOString().slice(0, 10) || 'unknown';
      data[date] = (data[date] || 0) + order.payAmount;
      counts[date] = (counts[date] || 0) + 1;
    });

    // 补齐最近 N 天（默认 7），前端按 items 画柱状图
    const days = Number((req.query.days as string) || 7);
    const items: Array<{ date: string; amount: number; orders: number }> = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      items.push({ date: d, amount: Math.round((data[d] || 0) * 100) / 100, orders: counts[d] || 0 });
    }

    successResponse(res, { items, data });
  } catch (error) {
    console.error('获取销售统计失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 流量分析
router.get('/traffic', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    const products = await prisma.product.findMany({
      where: { shopId: shop.id },
      select: { viewCount: true }
    });

    const totalViews = products.reduce((sum, p) => sum + p.viewCount, 0);

    successResponse(res, {
      totalViews,
      source: {
        natural: Math.floor(totalViews * 0.6),
        paid: Math.floor(totalViews * 0.3),
        activity: Math.floor(totalViews * 0.1)
      }
    });
  } catch (error) {
    console.error('获取流量分析失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 商品排行
router.get('/products/ranking', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { sortBy = 'sales' } = req.query;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    const orderBy: any = {};
    if (sortBy === 'sales') orderBy.salesCount = 'desc';
    else if (sortBy === 'views') orderBy.viewCount = 'desc';
    else orderBy.createdAt = 'desc';

    const products = await prisma.product.findMany({
      where: { shopId: shop.id },
      orderBy,
      take: 10
    });

    successResponse(res, { items: products, products });
  } catch (error) {
    console.error('获取商品排行失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
