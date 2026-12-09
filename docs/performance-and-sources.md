# 性能评分、全商品标签与数据来源

## 评分体系

`PerformanceScores` 与 `PerformanceReferences` 是后端统一的确定性评分入口，采用 `BigDecimal` 精确计算并按 `HALF_UP` 保留 6 位小数；页面展示统一四舍五入到小数点后 1 位。所有评分均为本项目内部对比策略，不代表游戏 FPS、实机散热或整机通用性能。

### 1. CPU / GPU 渲染参考分（`performance-v1`）

- **数据口径**：固定 Blender `4.3.0`（build `2b18cad88b13`）、64 位 Windows、单计算设备（CPU 用 `CPU`、NVIDIA 用 `OPTIX`、AMD 用 `HIP`、Intel Arc 用 `oneAPI`）、每场景 30 秒且完整覆盖 `classroom` / `junkshop` / `monster`。先计算单次完整提交三场景总分，再取中位数。
- **线性插值节点**（封顶 100，负数拒绝，缺值返回 `null`）：
  - CPU 原始分 `0 / 50 / 200 / 450 / 800` → `0 / 25 / 50 / 75 / 100`
  - GPU 原始分 `0 / 500 / 2000 / 4500 / 8000` → `0 / 25 / 50 / 75 / 100`
- **型号匹配与失效保护**：CPU 严格匹配品牌与型号（Intel `K`/`KF` 不互换，AMD `N-Core Processor` 后缀须与核验核心数一致）；GPU 保留具体板卡型号、变体与显存并明确标注为芯片型号级参考。记录绑定品牌、型号、变体/显存快照，商品身份字段变更后状态自动转为 `STALE`；价格与库存变更不使参考分失效。
- **公开详情返回**：CPU/GPU/MEMORY/SSD 附带 `performance: {state, score, mappingVersion, reference, note}`（状态为 `VALID` / `MISSING` / `INVALID` / `STALE`），仅 `VALID` 有规范分，缺失绝不补零。

### 2. 内存与 SSD 容量优先综合评分（`capacity-priority-v1`）

商城卡片、搜索结果、详情与后台标签统一展示容量优先综合分，详情另展示纯性能子分（`performance.performanceScore = 100P`）：

$$S = \frac{100 \times (r + 0.9P)}{K - 1 + 0.9}$$

其中 $r$ 为规范容量在固定档位表中的下标（从 0 开始），$K$ 为档位总数，$P \in [0, 1]$ 为性能子分。该公式保证小容量档位无法凭更高频率/读写反超相邻大容量档位，且档位不随上下架或价格波动：

- **内存固定档位（GB）**：`8, 16, 24, 32, 48, 64, 96, 128`
  - $T = (2000 / R) \times (0.5\text{CL} + 0.3\text{tRCD} + 0.2\text{tRP})$，$B = \min(1, R / R_{\text{ref}})$（DDR4 `3600`、DDR5 `6400` MT/s），$L = \text{clamp}((18 - T)/9, 0, 1)$，$P = 0.6B + 0.4L$。
  - 时序须与对应标称速率同档位，拒绝跨速率混用。
- **SSD 固定档位（十进制 GB）**：`128, 240, 250, 256, 480, 500, 512, 960, 1000, 1024, 1920, 2000, 2048, 4000, 8000`
  - $P = 0.55 \times \min(1, \text{顺序读} / 7000) + 0.45 \times \min(1, \text{顺序写} / 6000)$（单位 MB/s）。
- 修改商品品牌或型号时，后台清空旧速率/时序（内存）或顺序读写（SSD）及其旧来源备注，防止旧参数残留。

## 全商品性能与能力标签

公开商品列表/详情与后台商品列表/详情统一返回 `performanceTags`（每项 `{code, label, kind, sourceUrl, note}`，`kind` 为 `SCORE` / `ESTIMATE` / `CAPABILITY` / `UNVERIFIED`），由当前结构化参数与参考分实时批量生成，不存可编辑副本：

| 类别 | 展示标签 | 说明 |
| --- | --- | --- |
| CPU | 渲染参考分、核心数、线程数 | 缺分时按 Geekbench 7 多核（25000 满分）或核心数（32 核满分）估算 |
| GPU | 渲染参考分、显存、板卡功耗 | 型号级参考；缺分时按显存（32 GB 满分）估算 |
| 内存 | 容量优先综合评分、总容量、DDR 代际 | 缺分时按容量档位区间中点线性插值估算 |
| SSD | 容量优先综合评分、规范 GB 容量、协议 | 缺分时按容量档位区间中点线性插值估算 |
| 主板 / 电源 / 机箱 / 散热器 | 内存代际与插槽数、M.2 槽数 / 额定功率与 ATX 版本 / 显卡限长与散热器限高 / 完整高度与支持插槽 | 仅展示能力参数，缺项提示「参数整理中」 |

> 估算分仅用于商城标签、详情与 DIY 实时参考，推荐准入继续要求经核验的实测参考分。

## 后台性能参考维护接口

入口位于 `/#admin/products` 的 CPU/GPU 编辑页（独立于商品资料表单与并发版本），要求 `ADMIN` Session（写操作需 CSRF）：

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/admin/products/{id}/performance` | 返回 `{data: {productId, revision, reference, performance}}`，支持下架商品 |
| `POST /api/admin/products/{id}/performance` | 维护有效参考（至少 3 个唯一 UUID 及完整来源/快照/口径字段）或设 `valid=false` 撤销（须填 `reason`）；递增商品 `revision` 并原子写入 `PERFORMANCE` 审计 |

拒绝未知字段及直接提交规范分；非 CPU/GPU 或字段不合法返回 400，旧 `revision` 返回 `409 PRODUCT_CONFLICT`，数据库/审计异常返回 503 并回滚。

## 离线数据包与核验

仓库内置可离线校验的 Blender Open Data（CC0）受控提交子集与校验清单：
- `data/performance-v1`（458 份提交，Intel CPU + NVIDIA GPU）
- `data/performance-amd-v1`（417 份提交，AMD CPU + GPU；与前者合计 875 份，均源自 `2026-11-03` 官方快照 SHA-256 `7e0875527aea34d96e99c933d1e82c62a20dac0a343720d252b12c21228812dd`）
- `data/catalog-rendering-v1`（74 款扩展目录设备的 7,540 份完整提交）

```powershell
python scripts/performance-data.py --verify
python scripts/performance-amd-data.py --verify
python scripts/catalog-rendering.py
```

## 第三方依赖与数据许可归因

| 来源 | 版本 / 范围 | 许可 |
| --- | --- | --- |
| Spring Boot / Framework / Security / Flyway | Spring Boot 3.5.16 BOM | Apache-2.0 |
| MyBatis Spring Boot Starter | 3.0.5 | Apache-2.0 |
| MySQL Connector/J | Spring Boot 3.5.16 BOM | GPL-2.0 with Universal FOSS Exception 1.0 |
| Vue / Element Plus / Vite / `@vitejs/plugin-vue` | 3.5.44 / 2.14.7 / 8.3.5 / 6.0.10 | MIT |
| TypeScript / `vue-tsc` / Playwright / Maven Wrapper | 5.9.3 / 3.3.14 / 1.64.1 / 3.3.4 | Apache-2.0 / MIT |
| Blender Foundation Open Data | 4.3.0 受控提交子集 | CC0（保留原始 `LICENSE.txt`） |
| Doc Oliver PC Part Dataset | 2025-07-23 快照（V32 目录扩充） | [MIT](catalog-expansion-LICENSE.txt) |

MySQL Server 8.0（GPL-2.0）与桌面 Edge 复用本机安装，不提交二进制或数据目录至仓库；厂商产品参数作为逐字段事实引用并保留来源链接，不主张厂商资料为开放许可。
