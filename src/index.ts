import express from 'express';
import cors from 'cors';
import { PrismaClient } from '@prisma/client';
import authRouter from './routes/auth.js';
import shopRouter from './routes/shop.js';
import productRouter from './routes/product.js';
import categoryRouter from './routes/category.js';
import cartRouter from './routes/cart.js';
import orderRouter from './routes/order.js';
import reviewRouter from './routes/review.js';
import promotionRouter from './routes/promotion.js';
import advertisementRouter from './routes/advertisement.js';
import financeRouter from './routes/finance.js';
import statisticsRouter from './routes/statistics.js';
import addressRouter from './routes/address.js';
import adminRouter from './routes/admin.js';
import simulateRouter from './routes/simulate.js';

export const prisma = new PrismaClient();

const app = express();
const PORT = process.env.PORT || 3000;

// CORS 配置
const corsOrigins = process.env.CORS_ORIGINS 
  ? process.env.CORS_ORIGINS.split(',').map(s => s.trim())
  : ['http://localhost:5500', 'http://localhost:8080', 'http://127.0.0.1:8080'];

app.use(cors({
  origin: corsOrigins,
  credentials: true,
}));
app.use(express.json());

// 路由
app.use('/api/auth', authRouter);
app.use('/api/shops', shopRouter);
app.use('/api/products', productRouter);
app.use('/api/categories', categoryRouter);
app.use('/api/cart', cartRouter);
app.use('/api/orders', orderRouter);
app.use('/api/reviews', reviewRouter);
app.use('/api/promotions', promotionRouter);
app.use('/api/advertisements', advertisementRouter);
app.use('/api/finance', financeRouter);
app.use('/api/statistics', statisticsRouter);
app.use('/api/addresses', addressRouter);
app.use('/api/admin', adminRouter);
app.use('/api/simulate', simulateRouter);

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 启动服务器
app.listen(PORT, () => {
  console.log(`🚀 模拟电商平台 API 运行在 http://localhost:${PORT}`);
});

export default app;

