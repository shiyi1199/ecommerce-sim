import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse } from '../utils/response.js';

const router = Router();

// 获取购物车
router.get('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const items = await prisma.cartItem.findMany({
      where: { userId: req.user!.id },
      include: {
        product: { select: { id: true, title: true, mainImages: true, status: true } },
        sku: true
      }
    });

    successResponse(res, { items });
  } catch (error) {
    console.error('获取购物车失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 添加商品到购物车
router.post('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { productId, skuId, quantity = 1 } = req.body;

    // 检查商品是否存在
    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product || product.status !== 'active') {
      return errorResponse(res, 'PRODUCT_OFFSHELF', '商品不存在或已下架');
    }

    // 检查SKU是否存在
    const sku = await prisma.productSKU.findUnique({ where: { id: skuId } });
    if (!sku || sku.stock < quantity) {
      return errorResponse(res, 'INSUFFICIENT_STOCK', '库存不足');
    }

    // 检查是否已在购物车
    const existingItem = await prisma.cartItem.findFirst({
      where: { userId: req.user!.id, skuId }
    });

    if (existingItem) {
      // 更新数量
      const item = await prisma.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: existingItem.quantity + quantity }
      });
      successResponse(res, { item }, '已更新购物车');
    } else {
      // 新增
      const item = await prisma.cartItem.create({
        data: {
          userId: req.user!.id,
          productId,
          skuId,
          quantity
        }
      });
      successResponse(res, { item }, '已加入购物车');
    }
  } catch (error) {
    console.error('添加购物车失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新购物车商品数量
router.put('/:id', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { quantity } = req.body;

    const cartItem = await prisma.cartItem.findFirst({
      where: { id: req.params.id, userId: req.user!.id }
    });

    if (!cartItem) {
      return errorResponse(res, 'NOT_FOUND', '购物车商品不存在', 404);
    }

    const sku = await prisma.productSKU.findUnique({ where: { id: cartItem.skuId } });
    if (!sku || sku.stock < quantity) {
      return errorResponse(res, 'INSUFFICIENT_STOCK', '库存不足');
    }

    const item = await prisma.cartItem.update({
      where: { id: req.params.id },
      data: { quantity }
    });

    successResponse(res, { item }, '更新成功');
  } catch (error) {
    console.error('更新购物车失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 删除购物车商品
router.delete('/:id', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const cartItem = await prisma.cartItem.findFirst({
      where: { id: req.params.id, userId: req.user!.id }
    });

    if (!cartItem) {
      return errorResponse(res, 'NOT_FOUND', '购物车商品不存在', 404);
    }

    await prisma.cartItem.delete({ where: { id: req.params.id } });

    successResponse(res, { success: true }, '删除成功');
  } catch (error) {
    console.error('删除购物车商品失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 清空购物车
router.delete('/clear', authMiddleware, async (req: AuthRequest, res) => {
  try {
    await prisma.cartItem.deleteMany({
      where: { userId: req.user!.id }
    });

    successResponse(res, { success: true }, '购物车已清空');
  } catch (error) {
    console.error('清空购物车失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
