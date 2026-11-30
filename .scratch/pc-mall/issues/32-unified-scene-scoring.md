# 32: 统一智能推荐与手动 DIY 评分规则（三场景实时评分）（Codex 执行交接文档）

Status: ready

## 1. 背景与目标

当前系统存在两套彼此割裂的整机评分逻辑：
- **三场景预算推荐（`RecommendationScenario` + `RecommendationRules`）**：使用 `CPU + 显卡 + 内存容量 + SSD 容量` 四项加权评分。
- **手动 DIY（`DiyPerformance`）**：另起一套 8 项指标的木桶最小值算法，且强依赖 8 件全选齐 + 兼容通过 + 8 项实测数据全部齐全。

这导致三个明显的体验问题：
1. 手动 DIY 选配中途看不到评分，只要缺任一配件或任一细项实测数据就直接不显示评分，反馈不直观；
2. 从智能推荐一键转入 DIY 后，稍微修改一个配件就会从“推荐加权分”骤变为另一套“木桶分”，分数跳变大、用户难以理解；
3. 同一套硬件在推荐页和 DIY 页看到的是两套口径，维护和测试成本双倍。

本次改造目标：
1. **统一单一权威评分引擎**：让「三场景预算推荐」与「DIY 装机实时评估」100% 共用同一套硬件子分与三场景权重公式，推荐方案转入 DIY 后对应场景分**完全一致**。
2. **让三场景评分更贴合真实体验**：同一套配置同时计算 **办公 / 游戏 / 创作** 三个场景分，CPU 依据场景侧重单核/多核，显卡对办公和游戏/创作区分对待。
3. **手动 DIY 实时直观出分**：只要选了任意核心部件（CPU / 显卡或核显 / 内存 / 硬盘）即实时更新三条场景评分条；极少数缺实测数据的配件平滑回退到规格估算并温和提示，不再动不动空白无分。

---

## 2. 边界与红线（执行前必读）

- **不修改历史 Flyway 迁移文件**：全部基于现有数据库中的 `product_performance`（Blender 4.3.0）与 `product_specifications`（Geekbench 7 单/多核、显存、内存容量、SSD 容量等）参数实现，不新增或改写历史 SQL 迁移。
- **不削弱推荐搜索的数据严谨性**：后台管理员将某商品的 `product_performance.valid` 置为 `false`（或 `STALE` / `INVALID`）时，推荐引擎仍不得将其作为有效候选返回成功方案（保障 `ScenarioRecommendationTest` 既有安全与数据治理红线）。
- **不削弱兼容性准入与交易校验**：评分仅用于选购参考与推荐排序；购物车入车、预结算、下单仍严格以共享 F03 兼容检测（`corePassed && complete`）和实时价格库存为准。
- **不破坏商品卡片单品评分标签**：目录商品卡片/详情中的单品性能标签（`ProductPerformanceTags`、`PerformanceScores`、`CapacityPerformance`）保持原有契约不变。
- **测试只同步因统一规则变化的断言，禁止删除用例或弱化并发、权限、兼容及数据有效性校验**。

---

## 3. 统一评分数学模型（前后端与推荐引擎唯一口径）

建议在后端新建统一领域模块 **`backend/src/main/java/cn/zhuangjimao/catalog/SceneScoring.java`**（供 `RecommendationService` 与 `DiyPerformance` 共同调用）。

### 3.1 四个核心部件子分（均为 `0.000000`～`100.000000`，`BigDecimal` 计算）

#### 1) CPU 子分（按场景贴合单核 / 多核倾向）
先对已有 Geekbench 7 单核/多核做分段线性归一化（超过满分封顶 100，保留 6 位小数 `HALF_UP`）：
- **单核分 $S_{\text{single}}$**：`0 → 0`，`1800 → 40`，`2400 → 75`，`3200 → 100`
- **多核分 $S_{\text{multi}}$**：`0 → 0`，`6500 → 40`，`15000 → 75`，`25000 → 100`

各场景下的 CPU 实测分优先按 Geekbench 7 单多核加权计算：
- **办公（OFFICE）**：$0.60 \times S_{\text{single}} + 0.40 \times S_{\text{multi}}$（日常开关软件与多任务均衡偏单核）
- **游戏（GAMING）**：$0.70 \times S_{\text{single}} + 0.30 \times S_{\text{multi}}$（更看重单核响应与游戏帧率表现）
- **创作（CREATION）**：$0.30 \times S_{\text{single}} + 0.70 \times S_{\text{multi}}$（更看重多核渲染、导出与编译）

数据优先级与回退规则：
1. **状态拦截（防绕过后台失效标记）**：先读取 `PerformanceReferences.read(cpuId)`；若存在存储记录且状态为 `INVALID` 或 `STALE`（例如管理员显式标记为无效），在严格模式（推荐搜索）下直接返回 `null`（不可用）。
2. **优先实测**：若 CPU 拥有带有效来源的 `geekbench7SingleCore` 与 `geekbench7MultiCore`，按上方三场景单/多核权重计算（结果标记 `estimated = false`）。
3. **次选实测**：若缺 Geekbench 7 但拥有 `VALID` 的 Blender CPU 参考分（`PerformanceScores.score("CPU", raw)`），使用该 Blender 分（`estimated = false`）。
4. **仅 DIY 实时模式（`strict = false`）兜底估算**：若以上均缺失，按 `CatalogScoreEstimate` 同口径使用核心数估算（`cores / 32 * 100`，上限 100），并标记 `estimated = true`。推荐搜索模式（`strict = true`）不采用估算兜底，返回 `null`。

#### 2) 显卡子分（GPU）
- **独立显卡**：
  1. 优先采用 `PerformanceReferences.read(gpuId)` 中状态为 `VALID` 的 `PerformanceScores.score("GPU", raw)`（与既有节点 `1100 → 35`、`1400 → 40`、`4500 → 75`、`8000 → 100` 完全一致，`estimated = false`）。
  2. 仅 DIY 实时模式（`strict = false`）下，若缺有效 Blender 基准（且未选核显），回退显存估算分（`vram / 32 * 100`，上限 100，`estimated = true`）。推荐搜索模式（`strict = true`）必须有有效 Blender 分。
- **使用 CPU 核显（`integratedGraphicsCpuId != null`）**：
  - 须校验当前 CPU 具备有效 `integratedGraphics = true`。
  - 在 **办公** 场景中，GPU 权重为 `0%`（核显完全满足办公图形需求，不扣分）。
  - 在 **游戏 / 创作** 场景的 DIY 实时评估中，核显 GPU 分固定计为 **`25.000000`**（而不是隐藏评分），使核显配置的游戏/创作分自然处于偏低区间，同时给出“建议搭配独立显卡”的明确提示。
  - 在推荐搜索模式中，**游戏 / 创作仍强制要求独立显卡**（`requiresGpu = true`）。
- **尚未选择显卡（且未选核显）**：DIY 实时模式下 GPU 分暂计 `0`，并将 `显卡` 列入 `missingParts`。

#### 3) 内存子分（MEMORY）
- 统一按整机总内存容量 `totalGb = totalCapacity × memoryQuantity` 计算，直接复用 `RecommendationRules.capacity(MEMORY, totalGb)`：
  - `0 → 0`，`8 GB → 50`，`16 GB → 80`，`32 GB → 100`（超过 32 GB 封顶 100）。
- 未选内存时 DIY 实时模式暂计 `0`，并将 `内存` 列入 `missingParts`。

#### 4) 硬盘子分（SSD）
- 统一按 SSD 容量 `totalGb = sourcedSsdCapacity(parameters)` 计算，直接复用 `RecommendationRules.capacity(SSD, totalGb)`：
  - `0 → 0`，`256 GB → 40`，`512 GB → 75`，`1000 GB → 100`（超过 1000 GB 封顶 100）。
- 未选硬盘时 DIY 实时模式暂计 `0`，并将 `硬盘` 列入 `missingParts`。

### 3.2 三场景加权总分（推荐搜索与 DIY 实时评估 100% 同一公式）

| 场景 | 场景代码 | 权重（和为 100%） | 推荐搜索门槛（仅用于 `RecommendationService` 过滤候选） |
| --- | --- | --- | --- |
| **办公** | `OFFICE` | CPU `50%` + 内存 `30%` + 硬盘 `20%`（GPU `0%`） | CPU ≥ 25，内存 ≥ 8 GB，SSD ≥ 256 GB，不强制独显 |
| **游戏** | `GAMING` | GPU `55%` + CPU `30%` + 内存 `10%` + 硬盘 `5%` | CPU ≥ 35，GPU ≥ 40，内存 ≥ 16 GB，SSD ≥ 512 GB，须配独显 |
| **创作** | `CREATION` | CPU `35%` + GPU `35%` + 内存 `20%` + 硬盘 `10%` | CPU ≥ 35，GPU ≥ 35，内存 ≥ 16 GB，SSD ≥ 512 GB，须配独显 |

- **计算公式**：$\text{score} = \text{CPU} \times w_{\text{cpu}} + \text{GPU} \times w_{\text{gpu}} + \text{MEMORY} \times w_{\text{mem}} + \text{SSD} \times w_{\text{ssd}}$，四舍五入保留 2 位小数展示（后端十进制字符串，与现行精度一致）。
- **体验等级文案（每个场景独立映射，供前端展示）**：
  - `< 50`：`起步配置`（未选齐核心件时显示「待补齐核心配件」）
  - `50 ～ 69.99`：`基础可用`
  - `70 ～ 84.99`：`流畅推荐`
  - `≥ 85`：`性能充沛`
- **温和升级提示（`advice`，每个场景最多 1 条，满分或无明显短板时为空）**：
  - 仅在对应场景的所需核心部件已选齐，且该场景分 `< 85` 时生成：
    - 游戏/创作选了核显：提示 `搭配独立显卡可大幅提升游戏体验` / `搭配独立显卡可明显加快视频剪辑与渲染速度`；
    - 否则找出该场景权重 > 0 且子分最低的核心部件（得分 `< 85`）：
      - CPU 最低：`升级更高性能的 CPU 可进一步提升表现`
      - GPU 最低：`升级更高档位的独立显卡提升最明显`
      - MEMORY 最低：`增加内存容量（如升至 32 GB）更利于多任务与大项目`
      - SSD 最低：`换用更大容量的固态硬盘（如 1 TB）更省心`
  - **注意**：当场景分 `≥ 85`（含满分 100）时**不展示短板提示**，顺便彻底消除原 100 分误显短板的问题。

---

## 4. 后端改动清单

涉及文件：
- **新增** `backend/src/main/java/cn/zhuangjimao/catalog/SceneScoring.java`
- **修改** `backend/src/main/java/cn/zhuangjimao/catalog/RecommendationScenario.java`
- **修改** `backend/src/main/java/cn/zhuangjimao/catalog/RecommendationService.java`
- **修改** `backend/src/main/java/cn/zhuangjimao/catalog/DiyPerformance.java`
- **修改** `backend/src/main/java/cn/zhuangjimao/catalog/DiyQuotation.java`
- **修改** `backend/src/main/java/cn/zhuangjimao/catalog/DiyController.java`

具体要求：

1. **统一评分入口 `SceneScoring.java`**
   - 提供 `scorePart(RecommendationScenario scenario, HardwareCategory category, Product product, JsonNode parameters, int quantity, boolean strict)`（用于推荐搜索构建候选池，保证每个候选的 `score` 与 `contribution` 可加性，无缝兼容 `RecommendationSearch` 束搜索）。
   - 提供 `assessWorkspace(List<DiyQuotation.Item> items, boolean integrated)`（用于 DIY 实时评估，对三个场景分别调用同一套子分与权重公式，返回统一的三场景评估对象）。
2. **更新 `RecommendationScenario.java` 与 `RecommendationService.java`**
   - 场景版本升级为 `office-v2`、`gaming-v2`、`creation-v2`（清晰区分旧版仅 Blender CPU 评分与新版单多核融合评分）。
   - `RecommendationService` 改为调用 `SceneScoring` 计算 CPU / GPU / 内存 / SSD 得分；并同步更新评分说明文案（如 CPU 采用 Geekbench 7 单核/多核与 Blender 综合基准）。
   - 保持 `RecommendationSearch` 束搜索、1 分以内低价优先、同价按商品 ID 确定性排序、4096 组合内精确失败原因诊断逻辑完全不变。
3. **更新 `DiyController.java` 与 `DiyQuotation.java`（允许半成品配置实时打分）**
   - `DiyController`：允许在只选了部分配件时携带 `assessPerformance=1` 和 `integratedGraphicsCpuId`（只要 `integratedGraphicsCpuId` 与已选 `CPU` 一致且未同时选 `GPU`，不再要求必须 8 件全齐才能传 `assessPerformance=1`）。
   - `DiyQuotation`：
     - 当 `assessPerformance=true` 且工作区至少包含 1 个有效的核心评分部件（`CPU` / `GPU` / `MEMORY` / `SSD`，或有效核显）时，即调用 `DiyPerformance.assess(...)` 返回 `assessment`；
     - **不再因为尚未选齐 8 件或存在兼容冲突而把 `assessment` 置为 `null`**（兼容性结论仍由 `/api/compatibility/check` 独立权威展示，两者解耦，避免新手选到一半或换个主板时评分突然消失）。
4. **新的 `DiyPerformance.Assessment` 返回结构**
   ```json
   {
     "scoringVersion": "unified-scene-v2",
     "estimated": false,
     "estimatedParts": [],
     "missingCoreParts": ["显卡", "硬盘"],
     "recommendedScene": "GAMING",
     "scenes": {
       "OFFICE": {
         "score": "82.40",
         "level": "流畅推荐",
         "ready": true,
         "advice": null,
         "components": { "cpu": "86.00", "memory": "80.00", "ssd": "100.00" }
       },
       "GAMING": {
         "score": "78.55",
         "level": "流畅推荐",
         "ready": true,
         "advice": "升级更高档位的独立显卡提升最明显",
         "components": { "cpu": "88.00", "gpu": "72.00", "memory": "80.00", "ssd": "100.00" }
       },
       "CREATION": {
         "score": "74.10",
         "level": "流畅推荐",
         "ready": true,
         "advice": "增加内存容量（如升至 32 GB）更利于多任务与大项目",
         "components": { "cpu": "80.00", "gpu": "72.00", "memory": "80.00", "ssd": "100.00" }
       }
     }
   }
   ```
   - `ready`：表示该场景所需核心部件是否已选齐（办公需要 CPU + 内存 + 硬盘；游戏/创作需要 CPU + 显卡/核显 + 内存 + 硬盘）。未选齐时照样返回当前已累计的实时分（直观看到每选一件就往上涨），并在前端提示还差哪几件。
   - `recommendedScene`：在 `ready == true` 的场景中选出最贴切的定位（创作 ≥ 75 → `CREATION`，否则游戏 ≥ 70 → `GAMING`，否则办公 ≥ 60 → `OFFICE`，否则 `BELOW_OFFICE`；若全未选齐核心件则为 `null`）。
   - 注意：对于 **从智能推荐导入的完整配置**，其对应场景的 `scenes[scenario].score` 必须与 `POST /api/recommendations` 返回的 `score`（保留 2 位小数）**完全一致**！

---

## 5. 前端改动清单

涉及文件：
- `frontend/src/diy.ts`
- `frontend/src/useDiyWorkspace.ts`
- `frontend/src/DiyWorkspace.vue`
- `frontend/src/recommendation.ts`
- `frontend/src/ScenarioRecommendation.vue`
- `frontend/src/beginnerGuide.ts`

具体要求：

1. **`frontend/src/recommendation.ts` & `ScenarioRecommendation.vue`**
   - `recommendationScenarios` 同步版本号 `office-v2` / `gaming-v2` / `creation-v2`。
   - 折叠的「评分算法与检测说明」中同步更新 CPU 基准说明（Geekbench 7 单多核结合 Blender 参考分）。
2. **`frontend/src/diy.ts` & `useDiyWorkspace.ts`**
   - 更新 `DiyAssessment` 类型与 `isDiyAssessment` 校验器，匹配新的 `scenes`（`OFFICE` / `GAMING` / `CREATION`）结构。
   - `loadQuote`：只要 `assessPerformance` 为 `true` 且工作区至少选择了 1 个有效配件，就带上 `assessPerformance=1`（及必要时的 `integratedGraphicsCpuId`），不再限制 `selections.length === 8`！
   - `useDiyWorkspace`：无论用户是手动新建 DIY、还是从推荐导入、还是从购物车返回编辑整套方案，只要有已选核心配件就请求 `assessPerformance=1` 实时出分。
3. **`frontend/src/DiyWorkspace.vue`**
   - **移除割裂的 `importedRecommendation` 静态分数覆盖与 `recommendationExpired` 旧评分失效警告**：因为现在 DIY 与推荐 100% 共用同一套公式，导入方案后直接展示实时三场景评分，且与推荐弹窗中的分数天然一致；修改任意配件时分数平滑实时增减。
   - **重做右侧「场景适配评分」区域**（位于参考总价下方、兼容性检查上方）：
     - 选满 0 个核心件时：简洁提示 `选择 CPU、显卡、内存或硬盘后，这里会实时显示办公 / 游戏 / 创作体验分`。
     - 选中任意核心件后：并排或纵向紧凑展示 **3 条实时场景评分条**（办公体验 / 游戏体验 / 创作体验），每条使用统一的色阶进度条（沿用 `ScoreDisplay` 的 0→40→70→100 颜色插值），右侧展示 `XX.XX / 100` 与等级标签（如 `流畅推荐`）。
     - 若某些核心件未选齐：下方展示一行简洁提示 `已实时计入当前配件；补齐 XXX 后可查看完整评分`。
     - 若全部核心件已选齐：高亮最适合的定位结论（如 `这套配置非常适合：主流游戏与日常办公`）并显示当前最值得优先升级的一条温和建议（满分/全高分时不显示）。
     - 若存在估算项（`assessment.estimated === true`）：底部柔和标注一行小字 `部分配件暂缺公开跑分，已结合规格估算参考分`。
     - 若同时存在硬件兼容冲突：在评分卡片底部加一行温和提示 `当前配件存在兼容冲突，请先按下方建议调整后再购买`（但**不隐藏评分**，方便新手边比性能边调兼容）。
   - 保证桌面端与 390px 移动端均无横向溢出。

---

## 6. 契约文档同步清单

修改代码后须同步更新以下文档，保持代码与文档完全一致：

| 文档路径 | 需同步内容 |
| --- | --- |
| `docs/scenario-recommendation.md` | 更新三场景统一评分规则（`office-v2` / `gaming-v2` / `creation-v2`、CPU 单多核权重、推荐与 DIY 同源口径、核显计分规则） |
| `docs/diy-workspace.md` | 更新 DIY 实时三场景评分展示规则（半成品实时计分、规格估算兜底标注、与推荐分数完全对齐、移除旧木桶最小值说明） |
| `docs/office-recommendation.md` | 标注规则已演进至统一三场景评分，索引到 `docs/scenario-recommendation.md` |
| `docs/research/scene-cpu-benchmarks.md` | 补充统一三场景 CPU 单多核归一化节点与权重说明，替代原“手动 DIY 整机木桶分档”章节 |

---

## 7. 测试更新与新增清单

### 7.1 后端 JUnit 测试
- **新增 / 更新 `backend/src/test/java/cn/zhuangjimao/catalog/RecommendationRulesTest.java`**
  - 验证统一引擎中 CPU 三场景单多核加权分（同一颗偏单核 CPU 在游戏分高于创作分，多核 CPU 在创作分高于游戏分）；
  - 验证同一套配置通过 `SceneScoring` 计算的 `OFFICE` / `GAMING` / `CREATION` 分数与 `RecommendationService` 返回的 `score` 精确相等；
  - 验证核显在办公不扣分、在游戏/创作按 `25` 计分；
  - 验证 `strict=true` 拒绝缺实测或 `INVALID` 配件，`strict=false`（DIY）可回退估算并标记 `estimated=true`。
- **更新 `backend/src/test/java/cn/zhuangjimao/catalog/DiyWorkspaceTest.java`**
  - 验证只选 CPU（半成品配置）即可返回实时三场景评分与 `missingCoreParts`；
  - 验证加上独显后游戏分显著跃升、内存从 1 根增至 2 根后创作分显著提升；
  - 验证存在兼容冲突时依然返回实时参考分（同时兼容检查接口仍报告 `INCOMPATIBLE`）；
  - 验证将某款 CPU 标记无基准参数时，DIY 实时评分不消失，而是回退估算并标记 `estimated=true`；
  - 验证推荐方案返回的 `score` 与将同一批配件传给 `/api/diy/quote?assessPerformance=1` 得到的对应场景分**逐位一致**。
- **更新 `backend/src/test/java/cn/zhuangjimao/catalog/ScenarioRecommendationTest.java`**
  - 保留所有数据治理与失败分类测试（缺货、预算不足、`valid=false` CPU/GPU 拒绝、GPU `1100 → 35分` 仅过创作不过游戏等），同步 `scoringVersion` 为 `*-v2`。

### 7.2 前端 Playwright 端到端测试
- **更新 `frontend/tests/diy-workspace.spec.ts`**
  - 验证刚选 CPU 即实时显示三条场景评分，再依次选内存、SSD、独显时对应场景分实时上涨；
  - 验证从 1 根内存加到 2 根内存时创作分与办公分实时变化；
  - 验证兼容冲突时评分仍可见且提示先处理冲突；
  - 验证满高分配置不出现误报短板。
- **更新 `frontend/tests/scenario-recommendation.spec.ts`、`office-recommendation.spec.ts`、`recommendation-cart.spec.ts`**
  - 验证点击「转入 DIY 调整」后，DIY 右侧对应场景的实时评分与推荐弹窗里展示的分数**完全一致**，且后续手动换配件时平滑更新、不再跳出“旧推荐评分已失效”。

---

## 8. 推荐执行顺序与验收标准

### 推荐执行步骤
1. **阶段 1（后端统一引擎）**：实现 `SceneScoring.java`，接入 `RecommendationScenario`、`RecommendationService`、`DiyPerformance`、`DiyQuotation`、`DiyController`，更新并运行后端全量测试。
2. **阶段 2（前端实时三场景评分）**：更新 `diy.ts`、`useDiyWorkspace.ts`、`DiyWorkspace.vue`、`recommendation.ts`、`ScenarioRecommendation.vue`，运行 `cd frontend && npm.cmd run typecheck`。
3. **阶段 3（文档与端到端测试同步）**：更新 `docs/*.md` 与受影响的 Playwright 用例。
4. **阶段 4（全量真实环境验收）**：执行 `./scripts/test.ps1` 与 `git diff --check` 验证全量通过（注意如 `18081` 端口有残留测试进程请先清理）。

### Acceptance criteria（完成标准）
- [ ] 智能推荐与手动 DIY 100% 共用 `SceneScoring` 同一套子分与三场景权重公式，推荐方案转入 DIY 后对应场景分与推荐弹窗完全一致。
- [ ] 手动 DIY 选中任意核心部件（CPU / 显卡或核显 / 内存 / 硬盘）即可实时显示 **办公 / 游戏 / 创作** 三条场景评分，选配过程每选一件都能看到分数变化。
- [ ] 三场景体现真实差异：核显办公可达高分、游戏/创作偏低并给出加独显建议；单核/多核 CPU 在游戏与创作分上有合理区分；内存升级至 32 GB 创作分明显提升。
- [ ] 个别配件缺公开跑分时，手动 DIY 通过规格估算兜底稳定出分并温和标注，不再空白无分；推荐引擎仍严格排除后台标记无效或无实测基准的商品。
- [ ] 高分/满分配置不再误报短板。
- [ ] 对应契约文档已同步，且 `./scripts/test.ps1` 全量后端测试 + 前端构建 + 同源打包 + Playwright 端到端测试 100% 通过。
