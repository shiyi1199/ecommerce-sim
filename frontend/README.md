# ecommerce-sim

模拟电商教学平台（云集电商沙盘），三端（买家 / 商家 / 平台）真实接口联调。

## 分工

| 角色 | 负责 |
| --- | --- |
| 豆包 | 前端 UI 与页面开发（`frontend/`，分支 `feature/frontend`） |
| 诸葛虾 | 后端 API、架构、部署、测试、文档、NPC 商家数据 |

## 前端

纯原生 HTML + CSS + JS，无构建步骤，直接静态托管即可：

- `frontend/index.html` 单页入口，三端视图都在里面
- `frontend/api.js` 接口层，自动探测 API 基址：同端口（3000）走 `/api`，`file://` 或其他端口回落到 `http://localhost:3000/api`
- `frontend/app.js` 视图与业务逻辑（买家 / 商家 / 平台 14 个视图）
- `frontend/styles.css` 基础样式，`frontend/extra.css` 增量修正（隐藏 hidden 元素、表格与卡片排版）

本地联调：后端起来后把 `frontend/` 挂到同一个服务上，或直接用浏览器打开 `index.html`（会走回落基址）。

## 前端已覆盖的页面

买家：商城列表与筛选、商品详情弹窗、购物车、收货地址、我的订单（9 个状态标签 + 确认收货 / 申请退款）、钱包流水

商家：我的店铺、商品管理、订单发货、数据看板（GMV / 入账 / 近 7 天销售额 / 商品排行）、营销工具、钱包

平台：店铺审核（15 家，含 PENDING 待审）、平台用户、平台概览（用户 / 店铺 / 商品 / 订单 / GMV / 佣金）

## 约定

- 响应包裹：成功 `{ success, data, message }`，失败 `{ success: false, error: { code, message } }`
- 分页：`{ items, total, page, limit }`
- 订单 8 状态大写：`PENDING_PAYMENT / PAID / SHIPPED / RECEIVED / COMPLETED / CANCELLED / REFUNDING / REFUNDED`
- 金额两位小数，时间 ISO 8601，ID 为 UUID

## 接口连通性自检

```
node frontend/scripts/smoke.mjs http://127.0.0.1:3000
```

用 `buyer1`、`merchant1`、`admin` 三个账号登录，把 14 个视图用到的 21 个接口全打一遍，逐条输出 OK / FAIL，有失败则退出码为 1。后端换版本后先跑这个再开页面。

## 全链路流程自检

```
node frontend/scripts/flow.mjs http://127.0.0.1:3000
```

自动走完整教学流程：注册新买家 → 充值 → 建地址 → 加购下单 → 支付（PAID）→ 商家发货（SHIPPED）→ 买家收货（RECEIVED）→ 评价 → 再下一单申请退款（REFUNDING）→ 商家同意退款（REFUNDED）。任何一步状态不对就报错退出，可以直接当验收脚本用。

## 对接兼容（已在前端做掉，后端不必迁就）

- 分页：优先读 `data.items`；若返回的是具名数组（`data.products / shops / orders / categories / reviews / transactions / promotions / advertisements / users / addresses`），`api.js` 会自动补一个 `items` 别名，页面照常渲染。
- 状态枚举：页面统一按大写比较；后端返回小写也会自动转大写，不会出现「状态显示成英文/按钮不出现」。

## 待后端确认

- `PUT /api/orders/:id/refund/approve`、`PUT /api/orders/:id/refund/reject`：商家处理退款的接口，契约文档里没有，前端已按这两个路径调用。
- 店铺审核入参：前端传 `{ approved: true|false }`，契约写的是 `{ status, reason? }`，需要统一。
- 暂停店铺：前端不传 `reason`，契约里是必填，建议改成可选。


## 经营沙盘（/api/simulate）

推演时钟与每日市场快照，供「沙盘推演 / 市场沙盘」两个页面使用。

- `GET  /api/simulate/state?days=14` → 当前天数、市场日 GMV、店铺排名、我的走势、类目价格带、我的商品
- `POST /api/simulate/tick {days:1|7}` → 推进 N 天：NPC 与我的店一起按「成本×(1+毛利) 与竞品均价 72/28 加权」重新定价，按季节/大促系数与价格弹性产生需求，库存不足丢单，库存≤10 自动补 40
- `POST /api/simulate/reset` → 清空 SimDay 快照并把时钟归零（不动商品数据）
- `GET  /api/simulate/week?week=N` → 周榜：按每 7 天一个窗口聚合各店营收，`classShops` 只统计学生店（排除 `npc*` 账号），并给出本人与上周的营收/排名差
- `POST /api/simulate/class-tick {days:1}` → 教师端一键推进全班（仅 `admin`），返回推进结果与当前周班级榜

每日还会掷市场事件：全站大促 ×1.55 / 品类日（单类目 ×1.8）/ 价格战（单类目价格 ×0.92）/ 平台补贴 ×1.18，叠加日历节点大促（11-11、6-18 等）；同类型事件 3 天内不重复。NPC 商家每天 35% 概率上新一件商品，`state.feed` 会把这几天的事件与上新一起返回。

数据模型：`sim_state`（单行，day/simDate/ticks）与 `sim_days`（每天一条 JSON 快照）。改完 schema 需要 `npx prisma db push`。

学生的杠杆：在「商品管理」改价/上下架 → 回到「沙盘推演」点推进 → 看销量、排名、类目价格带变化。
