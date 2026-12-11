# 模拟电商平台 - 接口契约文档

> 版本: v1.1  
> 更新时间: 2026-12-11  
> 维护人: 诸葛虾

---

## 一、技术栈

### 前端（豆包负责）
- **现状**: 纯 HTML + CSS + JavaScript 单页应用（无构建链）
- **文件**: `frontend/index.html` / `styles.css` / `extra.css` / `api.js` / `app.js`
- **HTTP请求**: 原生 fetch（封装在 `api.js`）
- **部署**: 静态文件，可用 Live Server 或直接打开

### 后端（诸葛虾负责）
- **框架**: Node.js + Express + TypeScript
- **数据库**: MySQL 8.0
- **ORM**: Prisma
- **认证**: JWT

### 目录结构
```
ecommerce-sim/
├── frontend/          # 前端（纯 HTML+JS）
│   ├── index.html
│   ├── styles.css
│   ├── extra.css
│   ├── api.js
│   └── app.js
├── src/               # 后端源码
│   ├── index.ts
│   ├── middleware/
│   ├── routes/
│   └── utils/
├── prisma/            # 数据库 Schema
├── docs/              # 文档
└── package.json
```

---

## 二、数据模型

### 2.1 User（用户）
```typescript
interface User {
  id: string;              // 用户ID
  username: string;        // 用户名（登录用）
  password: string;        // 密码（加密存储）
  nickname: string;        // 昵称
  avatar: string;          // 头像URL
  role: 'buyer' | 'merchant' | 'admin';  // 角色
  balance: number;         // 虚拟账户余额
  phone: string;           // 手机号
  email: string;           // 邮箱
  createdAt: Date;         // 注册时间
  updatedAt: Date;         // 更新时间
}
```

### 2.2 Shop（店铺）
```typescript
interface Shop {
  id: string;              // 店铺ID
  ownerId: string;         // 店主用户ID
  name: string;            // 店铺名称
  logo: string;            // 店铺Logo
  banner: string;          // 店铺Banner
  category: string;        // 主营类目
  description: string;     // 店铺简介
  deposit: number;         // 保证金
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED';  // 状态
  dsrScore: {              // DSR评分
    description: number;   // 描述相符
    service: number;       // 服务态度
    logistics: number;     // 物流速度
  };
  creditScore: number;     // 信用分
  totalSales: number;      // 总销量
  createdAt: Date;
  updatedAt: Date;
}
```

### 2.3 Product（商品）
```typescript
interface Product {
  id: string;              // 商品ID
  shopId: string;          // 所属店铺ID
  title: string;           // 商品标题
  subtitle: string;        // 副标题
  categoryId: string;      // 类目ID
  brand: string;           // 品牌
  mainImages: string[];    // 主图URL数组
  detailImages: string[];  // 详情图URL数组
  description: string;     // 商品描述（富文本）
  skus: ProductSKU[];      // SKU列表
  status: 'DRAFT' | 'PENDING' | 'ACTIVE' | 'OFFSHELF';  // 状态
  salesCount: number;      // 销量
  viewCount: number;       // 浏览量
  createdAt: Date;
  updatedAt: Date;
}

interface ProductSKU {
  id: string;              // SKU ID
  productId: string;       // 商品ID
  name: string;            // SKU名称（如：白色/XL）
  price: number;           // 售价
  costPrice: number;       // 成本价
  stock: number;           // 库存
  specs: Record<string, string>;  // 规格属性（如：{颜色: '白色', 尺码: 'XL'}）
  barcode: string;         // 条形码
}
```

### 2.4 Category（类目）
```typescript
interface Category {
  id: string;
  name: string;            // 类目名称
  parentId: string | null; // 父类目ID
  level: number;           // 层级（1/2/3级）
  commissionRate: number;  // 佣金比例（如 0.05 = 5%）
  icon: string;            // 图标
  sortOrder: number;       // 排序
}
```

### 2.5 Order（订单）
```typescript
interface Order {
  id: string;              // 订单ID
  orderNo: string;         // 订单编号（展示用）
  buyerId: string;         // 买家ID
  shopId: string;          // 店铺ID
  items: OrderItem[];      // 订单商品
  totalAmount: number;     // 商品总金额
  discountAmount: number;  // 优惠金额
  shippingFee: number;     // 运费
  payAmount: number;       // 实付金额
  commission: number;      // 平台佣金
  status: OrderStatus;     // 订单状态
  shippingAddress: Address;  // 收货地址
  trackingNo: string;      // 物流单号
  shippingTime: Date;      // 发货时间
  receiveTime: Date;       // 收货时间
  payTime: Date;           // 支付时间
  createdAt: Date;
  updatedAt: Date;
}

interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  skuId: string;
  productName: string;
  skuName: string;
  price: number;           // 单价
  quantity: number;        // 数量
  totalAmount: number;     // 小计
}

type OrderStatus = 
  | 'PENDING_PAYMENT'  // 待支付
  | 'PAID'             // 已支付/待发货
  | 'SHIPPED'          // 已发货
  | 'RECEIVED'         // 已收货
  | 'COMPLETED'        // 已完成
  | 'CANCELLED'        // 已取消
  | 'REFUNDING'        // 退款中
  | 'REFUNDED';        // 已退款

interface Address {
  name: string;          // 收货人
  phone: string;         // 手机号
  province: string;      // 省
  city: string;          // 市
  district: string;      // 区
  detail: string;        // 详细地址
}
```

### 2.6 CartItem（购物车）
```typescript
interface CartItem {
  id: string;
  userId: string;
  productId: string;
  skuId: string;
  quantity: number;
  addedAt: Date;
}
```

### 2.7 Review（评价）
```typescript
interface Review {
  id: string;
  orderId: string;
  productId: string;
  buyerId: string;
  shopId: string;
  rating: number;        // 评分 1-5
  content: string;       // 评价内容
  images: string[];      // 评价图片
  merchantReply: string; // 商家回复
  createdAt: Date;
}
```

### 2.8 Promotion（营销活动）
```typescript
interface Promotion {
  id: string;
  shopId: string;
  type: 'coupon' | 'discount' | 'flash_sale' | 'group_buy';
  name: string;
  description: string;
  startTime: Date;
  endTime: Date;
  rules: PromotionRule;
  status: 'draft' | 'active' | 'ended';
}

interface PromotionRule {
  // 优惠券
  couponAmount?: number;      // 券面额
  minPurchase?: number;       // 最低消费
  totalQuantity?: number;     // 发放总量
  
  // 折扣
  discountRate?: number;      // 折扣率
  
  // 秒杀
  flashPrice?: number;        // 秒杀价
  flashStock?: number;        // 秒杀库存
  
  // 拼团
  groupSize?: number;         // 成团人数
  groupPrice?: number;        // 拼团价
}
```

### 2.9 Advertisement（广告/推广）
```typescript
interface Advertisement {
  id: string;
  shopId: string;
  productId: string;
  type: 'search' | 'feed';    // 搜索竞价/信息流
  keyword: string;            // 关键词（搜索竞价用）
  bidPrice: number;           // 出价
  budget: number;             // 日预算
  impressions: number;        // 曝光量
  clicks: number;             // 点击量
  cost: number;               // 花费
  startTime: Date;
  endTime: Date;
  status: 'active' | 'paused' | 'ended';
}
```

### 2.10 Transaction（交易流水）
```typescript
interface Transaction {
  id: string;
  userId: string;
  type: 'income' | 'expense' | 'deposit' | 'withdraw' | 'commission' | 'ad_cost';
  amount: number;
  balance: number;           // 交易后余额
  relatedId: string;         // 关联ID（订单ID/广告ID等）
  description: string;
  createdAt: Date;
}
```

---

## 三、REST API 接口清单

### 3.1 认证模块 `/api/auth`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| POST | `/api/auth/register` | 用户注册 | `{username, password, nickname, phone}` | `{user, token}` |
| POST | `/api/auth/login` | 用户登录 | `{username, password}` | `{user, token}` |
| POST | `/api/auth/logout` | 退出登录 | - | `{success}` |
| GET | `/api/auth/profile` | 获取当前用户信息 | - | `{user}` |
| PUT | `/api/auth/profile` | 更新用户信息 | `{nickname, avatar, phone, email}` | `{user}` |

### 3.2 店铺模块 `/api/shops`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| POST | `/api/shops` | 创建店铺 | `{name, category, description}` | `{shop}` |
| GET | `/api/shops/:id` | 获取店铺详情 | - | `{shop}` |
| PUT | `/api/shops/:id` | 更新店铺信息 | `{name, logo, banner, description}` | `{shop}` |
| GET | `/api/shops/my` | 获取我的店铺 | - | `{shop}` |
| GET | `/api/shops` | 店铺列表 | `?page&limit&category` | `{items, total, page, limit}` |

### 3.3 商品模块 `/api/products`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| POST | `/api/products` | 创建商品 | `Product` | `{product}` |
| GET | `/api/products/:id` | 获取商品详情 | - | `{product}` |
| PUT | `/api/products/:id` | 更新商品 | `Partial<Product>` | `{product}` |
| DELETE | `/api/products/:id` | 删除商品 | - | `{success}` |
| GET | `/api/products` | 商品列表 | `?shopId&category&keyword&page&limit&sort` | `{items, total, page, limit}` |
| PUT | `/api/products/:id/onshelf` | 上架商品 | - | `{product}` |
| PUT | `/api/products/:id/offshelf` | 下架商品 | - | `{product}` |
| GET | `/api/products/my` | 我的商品列表 | `?status&page&limit` | `{items, total, page, limit}` |

### 3.4 SKU模块 `/api/products/:productId/skus`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| POST | `/api/products/:productId/skus` | 创建SKU | `ProductSKU` | `{sku}` |
| PUT | `/api/products/:productId/skus/:skuId` | 更新SKU | `Partial<ProductSKU>` | `{sku}` |
| PUT | `/api/products/:productId/skus/:skuId/stock` | 更新库存 | `{stock}` | `{sku}` |

### 3.5 类目模块 `/api/categories`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| GET | `/api/categories` | 获取类目树 | `?parentId` | `{items}` |
| GET | `/api/categories/:id` | 获取类目详情 | - | `{category}` |

### 3.6 购物车模块 `/api/cart`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| GET | `/api/cart` | 获取购物车 | - | `{items}` |
| POST | `/api/cart` | 添加商品 | `{productId, skuId, quantity}` | `{item}` |
| PUT | `/api/cart/:id` | 更新数量 | `{quantity}` | `{item}` |
| DELETE | `/api/cart/:id` | 删除商品 | - | `{success}` |
| DELETE | `/api/cart/clear` | 清空购物车 | - | `{success}` |

### 3.7 订单模块 `/api/orders`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| POST | `/api/orders` | 创建订单 | `{items: [{skuId, quantity}], addressId, couponId?}` | `{order}` |
| GET | `/api/orders/:id` | 获取订单详情 | - | `{order}` |
| GET | `/api/orders` | 订单列表（买家） | `?status&page&limit` | `{items, total, page, limit}` |
| GET | `/api/orders/merchant` | 订单列表（商家） | `?status&page&limit` | `{items, total, page, limit}` |
| PUT | `/api/orders/:id/pay` | 支付订单 | `{paymentMethod}` | `{order}` |
| PUT | `/api/orders/:id/ship` | 发货 | `{trackingNo, company}` | `{order}` |
| PUT | `/api/orders/:id/receive` | 确认收货 | - | `{order}` |
| PUT | `/api/orders/:id/cancel` | 取消订单 | `{reason}` | `{order}` |
| POST | `/api/orders/:id/refund` | 申请退款 | `{reason, amount?}` | `{order}` |
| PUT | `/api/orders/:id/refund/approve` | 同意退款（商家） | - | `{order}` |
| PUT | `/api/orders/:id/refund/reject` | 拒绝退款（商家） | `{reason?}` | `{order}` |

### 3.8 评价模块 `/api/reviews`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| POST | `/api/reviews` | 创建评价 | `{orderId, productId, rating, content, images}` | `{review}` |
| GET | `/api/reviews` | 评价列表 | `?productId&shopId&page&limit` | `{items, total, page, limit}` |
| PUT | `/api/reviews/:id/reply` | 商家回复 | `{reply}` | `{review}` |

### 3.9 营销模块 `/api/promotions`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| POST | `/api/promotions` | 创建活动 | `Promotion` | `{promotion}` |
| GET | `/api/promotions/:id` | 获取活动详情 | - | `{promotion}` |
| GET | `/api/promotions` | 活动列表 | `?shopId&type&status&page&limit` | `{items, total, page, limit}` |
| PUT | `/api/promotions/:id` | 更新活动 | `Partial<Promotion>` | `{promotion}` |
| DELETE | `/api/promotions/:id` | 删除活动 | - | `{success}` |

### 3.10 广告模块 `/api/advertisements`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| POST | `/api/advertisements` | 创建广告 | `Advertisement` | `{advertisement}` |
| GET | `/api/advertisements/:id` | 获取广告详情 | - | `{advertisement}` |
| GET | `/api/advertisements` | 广告列表 | `?shopId&type&status&page&limit` | `{items, total, page, limit}` |
| PUT | `/api/advertisements/:id` | 更新广告 | `Partial<Advertisement>` | `{advertisement}` |
| PUT | `/api/advertisements/:id/pause` | 暂停广告 | - | `{advertisement}` |
| PUT | `/api/advertisements/:id/resume` | 恢复广告 | - | `{advertisement}` |

### 3.11 财务模块 `/api/finance`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| GET | `/api/finance/balance` | 获取余额 | - | `{balance, frozenBalance}` |
| GET | `/api/finance/transactions` | 交易流水 | `?type&startDate&endDate&page&limit` | `{items, total, page, limit}` |
| POST | `/api/finance/withdraw` | 提现 | `{amount}` | `{transaction}` |
| POST | `/api/finance/deposit` | 充值（虚拟） | `{amount}` | `{transaction}` |
| GET | `/api/finance/profit` | 利润统计 | `?startDate&endDate` | `{revenue, cost, profit, profitRate}` |

### 3.12 数据统计模块 `/api/statistics`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| GET | `/api/statistics/dashboard` | 数据大盘 | `?shopId&startDate&endDate` | `{gmv, orders, visitors, conversionRate, ...}` |
| GET | `/api/statistics/sales` | 销售统计 | `?shopId&groupBy=day/week/month` | `{data}` |
| GET | `/api/statistics/traffic` | 流量分析 | `?shopId&source` | `{data}` |
| GET | `/api/statistics/products/ranking` | 商品排行 | `?shopId&sortBy=sales/views/profit` | `{items}` |

### 3.13 地址模块 `/api/addresses`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| GET | `/api/addresses` | 地址列表 | - | `{items}` |
| POST | `/api/addresses` | 新增地址 | `Address` | `{address}` |
| PUT | `/api/addresses/:id` | 更新地址 | `Partial<Address>` | `{address}` |
| DELETE | `/api/addresses/:id` | 删除地址 | - | `{success}` |
| PUT | `/api/addresses/:id/default` | 设为默认 | - | `{address}` |

### 3.14 管理员模块 `/api/admin`

| 方法 | 路径 | 说明 | 入参 | 返回 |
|------|------|------|------|------|
| GET | `/api/admin/shops` | 所有店铺 | `?status&page&limit` | `{items, total, page, limit}` |
| PUT | `/api/admin/shops/:id/audit` | 审核店铺 | `{approved, reason?}` | `{shop}` |
| PUT | `/api/admin/shops/:id/suspend` | 暂停店铺 | `{reason?}` | `{shop}` |
| GET | `/api/admin/users` | 所有用户 | `?role&page&limit` | `{items, total, page, limit}` |
| GET | `/api/admin/statistics` | 平台统计 | `?startDate&endDate` | `{data}` |

---

## 四、通用约定

### 4.1 请求头
```
Authorization: Bearer <token>
Content-Type: application/json
```

### 4.2 响应格式
```typescript
// 成功
{
  "success": true,
  "data": { ... },
  "message": "操作成功"
}

// 失败
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "错误描述"
  }
}

// 分页
{
  "success": true,
  "data": {
    "items": [...],
    "total": 100,
    "page": 1,
    "limit": 20
  }
}
```

**注意**：所有列表接口统一返回 `{items, total, page, limit}` 格式，前端已做兼容处理。

### 4.3 错误码
| 错误码 | 说明 |
|--------|------|
| AUTH_REQUIRED | 未登录 |
| AUTH_INVALID | Token无效 |
| PERMISSION_DENIED | 无权限 |
| NOT_FOUND | 资源不存在 |
| VALIDATION_ERROR | 参数校验失败 |
| INSUFFICIENT_BALANCE | 余额不足 |
| INSUFFICIENT_STOCK | 库存不足 |
| SHOP_NOT_ACTIVE | 店铺未激活 |
| PRODUCT_OFFSHELF | 商品已下架 |

### 4.4 分页参数
```
page: 页码（从1开始）
limit: 每页数量（默认20，最大100）
```

### 4.5 排序参数
```
sort: 排序字段
order: asc/desc
```

---

## 五、Mock 数据示例

### 5.1 商品列表 Mock
```json
{
  "success": true,
  "data": {
    "products": [
      {
        "id": "prod_001",
        "shopId": "shop_001",
        "title": "2024新款春季女装连衣裙",
        "subtitle": "气质修身 显瘦百搭",
        "mainImages": [
          "https://via.placeholder.com/800x800?text=主图1",
          "https://via.placeholder.com/800x800?text=主图2"
        ],
        "skus": [
          {
            "id": "sku_001",
            "name": "红色/S",
            "price": 199.00,
            "stock": 100
          },
          {
            "id": "sku_002",
            "name": "红色/M",
            "price": 199.00,
            "stock": 150
          }
        ],
        "salesCount": 2341,
        "status": "active"
      }
    ],
    "total": 50,
    "page": 1,
    "limit": 20
  }
}
```

### 5.2 订单详情 Mock
```json
{
  "success": true,
  "data": {
    "order": {
      "id": "order_001",
      "orderNo": "202612090001",
      "buyerId": "user_001",
      "shopId": "shop_001",
      "items": [
        {
          "productId": "prod_001",
          "skuId": "sku_001",
          "productName": "2024新款春季女装连衣裙",
          "skuName": "红色/S",
          "price": 199.00,
          "quantity": 2,
          "totalAmount": 398.00
        }
      ],
      "totalAmount": 398.00,
      "discountAmount": 20.00,
      "shippingFee": 0,
      "payAmount": 378.00,
      "status": "paid",
      "shippingAddress": {
        "name": "张三",
        "phone": "13800138000",
        "province": "浙江省",
        "city": "杭州市",
        "district": "西湖区",
        "detail": "文三路100号"
      },
      "createdAt": "2026-12-09T12:00:00Z"
    }
  }
}
```

---

## 六、开发约定

1. **ID生成**: 使用 UUID 或雪花算法
2. **时间格式**: ISO 8601（`2026-12-09T12:00:00Z`）
3. **金额**: 使用数字类型，单位为元，保留2位小数
4. **状态枚举**: 使用大写字符串（如 `PAID`、`ACTIVE`、`SHIPPED`），不使用小写或数字
5. **软删除**: 重要数据使用 `deletedAt` 字段软删除
6. **分页格式**: 统一使用 `{items, total, page, limit}`，前端已做兼容

---

## 七、变更日志

### v1.1 (2026-12-11)
- 技术栈更新：前端改为纯 HTML+JS（无构建链）
- 分页格式统一：所有列表接口返回 `{items, total, page, limit}`
- 状态枚举统一：改为大写（`PAID`/`ACTIVE`/`SHIPPED` 等）
- 新增接口：`PUT /orders/:id/refund/approve` 和 `PUT /orders/:id/refund/reject`
- 店铺审核：传参改为 `{approved, reason?}`
- 暂停店铺：`reason` 改为可选

### v1.0 (2026-12-09)
- 初始版本
