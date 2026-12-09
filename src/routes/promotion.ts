import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, merchantMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse, paginatedResponse } from '../utils/response.js';

const router = Router();

// 创建营销活动
router.post('/', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { type, name, description, startTime, endTime, rules } = req.body;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    const promotion = await prisma.promotion.create({
      data: {
        shopId: shop.id,
        type,
        name,
        description,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        rules,
        status: 'draft'
      }
    });

    successResponse(res, { promotion }, '活动创建成功');
  } catch (error) {
    console.error('创建营销活动失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取活动详情
router.get('/:id', async (req, res) => {
  try {
    const promotion = await prisma.promotion.findUnique({
      where: { id: req.params.id }
    });

    if (!promotion) {
      return errorResponse(res, 'NOT_FOUND', '活动不存在', 404);
    }

    successResponse(res, { promotion });
  } catch (error) {
    console.error('获取活动详情失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 活动列表
router.get('/', async (req, res) => {
  try {
    const { shopId, type, status, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where: any = {};
    if (shopId) where.shopId = shopId;
    if (type) where.type = type;
    if (status) where.status = status;

    const [promotions, total] = await Promise.all([
      prisma.promotion.findMany({
        where,
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.promotion.count({ where })
    ]);

    paginatedResponse(res, promotions, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取活动列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新活动
router.put('/:id', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { name, description, startTime, endTime, rules, status } = req.body;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const promotion = await prisma.promotion.findUnique({ where: { id: req.params.id } });

    if (!shop || !promotion || promotion.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权修改此活动', 403);
    }

    const updatedPromotion = await prisma.promotion.update({
      where: { id: req.params.id },
      data: { name, description, startTime, endTime, rules, status }
    });

    successResponse(res, { promotion: updatedPromotion }, '更新成功');
  } catch (error) {
    console.error('更新营销活动失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 删除活动
router.delete('/:id', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const promotion = await prisma.promotion.findUnique({ where: { id: req.params.id } });

    if (!shop || !promotion || promotion.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权删除此活动', 403);
    }

    await prisma.promotion.delete({ where: { id: req.params.id } });

    successResponse(res, { success: true }, '删除成功');
  } catch (error) {
    console.error('删除营销活动失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
