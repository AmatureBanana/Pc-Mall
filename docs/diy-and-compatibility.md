# DIY 装机工作区与统一兼容检测

## DIY 三栏工作区（`/#diy`）

游客与登录用户均可进入 `/#diy` 自由选配。三栏结构：左侧展示八类硬件进度（CPU、独立散热器、主板、内存、显卡、SSD、电源、机箱）与已选商品；中间提供品牌筛选、类内搜索与候选卡片；右侧展示参考总价、三场景实时评分、兼容性冲突与修订建议及底部操作。

- **选配约束**：每类最多选一个 SKU；内存按单根销售，可选 1～4 根（受主板插槽、可售库存与 4 根上限约束），其他类别各 1 件。缺货商品仅展示不可新选；重置配置需二次确认。
- **核显候选**：选中具备已核验核显（`integratedGraphics=true`）的 CPU 后，显卡候选首位固定显示「核显（使用 CPU 自带）」，额外价格 ¥0.00，不创建独立商品或 SKU，通过可选字段 `integratedGraphicsCpuId` 绑定当前 CPU（与 `GPU` 互斥）。更换/移除 CPU 或改选独显会自动清理核显选择。
- **自动静默刷新**：任意配件变动或核显切换均在后台静默刷新报价与兼容检测（保留既有视图避免闪烁），由取消控制器、请求身份与修订号阻止旧响应覆盖；点击转入购物车、手动刷新、切回页面或可见状态每 30 秒触发权威重验。

### 服务端参考报价接口

`GET /api/diy/quote?revision=2&CPU=1&MEMORY=7&memoryQuantity=2&assessPerformance=1`（匿名只读，`Cache-Control: no-store`，不持久化工作区、不预占库存）。

- 接受 `revision`、八类每类至多一个正整数商品 ID、可选 `memoryQuantity`（1～4，>1 时须选内存）、可选 `assessPerformance=1` 及 `integratedGraphicsCpuId`。非法输入返回 `400 INVALID_CONFIGURATION`，数据库故障返回 `503 CATALOG_UNAVAILABLE`。
- 返回 `items`（含每项 `state`：`VALID` / `NOT_FOUND` / `CATEGORY_MISMATCH` / `OFF_SALE` / `OUT_OF_STOCK`）、`total`（全部有效时的参考总价，有问题为 `null`）、`validSubtotal`（仅有效项合计）。

### DIY 实时三场景评分（`unified-scene-v2`）

携带 `assessPerformance=1` 且存在有效核心件（CPU、显卡或核显、内存、SSD）时，报价响应返回 `assessment`：
- 与 [三场景预算推荐](scenario-recommendation.md) 共用四项子分与权重（相同配件与目录数据下逐位一致）。
- 办公需 CPU/内存/SSD，游戏与创作另需独显或经核验核显（DIY 中有效核显按 25 分计入游戏/创作）；缺核心件暂计 0 并通过 `missingCoreParts` 提示；无实测参考的 CPU/独显允许按核心数/显存估算并标记 `estimated`。
- 体验等级以 50 / 70 / 85 分为界：「起步配置」「基础可用」「流畅推荐」「性能充沛」（低于 50 且缺核心件提示「待补齐核心配件」）；就绪且低于 85 分的场景给出升级建议。

### 标签页状态与游客登录恢复

- `sessionStorage` 键 `pc-mall.diy.workspace.v1` 仅保存版本、修订号、商品引用、`source`、`memoryQuantity` 与 `integratedGraphicsCpuId`，不信任本地价格、库存或兼容结论。
- 诊断快照 `pc-mall.diy.seen.v1` 仅供登录恢复时对比价格/状态/参数变化，不作为任何准入或跳过重验凭证；登录框打开时冻结基线（`pc-mall.diy.sign-in.v1`）。
- 游客从工作区登录（或点击「转入购物车」触发登录）后返回 `/#diy`，保留原引用与修订并重新调用 `GET /api/diy/quote` 与 `POST /api/compatibility/check`；恢复后逐项提示失效引用、价格/库存变动及参数更新，管理员登录则直接进入后台。

---

## 统一兼容检测（`f03-core-tdp-power-v4`）

`CompatibilityService.check(revision, selections)` 为 DIY、推荐、购物车与混合下单共用的服务端权威入口；客户端旧结果、参数或通过标记均不构成准入依据。

### 接口契约

`POST /api/compatibility/check`（匿名可用，须携带 Session + CSRF，响应 `Cache-Control: no-store`）：

```json
{"revision":3,"CPU":1,"MOTHERBOARD":3,"GPU":5,"MEMORY":7,"SSD":9,"PSU":11,"COOLER":8,"CASE":12,"memoryQuantity":1}
```

选用核显时省略 `GPU` 并提交等于 `CPU` ID 的 `integratedGraphicsCpuId`。重复键、类别不符、伪造参数/金额/规则开关均返回 `400 INVALID_CONFIGURATION`；系统运行失败返回 `503`（`status=ERROR`、`corePassed=false`）。

### 九项核心规则与综合状态

在只读 `REPEATABLE_READ` 事务中读取当前 `products` 与 `product_specifications.parameters`（不缓存）；所有非空参数须具备 HTTP(S) 来源，否则视为 `UNKNOWN`：

| 规则 | 判定条件 |
| --- | --- |
| C01 | CPU `socket` = 主板 `socket` |
| C02 | 内存 `generation` ∈ 主板 `memoryGenerations`，且实装总条数 ≤ `memorySlots` |
| C03 | CPU `socket` ∈ 散热器 `supportedSockets` |
| C04 | 主板 `formFactor` ∈ 机箱 `supportedMotherboardFormFactors` |
| C05 | SSD `formFactor`/`interface`/`protocol` 同时匹配主板 `ssdSlots` 中同一有效组合 |
| C06 | 独显 `installationInterface` ∈ 主板 `gpuInterfaces`（无独显为 `NOT_APPLICABLE`；PCIe 代际差不自动失败） |
| C08 | 电源 `ratedPower` ≥ `ceil(1.15 × (CPU tdp + 独显 boardPowerEstimate + 80))`（精确十进制向上取整；核显不额外加计） |
| C09 | 独显 `length` ≤ 机箱 `maxGpuLength`（无独显为 `NOT_APPLICABLE`） |
| C10 | 散热器 `height` ≤ 机箱 `maxCoolerHeight` |

七类基础硬件（CPU、主板、内存、SSD、电源、机箱、独立散热器）加显卡栏显式选择（独显或已核验核显）为完整配置要求；C07 图形输出路径已移除。未执行的 P1 扩展项（E01～E06：BIOS、内存 QVL、供电线材、实际散热、冷排占位、通道共享）在 `unexecutedExtensions` 与默认折叠的「检测详情」中明示。

| 综合状态 | 条件 |
| --- | --- |
| `CORE_PASSED` | 完整且全部引用有效，九项执行完毕且适用项全 `PASS`（唯一 `corePassed=true`） |
| `INCOMPATIBLE` | 存在任一 `FAIL`（即使同时缺件或未知） |
| `INCOMPLETE` | 无 `FAIL` 但必要配件或显卡选择缺失 |
| `UNVERIFIED` | 完整且无 `FAIL`，但存在 `UNKNOWN` 或 `PENDING` |
| `ERROR` | 检测系统异常，不可用旧结果替代 |

响应携带 64 位 SHA-256 `catalogVersion`（覆盖规则版本、规范顺序商品引用、上下架状态与原始技术参数），参数变化立即产生新指纹。
