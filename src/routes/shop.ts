import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, merchantMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse, paginatedResponse } from '../utils/response.js';

const router = Router();

// 创建店铺
router.post('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { name, category, description } = req.body;

    // 检查是否已有店铺
    const existingShop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (existingShop) {
      return errorResponse(res, 'VALIDATION_ERROR', '您已拥有店铺');
    }

    const shop = await prisma.shop.create({
      data: {
        ownerId: req.user!.id,
        name,
        category,
        description,
        status: 'pending'
      }
    });

    // 更新用户角色为商家
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { role: 'merchant' }
    });

    successResponse(res, { shop }, '店铺创建成功，等待审核');
  } catch (error) {
    console.error('创建店铺失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取我的店铺
router.get('/my', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const shop = await prisma.shop.findUnique({
      where: { ownerId: req.user!.id }
    });

    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '您还没有店铺', 404);
    }

    successResponse(res, { shop });
  } catch (error) {
    console.error('获取店铺失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取店铺详情
router.get('/:id', async (req, res) => {
  try {
    const shop = await prisma.shop.findUnique({
      where: { id: req.params.id },
      include: {
        owner: {
          select: { id: true, nickname: true, avatar: true }
        }
      }
    });

    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '店铺不存在', 404);
    }

    successResponse(res, { shop });
  } catch (error) {
    console.error('获取店铺详情失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新店铺信息
router.put('/:id', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { name, logo, banner, description } = req.body;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop || shop.id !== req.params.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权修改此店铺', 403);
    }

    const updatedShop = await prisma.shop.update({
      where: { id: req.params.id },
      data: { name, logo, banner, description }
    });

    successResponse(res, { shop: updatedShop }, '更新成功');
  } catch (error) {
    console.error('更新店铺失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 店铺列表
router.get('/', async (req, res) => {
  try {
    const { page = '1', limit = '20', category } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where = category ? { category: category as string, status: 'active' } : { status: 'active' };

    const [shops, total] = await Promise.all([
      prisma.shop.findMany({
        where,
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { totalSales: 'desc' }
      }),
      prisma.shop.count({ where })
    ]);

    paginatedResponse(res, shops, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取店铺列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
