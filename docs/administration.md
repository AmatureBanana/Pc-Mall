# 管理后台与库存预占契约

管理后台所有接口位于 `/api/admin/**`，要求有效 `ADMIN` Session（匿名 `401`、普通 `USER` `403`，写操作须带当前 Session CSRF 令牌）。所有写操作与通用审计服务 `AdministrationAudit.record`（`MANDATORY` 事务传播）在同一事务内原子提交或回滚；审计写入失败返回 `503` 并回滚业务。

## 1. 商品管理（`/#admin/products`）

| 方法与路径 | 行为 |
| --- | --- |
| `GET /api/admin/products` | 按 `keyword`（名称/SKU/品牌/型号）、`category`、`status`、`page`（≥1）、`size`（1～100）分页查询 |
| `GET /api/admin/products/{id}` | 返回含下架商品的完整详情、当前 `price`、`stock`、`reservedStock`、参数、`performanceTags` 与 `revision` |
| `GET /api/admin/products/schema?category=CPU` | 返回该分类字段类型、单位、上架必需标识与合法词汇表 |
| `POST /api/admin/products` | 新建默认 `OFF_SALE` 草稿（唯一 SKU 1～80 位、八类之一，初始库存 0，可选初始售价） |
| `POST /api/admin/products/{id}` | 需带 `revision` 完整替换可编辑资料与结构化参数（不修改 SKU/类别/价格/库存/状态/ID）；已上架商品编辑后仍须满足上架要求 |
| `POST /api/admin/products/{id}/status` | `{revision, status}` 切换 `ON_SALE`/`OFF_SALE`；上架校验售价 > 0 及所有非空参数具备 HTTP(S) 来源，不满足返回 `400 PRODUCT_NOT_READY` |
| `GET /api/admin/products/{id}/audit` | 返回该商品最近 100 条审计记录（覆盖资料、上下架、调价、调库存与性能评分） |

- 并发控制：先锁商品行再校验 `revision`，版本过期返回 `409 PRODUCT_CONFLICT`，重复 SKU 返回 `409 DUPLICATE_SKU`。无物理删除接口。
- 性能评分维护见 [性能评分、全商品标签与数据来源](performance-and-sources.md#后台性能参考维护接口)。

## 2. 调价、库存调整与底层预占服务

| 方法与路径 | 输入与规则 |
| --- | --- |
| `POST /api/admin/products/{id}/price` | `{revision, price, reason}`：`price` 为 > 0、最多 10 位整数 2 位小数的 CNY 字符串，`reason` 非空且 ≤ 500 字符；同价幂等不递增版本；冲突 `409 PRODUCT_CONFLICT` |
| `POST /api/admin/products/{id}/stock` | `{delta, reason}`：`delta` 为非零 32 位整数（正数入库、负数扣减可售量），在商品行锁内基于最新值累加；不足或越界 `409 STOCK_CONFLICT` |

- 禁止直接覆盖 `stock` 或 `reservedStock`；资料表单与调价表单各自维护并发版本，库存调整不会替旧草稿自动推进版本。
- **内部预占服务 `ProductInventory`**（无浏览器接口，由订单服务在同一 `REQUIRED` 事务内调用）：
  - `stock`（可售）与 `reserved_stock`（预占）均非负且合计 ≤ `2147483647`；预占记录保存在 `stock_reservations` / `stock_reservation_items`。
  - `reserve(reference, quantities[, finalValidator])`：按固定锁序（预占头 → 商品 ID 升序写锁）锁定后执行最终校验并扣减可售、增加预占、递增 `revision`；同 `reference` 同内容幂等返回，内容不同或已释放后重用拒绝。
  - `release(reference)`：仅按持久化明细一次性恢复可售并减少预占，状态转 `RELEASED`（下架不阻止释放，重复/并发释放只生效一次）。

## 3. 普通用户管理（`/#admin/users`）

| 方法与路径 | 行为 |
| --- | --- |
| `GET /api/admin/users` | 仅查询 `USER`；支持 `username`（忽略首尾空白、不区分大小写字面子串，≤20 字符）、`status`（`ACTIVE`/`DISABLED`）、`page`/`size` |
| `GET /api/admin/users/{id}` | 普通用户详情（不含密码、哈希、凭据版本与 Session）；不存在或目标为 `ADMIN` 返回 `404` |
| `POST /api/admin/users/{id}/status` | 仅接受 `{status, revision}`；尝试修改任意 `ADMIN` 返回 `403 ADMIN_PROTECTED`；旧版本 `409 USER_CONFLICT` |
| `GET /api/admin/users/{id}/audit` | 返回该用户最近 100 条启禁审计 |

- 锁账户行并校验 `administration_revision`；状态实际变化时同步递增 `credential_version`，使被禁用用户的既有与休眠会话立即失效（重新启用后亦须重新登录）。不提供改角色、重置密码或物理删除，保留历史业务数据。

## 4. 后台订单管理（`/#admin/orders`）

| 方法与路径 | 行为 |
| --- | --- |
| `GET /api/admin/orders` | 跨用户分页查询（`orderNumber`、`username` 字面子串、`accountId`、`status`、`page`、`pageSize=10/20/50`），按下单时间与订单号倒序 |
| `GET /api/admin/orders/{number}` | 返回 `{buyer: {id, username, nickname}, order}`；商品明细与分组均读成交快照 |
| `POST /api/admin/orders/{number}/complete` | 空体或 `{}`（额外字段 `400 INVALID_COMPLETION_INPUT`）；在订单行锁内仅允许 `PAID` → `COMPLETED`，记录 UTC `completedAt`、`completedBy` 并原子写 `COMPLETE` 审计；已 `COMPLETED` 重试幂等，其余状态 `409 ORDER_NOT_COMPLETABLE` |
| `GET /api/admin/orders/{number}/audit` | 返回该订单最近 100 条审计记录 |

完成交易不再次调用库存预占、扣减或释放；无通用订单编辑或后台取消接口。
