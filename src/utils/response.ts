import { Response } from 'express';

// 成功响应
export const successResponse = (res: Response, data: any, message = '操作成功') => {
  return res.json({
    success: true,
    data,
    message
  });
};

// 分页响应
export const paginatedResponse = (res: Response, items: any[], total: number, page: number, limit: number) => {
  return res.json({
    success: true,
    data: {
      items,
      total,
      page,
      limit
    }
  });
};

// 错误响应
export const errorResponse = (res: Response, code: string, message: string, status = 400) => {
  return res.status(status).json({
    success: false,
    error: { code, message }
  });
};

// 生成订单号：SO + yyyyMMdd + 6位序号
export const generateOrderNo = async (prisma: any): Promise<string> => {
  const today = new Date();
  const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `SO${dateStr}`;

  // 获取今天最后一个订单的序号
  const lastOrder = await prisma.order.findFirst({
    where: {
      orderNo: { startsWith: prefix }
    },
    orderBy: { orderNo: 'desc' }
  });

  let seq = 1;
  if (lastOrder) {
    const lastSeq = parseInt(lastOrder.orderNo.slice(-6));
    seq = lastSeq + 1;
  }

  return `${prefix}${seq.toString().padStart(6, '0')}`;
};

// 计算佣金
export const calculateCommission = (amount: number, commissionRate: number): number => {
  return Math.round(amount * commissionRate * 100) / 100;
};

// 计算运费（简化版：满88包邮，否则10元）
export const calculateShippingFee = (amount: number): number => {
  return amount >= 88 ? 0 : 10;
};
