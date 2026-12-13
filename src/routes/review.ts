import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse, paginatedResponse } from '../utils/response.js';

const router = Router();

// 创建评价
router.post('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { orderId, productId, rating, content, images } = req.body;

    // 验证订单
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.buyerId !== req.user!.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权评价此订单', 403);
    }

    if (!['RECEIVED', 'COMPLETED'].includes(order.status)) {
      return errorResponse(res, 'VALIDATION_ERROR', '订单状态不允许评价');
    }

    // 检查是否已评价
    const existingReview = await prisma.review.findFirst({
      where: { orderId, productId }
    });
    if (existingReview) {
      return errorResponse(res, 'VALIDATION_ERROR', '已评价过此商品');
    }

    const review = await prisma.review.create({
      data: {
        orderId,
        productId,
        buyerId: req.user!.id,
        shopId: order.shopId,
        rating,
        content,
        images: Array.isArray(images) ? JSON.stringify(images) : (images || null)
      }
    });

    // 更新订单状态为已完成
    await prisma.order.update({
      where: { id: orderId },
      data: { status: 'COMPLETED' }
    });

    successResponse(res, { review }, '评价成功');
  } catch (error) {
    console.error('创建评价失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取评价列表
router.get('/', async (req, res) => {
  try {
    const { productId, shopId, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where: any = {};
    if (productId) where.productId = productId;
    if (shopId) where.shopId = shopId;

    const [reviews, total] = await Promise.all([
      prisma.review.findMany({
        where,
        include: {
          buyer: { select: { id: true, nickname: true, avatar: true } }
        },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.review.count({ where })
    ]);

    paginatedResponse(res, reviews, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取评价列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 商家回复评价
router.put('/:id/reply', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { reply } = req.body;

    const review = await prisma.review.findUnique({ where: { id: req.params.id } });
    if (!review) {
      return errorResponse(res, 'NOT_FOUND', '评价不存在', 404);
    }

    // 验证商家权限
    const shop = await prisma.shop.findFirst({
      where: { id: review.shopId, ownerId: req.user!.id }
    });
    if (!shop) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权回复此评价', 403);
    }

    const updatedReview = await prisma.review.update({
      where: { id: req.params.id },
      data: { merchantReply: reply }
    });

    successResponse(res, { review: updatedReview }, '回复成功');
  } catch (error) {
    console.error('回复评价失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
