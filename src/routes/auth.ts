import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../index.js';
import { authMiddleware, AuthRequest, JWT_SECRET } from '../middleware/auth.js';
import { successResponse, errorResponse } from '../utils/response.js';

const router = Router();

// 用户注册
router.post('/register', async (req, res) => {
  try {
    const { username, password, nickname, phone, role = 'buyer' } = req.body;

    // 检查用户名是否已存在
    const existingUser = await prisma.user.findUnique({ where: { username } });
    if (existingUser) {
      return errorResponse(res, 'VALIDATION_ERROR', '用户名已存在');
    }

    // 加密密码
    const hashedPassword = await bcrypt.hash(password, 10);

    // 创建用户
    const user = await prisma.user.create({
      data: {
        username,
        password: hashedPassword,
        nickname,
        phone,
        role,
        balance: 100000 // 初始虚拟资金10万
      }
    });

    // 生成token
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    successResponse(res, {
      user: {
        id: user.id,
        username: user.username,
        nickname: user.nickname,
        role: user.role,
        balance: user.balance,
        phone: user.phone
      },
      token
    }, '注册成功');
  } catch (error) {
    console.error('注册失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 用户登录
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    // 查找用户
    const user = await prisma.user.findUnique({ where: { username } });
    if (!user) {
      return errorResponse(res, 'AUTH_INVALID', '用户名或密码错误');
    }

    // 验证密码
    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) {
      return errorResponse(res, 'AUTH_INVALID', '用户名或密码错误');
    }

    // 生成token
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });

    successResponse(res, {
      user: {
        id: user.id,
        username: user.username,
        nickname: user.nickname,
        avatar: user.avatar,
        role: user.role,
        balance: user.balance,
        phone: user.phone,
        email: user.email
      },
      token
    }, '登录成功');
  } catch (error) {
    console.error('登录失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 获取当前用户信息
router.get('/profile', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        username: true,
        nickname: true,
        avatar: true,
        role: true,
        balance: true,
        phone: true,
        email: true,
        createdAt: true
      }
    });

    if (!user) {
      return errorResponse(res, 'NOT_FOUND', '用户不存在', 404);
    }

    successResponse(res, { user });
  } catch (error) {
    console.error('获取用户信息失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 更新用户信息
router.put('/profile', authMiddleware, async (req: AuthRequest, res) => {
  try {
    const { nickname, avatar, phone, email } = req.body;

    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: { nickname, avatar, phone, email },
      select: {
        id: true,
        username: true,
        nickname: true,
        avatar: true,
        role: true,
        balance: true,
        phone: true,
        email: true
      }
    });

    successResponse(res, { user }, '更新成功');
  } catch (error) {
    console.error('更新用户信息失败:', error);
    errorResponse(res, 'SERVER_ERROR', '服务器错误', 500);
  }
});

// 退出登录
router.post('/logout', authMiddleware, async (req: AuthRequest, res) => {
  // JWT是无状态的，前端删除token即可
  successResponse(res, { success: true }, '退出成功');
});

export default router;
