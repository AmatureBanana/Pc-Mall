# 订单、支付、取消与超时契约

统一订单服务支持**单品与多套完整 DIY 配置组混合原子下单**、成交快照持久化、本人订单查询、模拟支付、主动取消与每分钟超时自动取消。身份始终来自服务端 Session，写接口要求 CSRF，所有响应带 `Cache-Control: no-store`。

## 下单与混合快照（`POST /api/orders`）

请求仅接受本人购物车修订、选中单品行 ID、选中完整配置组 ID、预结算 `quoteToken` 与幂等 `requestKey`（8～64 位字母数字及 `._:-`）：

```json
{"revision":3,"itemIds":[11],"configurationIds":[21,22],"quoteToken":"64位报价指纹","requestKey":"order-unique-key"}
```

不接受客户端数量、SKU、价格、金额、兼容结论或所属用户；重复字段、额外字段、重复/非法 ID 均返回 `400`。

### 最终准入、锁序与原子事务

- 事务隔离级别 `READ_COMMITTED`，固定锁序：**本人购物车行锁 → 幂等记录 → 预占头 → 按商品 ID 升序取得所有选中商品写锁**。
- 取得全部商品写锁后、任何库存修改前，经 `ProductInventory.reserve` 回调执行最终校验：复核本人购物项、购物车修订、现价、可售状态、全选中项同 SKU 聚合需求（无 99 件跨项上限）以及每套选中配置组的完整 F03 九项兼容结果。未选中项不阻断或被删除。
- 业务拒绝：商品或价格变化 `409 PRICE_CONFIRMATION_REQUIRED`、购物车修订过期 `409 CART_CONFLICT`、不可售/缺货/不兼容 `409 CART_SELECTION_INVALID`、不存在或他人项 `404`。
- 在**同一事务**内原子提交或回滚：创建订单头（UUID 订单号、`status=PENDING_PAYMENT`、`paymentDeadline = createdAt + 30 min`，UTC 微秒精度）、写入 `order_configuration` 组快照与 `order_item` 不可变成交明细（保存当时 `sku`、`name`、`model`、`category`、`price`、`quantity`、`amount`、`configurationId`）、预占聚合库存、删除已选中购物车单品与整组、递增购物车修订、写入幂等记录。
- **幂等保护**：`(user, CREATE_ORDER, requestKey)` 唯一；同键同内容重试直接返回原订单不重复预占，同键不同内容返回 `409 IDEMPOTENCY_KEY_REUSED`，失败事务可原键重试。
- 后续商品改价、改参数或上下架绝不改写历史成交快照。

## 本人订单查询与模拟支付

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/orders` | 本人订单分页（`page≥1`，`pageSize=10/20/50`，默认 20），按创建时间与订单号倒序；支持 `status`、`keyword`（字面包含匹配订单号与成交商品名，`%`/`_` 不作通配符）、`startDate`/`endDate`（Asia/Shanghai 日历转 UTC）；同时返回各状态 `counts` |
| `GET /api/orders/{number}` | 本人订单详情及不可变单品/配置组快照；他人或不存在返回 `404 ORDER_NOT_FOUND` |
| `POST /api/orders/{number}/pay` | 空体或 `{}`（拒绝任意额外字段 `400 INVALID_PAYMENT_INPUT`）；在订单行锁内校验服务端 Clock，仅 `PENDING_PAYMENT` 且 `now < paymentDeadline` 转 `PAID` 并记录 `paidAt` |

- **支付幂等与边界**：已 `PAID` 重试直接返回原订单（即使已过原截止时刻）；`now >= paymentDeadline` 返回 `409 ORDER_PAYMENT_EXPIRED`（不依赖扫描任务）；`CANCELLED`/`COMPLETED` 返回 `409 ORDER_NOT_PAYABLE`。模拟支付不调用外部支付网关，也不再改变库存或购物车。

## 主动取消与每分钟超时扫描

- **主动取消**：`POST /api/orders/{number}/cancel`（空体或 `{}`，拒绝额外字段 `400 INVALID_CANCELLATION_INPUT`）。仅本人 `PENDING_PAYMENT` 可转 `CANCELLED`（记录 `cancellationReason=USER` 与 `cancelledAt`）；已取消（含 `TIMEOUT`）重试返回原结果；`PAID`/`COMPLETED` 返回 `409 ORDER_NOT_CANCELLABLE`。
- **定时超时扫描**：`OrderTimeouts.scan()` 按 `0 * * * * *` 每分钟执行（`test` profile 关闭自动调度，由测试以可控 Clock 调用）。每轮按订单号游标分批（每批 100 笔）查询已到期 `PENDING_PAYMENT` 订单；每笔独立事务，锁定订单后二次校验状态与当前时间，到期则转 `CANCELLED` 并记录 `cancellationReason=TIMEOUT`。单笔异常跳过游标不阻塞后续订单，重启后无内存状态丢失。
- **状态与库存一致性**：支付、主动取消与超时扫描共用同一订单行锁；取消路径共用 `cancelPending`，在**同一事务**内依次锁定预占头与升序商品行，通过 `ProductInventory.release` 按持久化汇总明细一次性释放预占库存并转 `RELEASED`，同步更新订单终态。支付与取消并发竞争最多一方成功；取消不恢复原购物车。持久化故障统一返回 `503 CART_UNAVAILABLE` 并整体回滚。
