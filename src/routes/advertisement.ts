import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, merchantMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse, paginatedResponse } from '../utils/response.js';

const router = Router();

// 创建广告
router.post('/', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { productId, type, keyword, bidPrice, budget, startTime, endTime } = req.body;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    const advertisement = await prisma.advertisement.create({
      data: {
        shopId: shop.id,
        productId,
        type,
        keyword,
        bidPrice,
        budget,
        startTime: new Date(startTime),
        endTime: endTime ? new Date(endTime) : null,
        status: 'active'
      }
    });

    successResponse(res, { advertisement }, '广告创建成功');
  } catch (error) {
    console.error('创建广告失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取广告详情
router.get('/:id', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const advertisement = await prisma.advertisement.findUnique({
      where: { id: req.params.id }
    });

    if (!advertisement) {
      return errorResponse(res, 'NOT_FOUND', '广告不存在', 404);
    }

    successResponse(res, { advertisement });
  } catch (error) {
    console.error('获取广告详情失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 广告列表
router.get('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { shopId, type, status, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where: any = {};
    if (shopId) where.shopId = shopId;
    if (type) where.type = type;
    if (status) where.status = status;

    const [advertisements, total] = await Promise.all([
      prisma.advertisement.findMany({
        where,
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.advertisement.count({ where })
    ]);

    paginatedResponse(res, advertisements, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取广告列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新广告
router.put('/:id', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { bidPrice, budget, endTime } = req.body;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const advertisement = await prisma.advertisement.findUnique({ where: { id: req.params.id } });

    if (!shop || !advertisement || advertisement.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权修改此广告', 403);
    }

    const updatedAdvertisement = await prisma.advertisement.update({
      where: { id: req.params.id },
      data: { bidPrice, budget, endTime }
    });

    successResponse(res, { advertisement: updatedAdvertisement }, '更新成功');
  } catch (error) {
    console.error('更新广告失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 暂停广告
router.put('/:id/pause', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const advertisement = await prisma.advertisement.findUnique({ where: { id: req.params.id } });

    if (!shop || !advertisement || advertisement.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此广告', 403);
    }

    const updatedAdvertisement = await prisma.advertisement.update({
      where: { id: req.params.id },
      data: { status: 'paused' }
    });

    successResponse(res, { advertisement: updatedAdvertisement }, '广告已暂停');
  } catch (error) {
    console.error('暂停广告失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 恢复广告
router.put('/:id/resume', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const advertisement = await prisma.advertisement.findUnique({ where: { id: req.params.id } });

    if (!shop || !advertisement || advertisement.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此广告', 403);
    }

    const updatedAdvertisement = await prisma.advertisement.update({
      where: { id: req.params.id },
      data: { status: 'active' }
    });

    successResponse(res, { advertisement: updatedAdvertisement }, '广告已恢复');
  } catch (error) {
    console.error('恢复广告失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
