import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, merchantMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse, paginatedResponse } from '../utils/response.js';

const router = Router();

// 创建商品
router.get('/my', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { status, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    const where: any = { shopId: shop.id };
    if (status) where.status = status;

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: { skus: true },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { updatedAt: 'desc' }
      }),
      prisma.product.count({ where })
    ]);

    paginatedResponse(res, products, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取我的商品列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 上架商品
router.post('/', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { title, subtitle, categoryId, brand, mainImages, detailImages, description, skus } = req.body;

    // 获取店铺
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    if (!shop) {
      return errorResponse(res, 'NOT_FOUND', '请先创建店铺', 404);
    }

    // 创建商品
    const product = await prisma.product.create({
      data: {
        shopId: shop.id,
        title,
        subtitle,
        categoryId,
        brand,
        mainImages: mainImages || [],
        detailImages: detailImages || [],
        description,
        status: 'DRAFT',
        skus: {
          create: skus.map((sku: any) => ({
            name: sku.name,
            price: sku.price,
            costPrice: sku.costPrice,
            stock: sku.stock,
            specs: sku.specs || {},
            barcode: sku.barcode
          }))
        }
      },
      include: { skus: true }
    });

    successResponse(res, { product }, '商品创建成功');
  } catch (error) {
    console.error('创建商品失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取商品详情
router.get('/:id', async (req, res) => {
  try {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        skus: true,
        shop: {
          select: { id: true, name: true, logo: true }
        },
        category: true
      }
    });

    if (!product) {
      return errorResponse(res, 'NOT_FOUND', '商品不存在', 404);
    }

    // 增加浏览量
    await prisma.product.update({
      where: { id: req.params.id },
      data: { viewCount: { increment: 1 } }
    });

    // 前端契约：详情直接返回商品对象，同时保留 { product } 包装以兼容旧调用
    successResponse(res, { ...product, product });
  } catch (error) {
    console.error('获取商品详情失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新商品
router.put('/:id', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { title, subtitle, categoryId, brand, mainImages, detailImages, description } = req.body;

    // 验证商品归属
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });

    if (!shop || !product || product.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权修改此商品', 403);
    }

    const updatedProduct = await prisma.product.update({
      where: { id: req.params.id },
      data: { title, subtitle, categoryId, brand, mainImages, detailImages, description },
      include: { skus: true }
    });

    successResponse(res, { product: updatedProduct }, '更新成功');
  } catch (error) {
    console.error('更新商品失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 删除商品
router.delete('/:id', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });

    if (!shop || !product || product.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权删除此商品', 403);
    }

    await prisma.product.delete({ where: { id: req.params.id } });

    successResponse(res, { success: true }, '删除成功');
  } catch (error) {
    console.error('删除商品失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 商品列表（公开）
router.get('/', async (req, res) => {
  try {
    const { shopId, category, keyword, page = '1', limit = '20', sort = 'createdAt' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where: any = { status: 'ACTIVE' };
    if (shopId) where.shopId = shopId;
    if (category) where.categoryId = category;
    if (keyword) {
      where.OR = [
        { title: { contains: keyword as string } },
        { subtitle: { contains: keyword as string } }
      ];
    }

    const orderBy: any = {};
    if (sort === 'sales') orderBy.salesCount = 'desc';
    else if (sort === 'price_asc') orderBy.skus = { price: 'asc' };
    else if (sort === 'price_desc') orderBy.skus = { price: 'desc' };
    else orderBy.createdAt = 'desc';

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          skus: true,
          shop: { select: { id: true, name: true } }
        },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy
      }),
      prisma.product.count({ where })
    ]);

    paginatedResponse(res, products, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取商品列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 我的商品列表
router.put('/:id/onshelf', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });

    if (!shop || !product || product.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此商品', 403);
    }

    // 检查是否有SKU
    const skus = await prisma.productSKU.findMany({ where: { productId: req.params.id } });
    if (skus.length === 0) {
      return errorResponse(res, 'VALIDATION_ERROR', '请先添加商品规格');
    }

    const updatedProduct = await prisma.product.update({
      where: { id: req.params.id },
      data: { status: 'ACTIVE' }
    });

    successResponse(res, { product: updatedProduct }, '上架成功');
  } catch (error) {
    console.error('上架商品失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 下架商品
router.put('/:id/offshelf', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });

    if (!shop || !product || product.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此商品', 403);
    }

    const updatedProduct = await prisma.product.update({
      where: { id: req.params.id },
      data: { status: 'OFF_SHELF' }
    });

    successResponse(res, { product: updatedProduct }, '下架成功');
  } catch (error) {
    console.error('下架商品失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 创建SKU
router.post('/:productId/skus', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { name, price, costPrice, stock, specs, barcode } = req.body;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const product = await prisma.product.findUnique({ where: { id: req.params.productId } });

    if (!shop || !product || product.shopId !== shop.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此商品', 403);
    }

    const sku = await prisma.productSKU.create({
      data: {
        productId: req.params.productId,
        name,
        price,
        costPrice,
        stock,
        specs,
        barcode
      }
    });

    successResponse(res, { sku }, 'SKU创建成功');
  } catch (error) {
    console.error('创建SKU失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新SKU
router.put('/:productId/skus/:skuId', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { name, price, costPrice, stock, specs, barcode } = req.body;

    const shop = await prisma.shop.findUnique({ where: { ownerId: req.user!.id } });
    const product = await prisma.product.findUnique({ where: { id: req.params.productId } });
    const sku = await prisma.productSKU.findUnique({ where: { id: req.params.skuId } });

    if (!shop || !product || product.shopId !== shop.id || !sku || sku.productId !== product.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作', 403);
    }

    const updatedSku = await prisma.productSKU.update({
      where: { id: req.params.skuId },
      data: { name, price, costPrice, stock, specs, barcode }
    });

    successResponse(res, { sku: updatedSku }, '更新成功');
  } catch (error) {
    console.error('更新SKU失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新SKU库存
router.put('/:productId/skus/:skuId/stock', authMiddleware, merchantMiddleware, async (req: AuthRequest, res) => {
  try {
    const { stock } = req.body;

    const updatedSku = await prisma.productSKU.update({
      where: { id: req.params.skuId },
      data: { stock }
    });

    successResponse(res, { sku: updatedSku }, '库存更新成功');
  } catch (error) {
    console.error('更新库存失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
