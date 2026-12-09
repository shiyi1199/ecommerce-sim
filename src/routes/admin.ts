import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, adminMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse, paginatedResponse } from '../utils/response.js';

const router = Router();

// 所有店铺
router.get('/shops', authMiddleware, adminMiddleware, async (req: AuthRequest, res) => {
  try {
    const { status, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where: any = {};
    if (status) where.status = status;

    const [shops, total] = await Promise.all([
      prisma.shop.findMany({
        where,
        include: {
          owner: { select: { id: true, nickname: true, phone: true } }
        },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.shop.count({ where })
    ]);

    paginatedResponse(res, shops, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取店铺列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 审核店铺
router.put('/shops/:id/audit', authMiddleware, adminMiddleware, async (req: AuthRequest, res) => {
  try {
    const { status, reason } = req.body;

    if (!['active', 'closed'].includes(status)) {
      return errorResponse(res, 'VALIDATION_ERROR', '无效的状态');
    }

    const shop = await prisma.shop.update({
      where: { id: req.params.id },
      data: { status }
    });

    successResponse(res, { shop }, '审核完成');
  } catch (error) {
    console.error('审核店铺失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 暂停店铺
router.put('/shops/:id/suspend', authMiddleware, adminMiddleware, async (req: AuthRequest, res) => {
  try {
    const { reason } = req.body;

    const shop = await prisma.shop.update({
      where: { id: req.params.id },
      data: { status: 'suspended' }
    });

    successResponse(res, { shop }, '店铺已暂停');
  } catch (error) {
    console.error('暂停店铺失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 所有用户
router.get('/users', authMiddleware, adminMiddleware, async (req: AuthRequest, res) => {
  try {
    const { role, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where: any = {};
    if (role) where.role = role;

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          username: true,
          nickname: true,
          role: true,
          balance: true,
          phone: true,
          email: true,
          createdAt: true
        },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.user.count({ where })
    ]);

    paginatedResponse(res, users, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取用户列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 平台统计
router.get('/statistics', authMiddleware, adminMiddleware, async (req: AuthRequest, res) => {
  try {
    const { startDate, endDate } = req.query;

    const where: any = { status: { in: ['received', 'completed'] } };
    if (startDate || endDate) {
      where.receiveTime = {};
      if (startDate) where.receiveTime.gte = new Date(startDate as string);
      if (endDate) where.receiveTime.lte = new Date(endDate as string);
    }

    const orders = await prisma.order.findMany({ where });

    const gmv = orders.reduce((sum, o) => sum + o.payAmount.toNumber(), 0);
    const orderCount = orders.length;
    const commissionTotal = orders.reduce((sum, o) => sum + o.commission.toNumber(), 0);

    const userCount = await prisma.user.count();
    const shopCount = await prisma.shop.count({ where: { status: 'active' } });
    const productCount = await prisma.product.count({ where: { status: 'active' } });

    successResponse(res, {
      gmv: gmv.toFixed(2),
      orders: orderCount,
      commission: commissionTotal.toFixed(2),
      users: userCount,
      shops: shopCount,
      products: productCount
    });
  } catch (error) {
    console.error('获取平台统计失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
