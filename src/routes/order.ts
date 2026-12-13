import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse, paginatedResponse, generateOrderNo, calculateCommission, calculateShippingFee } from '../utils/response.js';

const router = Router();

// 创建订单
router.get('/merchant', authMiddleware, async (req: AuthRequest, res) => {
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

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          items: true,
          buyer: { select: { id: true, nickname: true } }
        },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.order.count({ where })
    ]);

    paginatedResponse(res, orders, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取商家订单列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 支付订单
router.post('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { items, addressId, couponId } = req.body;

    if (!items || items.length === 0) {
      return errorResponse(res, 'VALIDATION_ERROR', '请选择商品');
    }

    // 获取收货地址
    const address = await prisma.address.findFirst({
      where: { id: addressId, userId: req.user!.id }
    });
    if (!address) {
      return errorResponse(res, 'NOT_FOUND', '收货地址不存在', 404);
    }

    // 获取SKU信息并验证库存
    const skuIds = items.map((item: any) => item.skuId);
    const skus = await prisma.productSKU.findMany({
      where: { id: { in: skuIds } },
      include: { product: true }
    });

    if (skus.length !== items.length) {
      return errorResponse(res, 'NOT_FOUND', '部分商品不存在', 404);
    }

    // 验证库存
    for (const item of items) {
      const sku = skus.find(s => s.id === item.skuId);
      if (!sku || sku.stock < item.quantity) {
        return errorResponse(res, 'INSUFFICIENT_STOCK', `${sku?.name || '商品'}库存不足`);
      }
    }

    // 按店铺分组
    const shopGroups: Record<string, any[]> = {};
    for (const item of items) {
      const sku = skus.find(s => s.id === item.skuId)!;
      const shopId = sku.product.shopId;
      if (!shopGroups[shopId]) shopGroups[shopId] = [];
      shopGroups[shopId].push({ ...item, sku, product: sku.product });
    }

    // 获取类目佣金率
    const categoryIds = [...new Set(skus.map(s => s.product.categoryId))];
    const categories = await prisma.category.findMany({ where: { id: { in: categoryIds } } });
    const commissionMap = new Map(categories.map(c => [c.id, c.commissionRate]));

    // 为每个店铺创建订单
    const orders = [];
    for (const [shopId, shopItems] of Object.entries(shopGroups)) {
      // 计算金额
      let totalAmount = 0;
      const orderItems = shopItems.map(item => {
        const amount = (Number(item.sku.price) * item.quantity);
        totalAmount += amount;
        return {
          productId: item.sku.productId,
          skuId: item.skuId,
          productName: item.product.title,
          skuName: item.sku.name,
          price: item.sku.price,
          quantity: item.quantity,
          totalAmount: amount
        };
      });

      // 计算佣金
      const categoryId = shopItems[0].product.categoryId;
      const commissionRate = Number(commissionMap.get(categoryId) ?? 0.05);
      const commission = calculateCommission(totalAmount, commissionRate);

      // 计算运费
      const shippingFee = calculateShippingFee(totalAmount);

      // 计算实付金额
      const discountAmount = 0; // TODO: 优惠券
      const payAmount = totalAmount - discountAmount + shippingFee;

      // 生成订单号
      const orderNo = await generateOrderNo(prisma);

      // 创建订单
      const order = await prisma.order.create({
        data: {
          orderNo,
          buyerId: req.user!.id,
          shopId,
          totalAmount,
          discountAmount,
          shippingFee,
          payAmount,
          commission,
          status: 'PENDING_PAYMENT',
          shippingAddress: JSON.stringify({
            name: address.name,
            phone: address.phone,
            province: address.province,
            city: address.city,
            district: address.district,
            detail: address.detail
          }),
          items: {
            create: orderItems
          }
        },
        include: { items: true }
      });

      orders.push(order);
    }

    successResponse(res, { orders }, '订单创建成功');
  } catch (error) {
    console.error('创建订单失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取订单详情
router.get('/:id', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        items: {
          include: {
            product: { select: { id: true, title: true, mainImages: true } }
          }
        },
        shop: { select: { id: true, name: true } },
        buyer: { select: { id: true, nickname: true } }
      }
    });

    if (!order) {
      return errorResponse(res, 'NOT_FOUND', '订单不存在', 404);
    }

    // 验证权限
    if (order.buyerId !== req.user!.id) {
      const shop = await prisma.shop.findFirst({
        where: { id: order.shopId, ownerId: req.user!.id }
      });
      if (!shop) {
        return errorResponse(res, 'PERMISSION_DENIED', '无权查看此订单', 403);
      }
    }

    successResponse(res, { order });
  } catch (error) {
    console.error('获取订单详情失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 买家订单列表
router.get('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { status, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string);
    const limitNum = parseInt(limit as string);

    const where: any = { buyerId: req.user!.id };
    if (status) where.status = status;

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          items: {
            include: {
              product: { select: { id: true, title: true, mainImages: true } }
            }
          },
          shop: { select: { id: true, name: true } }
        },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
        orderBy: { createdAt: 'desc' }
      }),
      prisma.order.count({ where })
    ]);

    paginatedResponse(res, orders, total, pageNum, limitNum);
  } catch (error) {
    console.error('获取订单列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 商家订单列表
router.put('/:id/pay', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });

    if (!order) {
      return errorResponse(res, 'NOT_FOUND', '订单不存在', 404);
    }

    if (order.buyerId !== req.user!.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此订单', 403);
    }

    if (order.status !== 'PENDING_PAYMENT') {
      return errorResponse(res, 'VALIDATION_ERROR', '订单状态不允许支付');
    }

    // 检查余额
    const buyer = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!buyer || buyer.balance < order.payAmount) {
      return errorResponse(res, 'INSUFFICIENT_BALANCE', '余额不足');
    }

    // 扣款并更新订单
    await prisma.$transaction(async (tx) => {
      // 扣减买家余额
      await tx.user.update({
        where: { id: req.user!.id },
        data: { balance: { decrement: order.payAmount } }
      });

      // 记录交易流水
      await tx.transaction.create({
        data: {
          userId: req.user!.id,
          type: 'expense',
          amount: -order.payAmount,
          balance: buyer.balance - order.payAmount,
          relatedId: order.id,
          description: `支付订单 ${order.orderNo}`
        }
      });

      // 更新订单状态
      await tx.order.update({
        where: { id: req.params.id },
        data: {
          status: 'PAID',
          payTime: new Date()
        }
      });
    });

    successResponse(res, { success: true }, '支付成功');
  } catch (error) {
    console.error('支付订单失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 商家发货
router.put('/:id/ship', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { trackingNo, company } = req.body;

    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) {
      return errorResponse(res, 'NOT_FOUND', '订单不存在', 404);
    }

    // 验证商家权限
    const shop = await prisma.shop.findFirst({
      where: { id: order.shopId, ownerId: req.user!.id }
    });
    if (!shop) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此订单', 403);
    }

    if (order.status !== 'PAID') {
      return errorResponse(res, 'VALIDATION_ERROR', '订单状态不允许发货');
    }

    await prisma.order.update({
      where: { id: req.params.id },
      data: {
        status: 'SHIPPED',
        trackingNo,
        shippingCompany: company,
        shippingTime: new Date()
      }
    });

    successResponse(res, { success: true }, '发货成功');
  } catch (error) {
    console.error('发货失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 确认收货
router.put('/:id/receive', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: { items: true }
    });

    if (!order) {
      return errorResponse(res, 'NOT_FOUND', '订单不存在', 404);
    }

    if (order.buyerId !== req.user!.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此订单', 403);
    }

    if (order.status !== 'SHIPPED') {
      return errorResponse(res, 'VALIDATION_ERROR', '订单状态不允许确认收货');
    }

    await prisma.$transaction(async (tx) => {
      // 更新订单状态
      await tx.order.update({
        where: { id: req.params.id },
        data: {
          status: 'RECEIVED',
          receiveTime: new Date()
        }
      });

      // 增加店铺销量
      await tx.shop.update({
        where: { id: order.shopId },
        data: { totalSales: { increment: order.items.reduce((sum, item) => sum + item.quantity, 0) } }
      });

      // 增加商品销量
      for (const item of order.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { salesCount: { increment: item.quantity } }
        });
      }

      // 扣减库存
      for (const item of order.items) {
        await tx.productSKU.update({
          where: { id: item.skuId },
          data: { stock: { decrement: item.quantity } }
        });
      }

      // 商家收入入账
      const shopOwner = await tx.shop.findUnique({ where: { id: order.shopId } });
      if (shopOwner) {
        const income = order.payAmount - order.commission;
        await tx.user.update({
          where: { id: shopOwner.ownerId },
          data: { balance: { increment: income } }
        });

        // 记录商家收入流水
        const owner = await tx.user.findUnique({ where: { id: shopOwner.ownerId } });
        await tx.transaction.create({
          data: {
            userId: shopOwner.ownerId,
            type: 'income',
            amount: income,
            balance: owner!.balance,
            relatedId: order.id,
            description: `订单收入 ${order.orderNo}`
          }
        });

        // 记录平台佣金流水（挂到管理员账户，无管理员则跳过，避免外键失败）
        const platformAdmin = await tx.user.findFirst({ where: { role: 'admin' } });
        if (platformAdmin) {
          await tx.transaction.create({
            data: {
              userId: platformAdmin.id,
              type: 'commission',
              amount: order.commission,
              balance: platformAdmin.balance,
              relatedId: order.id,
              description: `平台佣金 ${order.orderNo}`
            }
          });
        }
      }
    });

    successResponse(res, { success: true }, '确认收货成功');
  } catch (error) {
    console.error('确认收货失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 取消订单
router.put('/:id/cancel', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { reason } = req.body;

    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) {
      return errorResponse(res, 'NOT_FOUND', '订单不存在', 404);
    }

    if (order.buyerId !== req.user!.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此订单', 403);
    }

    if (!['PENDING_PAYMENT', 'PAID'].includes(order.status)) {
      return errorResponse(res, 'VALIDATION_ERROR', '订单状态不允许取消');
    }

    await prisma.order.update({
      where: { id: req.params.id },
      data: { status: 'CANCELLED' }
    });

    successResponse(res, { success: true }, '订单已取消');
  } catch (error) {
    console.error('取消订单失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 申请退款
router.post('/:id/refund', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { reason, amount } = req.body;

    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) {
      return errorResponse(res, 'NOT_FOUND', '订单不存在', 404);
    }

    if (order.buyerId !== req.user!.id) {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此订单', 403);
    }

    if (!['PAID', 'SHIPPED', 'RECEIVED'].includes(order.status)) {
      return errorResponse(res, 'VALIDATION_ERROR', '订单状态不允许退款');
    }

    await prisma.order.update({
      where: { id: req.params.id },
      data: { status: 'REFUNDING' }
    });

    successResponse(res, { success: true }, '退款申请已提交');
  } catch (error) {
    console.error('申请退款失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 商家同意退款
router.put('/:id/refund/approve', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) {
      return errorResponse(res, 'NOT_FOUND', '订单不存在', 404);
    }

    const shop = await prisma.shop.findFirst({
      where: { id: order.shopId, ownerId: req.user!.id }
    });
    if (!shop && req.user!.role !== 'admin') {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此订单', 403);
    }

    if (order.status !== 'REFUNDING') {
      return errorResponse(res, 'VALIDATION_ERROR', '当前状态不允许同意退款');
    }

    await prisma.$transaction(async (tx) => {
      // 退回买家余额
      const buyer = await tx.user.findUnique({ where: { id: order.buyerId } });
      await tx.user.update({
        where: { id: order.buyerId },
        data: { balance: { increment: order.payAmount } }
      });

      await tx.transaction.create({
        data: {
          userId: order.buyerId,
          type: 'income',
          amount: order.payAmount,
          balance: (buyer?.balance || 0) + order.payAmount,
          relatedId: order.id,
          description: `退款到账 ${order.orderNo}`
        }
      });

      // 商家收回已入账收入（若此前已入账）
      const shopOwner = await tx.shop.findUnique({ where: { id: order.shopId } });
      if (shopOwner) {
        const income = order.payAmount - order.commission;
        await tx.user.update({
          where: { id: shopOwner.ownerId },
          data: { balance: { decrement: income } }
        });
        const owner = await tx.user.findUnique({ where: { id: shopOwner.ownerId } });
        await tx.transaction.create({
          data: {
            userId: shopOwner.ownerId,
            type: 'expense',
            amount: -income,
            balance: owner?.balance || 0,
            relatedId: order.id,
            description: `订单退款冲回 ${order.orderNo}`
          }
        });
      }

      await tx.order.update({
        where: { id: order.id },
        data: { status: 'REFUNDED' }
      });
    });

    successResponse(res, { success: true }, '退款已同意');
  } catch (error) {
    console.error('同意退款失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 商家拒绝退款
router.put('/:id/refund/reject', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { reason } = req.body;
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order) {
      return errorResponse(res, 'NOT_FOUND', '订单不存在', 404);
    }

    const shop = await prisma.shop.findFirst({
      where: { id: order.shopId, ownerId: req.user!.id }
    });
    if (!shop && req.user!.role !== 'admin') {
      return errorResponse(res, 'PERMISSION_DENIED', '无权操作此订单', 403);
    }

    if (order.status !== 'REFUNDING') {
      return errorResponse(res, 'VALIDATION_ERROR', '当前状态不允许拒绝退款');
    }

    await prisma.order.update({
      where: { id: order.id },
      data: { status: order.payTime ? 'PAID' : 'PENDING_PAYMENT' }
    });

    successResponse(res, { success: true, reason: reason || '' }, '退款已拒绝');
  } catch (error) {
    console.error('拒绝退款失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
