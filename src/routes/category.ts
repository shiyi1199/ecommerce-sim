import { Router } from 'express';
import { prisma } from '../index.js';
import { successResponse, errorResponse } from '../utils/response.js';

const router = Router();

// 获取类目树
router.get('/', async (req, res) => {
  try {
    const { parentId } = req.query;
    
    const where = parentId ? { parentId: parentId as string } : {};
    const categories = await prisma.category.findMany({
      where,
      orderBy: { sortOrder: 'asc' }
    });

    successResponse(res, { categories });
  } catch (error) {
    console.error('获取类目失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取类目详情
router.get('/:id', async (req, res) => {
  try {
    const category = await prisma.category.findUnique({
      where: { id: req.params.id }
    });

    if (!category) {
      return errorResponse(res, 'NOT_FOUND', '类目不存在', 404);
    }

    successResponse(res, { category });
  } catch (error) {
    console.error('获取类目详情失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

export default router;
