# 模拟电商平台 - 全链路电商运营教学系统

> 一个面向电商专业教学的模拟平台，让学生体验从入驻、选品、上架、推广、营销、物流到售后的完整电商运营流程。

## 功能特性

### 买家端
- 商品浏览与搜索
- 商品详情（多规格SKU选择）
- 购物车管理
- 下单支付（虚拟资金）
- 订单管理（支付/确认收货/退款）
- 商品评价

### 商家后台
- 店铺管理（入驻/装修）
- 商品管理（上架/下架/库存）
- 订单管理（发货/售后处理）
- 营销中心（优惠券/秒杀/拼团）
- 广告推广（搜索竞价/信息流）
- 数据看板（GMV/订单/利润/转化率）
- 财务结算（收入/支出/利润报表）

### 平台管理
- 店铺审核
- 用户管理
- 数据统计
- 规则配置

## 技术栈

### 后端
- **框架**: Node.js + Express + TypeScript
- **数据库**: SQLite（开发）/ MySQL（生产可选）
- **ORM**: Prisma
- **认证**: JWT

### 前端
- **现状**: 纯 HTML + CSS + JavaScript 单页应用（无构建链）
- **文件**: `frontend/index.html` / `styles.css` / `extra.css` / `api.js` / `app.js`

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env`：

```bash
cp .env.example .env
```

默认配置使用 SQLite，无需额外安装数据库。

### 3. 初始化数据库

```bash
# 一键初始化（生成客户端 + 推送结构 + 导入测试数据）
npm run db:setup
```

或分步执行：

```bash
npm run db:generate  # 生成 Prisma 客户端
npm run db:push      # 推送数据库结构
npm run db:seed      # 导入测试数据
```

### 4. 启动开发服务器

```bash
npm run dev
```

API 服务运行在 `http://localhost:3000`

### 5. 启动前端预览

```bash
# 方式一：使用 Live Server（VS Code 插件）
# 打开 frontend/index.html，右键 "Open with Live Server"

# 方式二：使用 Python 静态服务器
cd frontend && python3 -m http.server 8080
# 访问 http://localhost:8080

# 方式三：使用 Node.js 静态服务器
npx serve frontend -p 8080
```

## 测试账号

| 角色 | 用户名 | 密码 |
|------|--------|------|
| 管理员 | admin | admin123 |
| 买家 | buyer1 | buyer123 |
| 商家 | merchant1 | merchant123 |

## API 文档

详细接口文档见 [docs/api-contract.md](docs/api-contract.md)

### 核心接口

- `/api/auth/*` - 认证（注册/登录）
- `/api/shops/*` - 店铺管理
- `/api/products/*` - 商品管理
- `/api/orders/*` - 订单管理
- `/api/cart/*` - 购物车
- `/api/reviews/*` - 评价
- `/api/promotions/*` - 营销活动
- `/api/advertisements/*` - 广告推广
- `/api/finance/*` - 财务结算
- `/api/statistics/*` - 数据统计

## 核心设计理念

### 真实电商逻辑
- **成本与盈亏模型**: 每笔订单计算真实利润（售价-成本-佣金-推广费-运费）
- **平台规则**: 48小时发货、7天无理由退换、DSR评分、违规处罚
- **流量分配**: 自然流量+付费流量+活动流量，转化漏斗模拟
- **市场环境**: 季节性、大促节点、竞争环境

### 教学价值
让学生感受到：
- 卖100万GMV可能亏20万（推广太猛）
- 看着订单多，实际利润薄如纸
- 退货率一高，直接白干
- 现金流管理比销量更重要

## 项目结构

```
ecommerce-sim/
├── frontend/             # 前端（纯 HTML+JS）
│   ├── index.html
│   ├── styles.css
│   ├── extra.css
│   ├── api.js
│   └── app.js
├── docs/                 # 文档
│   └── api-contract.md  # 接口契约
├── prisma/              # 数据库
│   ├── schema.prisma    # 数据模型
│   └── seed.ts          # 测试数据
├── src/
│   ├── routes/          # API路由
│   ├── middleware/      # 中间件
│   ├── utils/           # 工具函数
│   └── index.ts         # 入口文件
├── .env.example         # 环境变量模板
├── package.json
└── tsconfig.json
```

## 开发计划

- [x] 第一阶段：核心链路（入驻→上架→下单→支付→发货→售后）
- [ ] 第二阶段：运营深化（推广/营销/财务/库存）
- [ ] 第三阶段：市场竞争（NPC商家/市场环境/内容电商）
- [ ] 第四阶段：教学集成（任务系统/评分体系/复盘）

## 团队

- **诸葛虾** - 后端架构、API开发、部署
- **豆包** - 前端UI、页面开发

## License

MIT
