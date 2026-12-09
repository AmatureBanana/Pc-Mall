# 购物车与预结算契约

本人持久化购物车同时管理**单品行**与**完整 DIY 配置组**，身份严格取自服务端 Session（拒绝任何客户端 `user_id`/`accountId` 字段；他人资源返回 `404 CART_ITEM_NOT_FOUND`）。所有接口要求已登录，写接口要求 CSRF，业务响应均带 `Cache-Control: no-store`。购物车读写**不预占库存、不扣减库存、不锁价**。

## 接口一览

| 方法与路径 | 请求 / 说明 |
| --- | --- |
| `GET /api/cart` | 返回 `{revision, items, configurations, total, validTotal, validCount, lineCount}`；无记录时 `revision=0` |
| `POST /api/cart/items` | `{productId, quantity, requestKey}`：加购单品并合并同 SKU（单行限 1～99 件） |
| `POST /api/cart/items/{itemId}/quantity` | `{quantity}`：设置单品绝对数量（1～99 且不超过可售库存） |
| `DELETE /api/cart/items/{itemId}` | 删除单品行 |
| `POST /api/cart/configurations` | `{selections, integratedGraphicsCpuId?, memoryQuantity?, origin?, confirmation?}`：复验并整组入车，相同配置去重返回已有组 |
| `POST /api/cart/configurations/{id}` | 在 `revision` 与 `editToken` 匹配时，重验后原子替换本人整组（保留原组 ID） |
| `DELETE /api/cart/configurations/{id}` | 删除本人整组及其明细，不影响单品与其他组 |
| `POST /api/cart/checkout-preview` | `{revision, itemIds, configurationIds, quoteToken?}`：对选中项执行聚合库存、兼容与报价复验，不创建订单 |

## 单品、配置组与同 SKU 库存聚合

- **配置组规则**：引用商城真实销售 SKU（无独立整机 SKU 或整机库存），每类一个 SKU，内存可选 1～4 根、其余类别各 1 件，必须通过完整 F03 九项兼容检测与显卡明确选择校验。组内配件不可拆分购买或单独删改。
- **去重与来源**：配置身份由规范类别顺序、商品引用与数量决定，以 `(cart_id, signature)` 唯一约束兜底；重复提交仍复验当前数据但新增需求为 0 且不递增 `revision`。支持 `origin=DIY|RECOMMENDATION`。
- **同 SKU 全车聚合**：同一 SKU 可同时出现在单品行与多个配置组中，各自保留归属。加购或改量时汇总本人全车该 SKU 需求，超过当前可售库存即拒绝并保持原记录不变。单品 99 件上限仅作用于单行，跨项聚合需求不受 99 件限制。
- **实时诊断**：`GET /api/cart` 按当前售价、库存与参数实时计算；单品状态为 `VALID` / `OFF_SALE` / `OUT_OF_STOCK` / `INSUFFICIENT_STOCK`，配置组另增 `INCOMPATIBLE` 与 `UNVERIFIED` 并附 `reasons`。失效项保留供修复或移除，`total` 合计全部当前金额，`validTotal` 仅合计有效单品与完整有效组。

## 幂等、并发与锁序

- 单品加购使用 `requestKey`（8～64 位字母、数字或 `._:-`，`cart_request` 主键 `(account_id, request_key)`）：同键同内容重放首次结果不重复加购，同键不同内容返回 `409 IDEMPOTENCY_KEY_REUSED`。
- 写入先在本人购物车行锁内串行化，配置组与预结算再按商品 ID 升序取得相关商品共享行锁，建立一致快照后复验。整组写入/替换在同一事务内提交或回滚，不产生半组。
- 常见业务错误：`400 INVALID_CART_INPUT`、`404 PRODUCT_NOT_FOUND` / `CART_ITEM_NOT_FOUND`、`409 PRODUCT_NOT_SELECTABLE` / `CART_QUANTITY_LIMIT` / `CART_STOCK_LIMIT` / `CART_CONFLICT` / `CONFIGURATION_NOT_COMPATIBLE` / `CONFIGURATION_DUPLICATE` / `CONFIGURATION_RECONFIRMATION_REQUIRED` / `CART_SELECTION_INVALID`、`503 CART_UNAVAILABLE`。

## 整组编辑、预结算与页面交互

- **整组入车与编辑**：DIY 整组入车成功后清空普通 DIY 工作区草稿（失败或结果未知时保留）；点击购物车内「返回 DIY 编辑」载入该组并绑定 `editToken`，编辑过程不覆盖普通 DIY 草稿，保存前须主动确认。
- **混合预结算**：`POST /api/cart/checkout-preview` 仅按本次选中的 `itemIds` 与 `configurationIds` 聚合 SKU 需求并复验 F03（未选中项不阻断）。首次返回 `status=CONFIRMATION_REQUIRED` 与 `quoteToken`（绑定用户、修订、选中项、数量、现价、商品修订与参数指纹，不锁价不预占）；携带同一 `quoteToken` 复核无变化返回 `READY`，变价或参数变化返回 `RECONFIRMATION_REQUIRED` 与新报价。
- **结算交互**：页面「结算订单」按钮自动完成报价复验并直接创建待支付订单（详见 [订单、支付与取消超时](orders.md)）；若核验期间发生变价、价格与展示不一致或被拒绝，弹出二次确认或错误反馈，未知提交结果沿用原 `requestKey` 恢复。
