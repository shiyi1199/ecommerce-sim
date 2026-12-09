import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse, paginatedResponse } from '../utils/response.js';

const router = Router();

// 获取余额
router.get('/balance', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { balance: true }
    });

    if (!user) {
      return errorResponse(res, 'NOT_FOUND', '用户不存在', 404);
    }

    successResponse(res, {
      balance: user.balance,
      frozenBalance: 0 // 简化版，暂无冻结金额
    });
  } catch (error) {
    console.error('获取余额失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 交易流水
router.get('/transactions', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { type, startDate, endDate, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where: any = { userId: req.user!.id };
    if (type) where.type = type;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    const [transactions, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.transaction.count({ where })
    ]);

    paginatedResponse(res, transactions, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取交易流水失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 提现
router.post('/withdraw', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { amount } = req.body;

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || user.balance.lt(amount)) {
      return errorResponse(res, 'INSUFFICIENT_BALANCE', '余额不足');
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: req.user!.id },
        data: { balance: { decrement: amount } }
      });

      await tx.transaction.create({
        data: {
          userId: req.user!.id,
          type: 'withdraw',
          amount: -amount,
          balance: user.balance.toNumber() - amount,
          description: '虚拟提现'
        }
      });
    });

    successResponse(res, { success: true }, '提现成功');
  } catch (error) {
    console.error('提现失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 充值（虚拟）
router.post('/deposit', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { amount } = req.body;

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) {
      return errorResponse(res, 'NOT_FOUND', '用户不存在', 404);
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: req.user!.id },
        data: { balance: { increment: amount } }
      });

      await tx.transaction.create({
        data: {
          userId: req.user!.id,
          type: 'deposit',
          amount,
          balance: user.balance.toNumber() + amount,
          description: '虚拟充值'
        }
      });
    });

    successResponse(res, { success: true }, '充值成功');
  } catch (error) {
    console.error('充值失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 利润统计
router.get('/profit', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { startDate, endDate } = req.query;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    // 获取订单数据
    const orders = await prisma.order.findMany({
      where: {
        shopId: shop.id,
        status: { in: ['received', 'completed'] },
        ...(startDate || endDate ? {
          receiveTime: {
            ...(startDate ? { gte: new Date(startDate as string) } : {}),
            ...(endDate ? { lte: new Date(endDate as string) } : {})
          }
        } : {})
      },
      select: {
        payAmount: true,
        commission: true
      }
    });

    // 获取广告支出
    const ads = await prisma.advertisement.findMany({
      where: { shopId: shop.id },
      select: { cost: true }
    });

    // 计算
    const revenue = orders.reduce((sum, o) => sum + o.payAmount.toNumber(), 0);
    const commissionTotal = orders.reduce((sum, o) => sum + o.commission.toNumber(), 0);
    const adCost = ads.reduce((sum, a) => sum + a.cost.toNumber(), 0);
    
    // 简化版：成本需要从订单商品计算
    const cost = 0; // TODO: 计算商品成本
    const profit = revenue - commissionTotal - adCost - cost;
    const profitRate = revenue > 0 ? (profit / revenue) * 100 : 0;

    successResponse(res, {
      revenue,
      cost,
      commission: commissionTotal,
      adCost,
      profit,
      profitRate: profitRate.toFixed(2)
    });
  } catch (error) {
    console.error('获取利润统计失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
