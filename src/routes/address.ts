import { Router } from 'express';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';
import { successResponse, errorResponse } from '../utils/response.js';

const router = Router();

// 地址列表
router.get('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const addresses = await prisma.address.findMany({
      where: { userId: req.user!.id },
      orderBy: { isDefault: 'desc' }
    });

    successResponse(res, { addresses });
  } catch (error) {
    console.error('获取地址列表失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 新增地址
router.post('/', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { name, phone, province, city, district, detail, isDefault } = req.body;

    // 如果设为默认，先取消其他默认
    if (isDefault) {
      await prisma.address.updateMany({
        where: { userId: req.user!.id, isDefault: true },
        data: { isDefault: false }
      });
    }

    const address = await prisma.address.create({
      data: {
        userId: req.user!.id,
        name,
        phone,
        province,
        city,
        district,
        detail,
        isDefault: isDefault || false
      }
    });

    successResponse(res, { address }, '地址添加成功');
  } catch (error) {
    console.error('新增地址失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新地址
router.put('/:id', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { name, phone, province, city, district, detail, isDefault } = req.body;

    const address = await prisma.address.findFirst({
      where: { id: req.params.id, userId: req.user!.id }
    });

    if (!address) {
      return errorResponse(res, 'NOT_FOUND', '地址不存在', 404);
    }

    // 如果设为默认，先取消其他默认
    if (isDefault) {
      await prisma.address.updateMany({
        where: { userId: req.user!.id, isDefault: true },
        data: { isDefault: false }
      });
    }

    const updatedAddress = await prisma.address.update({
      where: { id: req.params.id },
      data: { name, phone, province, city, district, detail, isDefault }
    });

    successResponse(res, { address: updatedAddress }, '更新成功');
  } catch (error) {
    console.error('更新地址失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 删除地址
router.delete('/:id', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const address = await prisma.address.findFirst({
      where: { id: req.params.id, userId: req.user!.id }
    });

    if (!address) {
      return errorResponse(res, 'NOT_FOUND', '地址不存在', 404);
    }

    await prisma.address.delete({ where: { id: req.params.id } });

    successResponse(res, { success: true }, '删除成功');
  } catch (error) {
    console.error('删除地址失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 设为默认地址
router.put('/:id/default', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const address = await prisma.address.findFirst({
      where: { id: req.params.id, userId: req.user!.id }
    });

    if (!address) {
      return errorResponse(res, 'NOT_FOUND', '地址不存在', 404);
    }

    // 取消其他默认
    await prisma.address.updateMany({
      where: { userId: req.user!.id, isDefault: true },
      data: { isDefault: false }
    });

    // 设为默认
    const updatedAddress = await prisma.address.update({
      where: { id: req.params.id },
      data: { isDefault: true }
    });

    successResponse(res, { address: updatedAddress }, '设置成功');
  } catch (error) {
    console.error('设置默认地址失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
