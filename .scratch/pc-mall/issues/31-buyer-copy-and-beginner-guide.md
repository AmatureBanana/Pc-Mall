# 31: 面向买家文案产品化重构与新手小白引导增强（Codex 执行交接文档）

Status: ready

## 1. 背景与目标

当前 **装机猫（`pc-mall`）** 工程实现严谨，但大量面向内部验收与审计的**防御性表达 / 工程腔术语**直接暴露在面向买家的前台界面中，且缺少面向装机新手的基础科普与选配指引。

本次重构目标：

1. **全面去工程腔与否定式免责**：将前台买家可见文案改写为自然、正向、易懂的电商与装机指导语言；把必要的演示说明、数据来源、规则版本与扩展检测边界收纳进统一页脚或默认折叠区，不打断主购物与装机流程。
2. **增加嵌入决策点的新手小白讲解**：在欢迎页、预算推荐、DIY 选配、兼容冲突和商品详情参数处，补充通俗易懂的硬件科普、选购贴士、快捷预算与一键跳修。
3. **同步更新契约文档与自动化测试**：同步更新 `docs/*.md`、JUnit 与 Playwright 文案断言，并补充新手引导相关的浏览器回归用例，确保全量验收通过。

---

## 2. 边界与红线（执行前必读）

- **不破坏 API 协议与枚举值**：保留现有 JSON 字段名、HTTP 状态码、错误码（`code`）、业务枚举（如 `VALID` / `CORE_PASSED` / `PENDING_PAYMENT` / `CNY` 等）以及 `compatibility.ruleVersion`、`catalogVersion`、`unexecutedExtensions` 等结构字段，只调整面向用户的展示文案与提示文本。
- **不削弱任何服务端权威校验与安全边界**：价格/库存/兼容校验、Session/CSRF、登录限流、游客配置重验、整组替换原子性、下单幂等与并发锁逻辑全部保持不变。
- **不修改历史 Flyway 迁移文件**：严格遵守 `docs/development.md` 中的迁移红线；数据库内旧 `price_note` 若需在前端弱化展示，优先在前端层收纳，不要改写历史 SQL 迁移（如需更新种子文本须另行评估，本次默认不改历史迁移）。
- **管理后台（`*Administration*.vue`）不在本次“去专业术语”范围内**：后台面向运营/管理员，保留其审计、状态码、参数核验等严谨表达。
- **测试只同步文案断言，不得削弱行为验证**：更新测试时仅替换因文案改写导致的 `getByLabel` / `toContainText` / `assertThat(...).contains(...)`，禁止删除用例或弱化任何业务/安全断言。

---

## 3. 文案改写统一准则

| 维度 | 旧风格（需淘汰） | 新风格（目标） |
| --- | --- | --- |
| 语气 | 否定式免责（`不是……`、`不代表……`、`未验证……`、`不会……`） | 正向解释用途与参考方式，把边界说明放入折叠区 |
| 术语 | 暴露系统内部概念（`修订 12`、`商品引用`、`参数指纹`、`服务端选中总额`、`原子替换原组`、`CNY`、`映射版本`） | 使用买家日常语言（`订单合计`、`装机预算（元）`、`已为你找回刚才的配置`） |
| 演示声明 | 卡片/列表/详情高频刷屏（`演示商品`、`品类示意`、`仅供本机演示，非实时市场报价`） | 仅在商城页脚和详情底部折叠区统一说明一次，主界面保持清爽 |
| 报错与冲突 | 只陈述规则失败，不给直接操作路径 | 简明原因 + 给出“怎么解决” + 提供直接跳转按钮 |

---

## 4. 改动清单 A：面向买家文案全面重构

### A1. 商城首页与商品详情

涉及文件：
- `frontend/src/App.vue`
- `frontend/src/ProductDetail.vue`
- `frontend/src/catalog.ts`

具体改动方向：

1. **`frontend/src/App.vue`**
   - 去掉商品计数旁的 `演示商品` 常驻徽章（L179）和每张商品图角落的 `品类示意` 角标（L185）。
   - 将列表底部原本显眼的 `价格与库存仅供本机演示，非实时市场报价。` 与 `关于演示数据` 合并收进页脚的一行柔和说明 + 折叠/展开入口（保留公开型号来源列表可查，不占主商品流视觉焦点）。
2. **`frontend/src/ProductDetail.vue`**
   - 去掉大图下方 `品类示意图` 独立角标（L43）。
   - 价格下方不再直接展示冗长的 `detail.product.priceNote`（L46）与 `每次加入 1 件；同一商品会在购物车合并，可再调整 1～99 的数量。`（L54）；可精简为一行温和提示（如 `可在购物车随时调整购买数量`），演示价格说明统一收进底部折叠区。
   - 把 `商品 ID`、`销售 SKU`、`图片地址`、`型号来源`（L58-63）和 `映射版本`（L71）下移并收进底部默认折叠的 `<details>`「规格档案与数据来源」中，避免买家一打开详情先看到一堆内部编号和 URL。
   - CPU 跑分无数据时（L80），`暂无已核验成绩` → `暂未收录该型号跑分`；性能参考无有效分时（L69），`暂无有效参考分` → `暂未收录渲染参考分`。
   - `frontend/src/catalog.ts`（L121）：空参数展示 `未核验` → `暂无数据`（或 `暂未标注`）。

### A2. 商品性能标签与评分说明（后端文案）

涉及文件：
- `backend/src/main/java/cn/zhuangjimao/catalog/ProductPerformanceTags.java`
- `backend/src/main/java/cn/zhuangjimao/catalog/PerformanceReferences.java`
- `backend/src/main/java/cn/zhuangjimao/catalog/CapacityPerformance.java`
- `backend/src/main/java/cn/zhuangjimao/catalog/CatalogScoreEstimate.java`

具体改动方向：

1. **`ProductPerformanceTags.java`（L176-205）**：把所有 `note` 从“否定式免责”改写为“正向科普提示”（鼠标悬停或点击标签时帮助小白看懂）：
   - `boardPowerEstimate`：`厂商总板卡功耗，不是整机功耗。` → `显卡满载时的参考功耗，选电源时需加上 CPU 与其他配件并预留余量。`
   - `totalCapacity`（内存）：`按当前商品的标称内存容量计算。` → `这套内存的总容量，决定同时运行软件与加载大型游戏时的流畅空间。`
   - `generation`（内存）：`代际规格不代表超频或整机运行速度已验证。` → `内存代际规格（如 DDR4 / DDR5），需与主板支持的内存类型一致。`
   - `capacity`（SSD）：`十进制标称容量，1TB=1000GB；原始单位见分类参数。` → `硬盘标称存储容量（按 1TB = 1000GB 换算），系统实际可用空间会略少于标称值。`
   - `protocol`（SSD）：`协议规格，实际安装能力须由兼容检查确认。` → `硬盘传输协议（NVMe 通常比 SATA 读写更快），装机时会自动核对主板是否支持。`
   - `memoryGenerations`（主板）：`支持的内存代际，不代表整机兼容已通过。` → `这块主板支持的内存类型，搭配内存时需选择同一代际。`
   - `m2Slots`（主板）：`厂商标称槽数；实际可用性受CPU型号、共享资源和安装条件影响。` → `主板提供的 M.2 固态硬盘接口数量，方便后期扩展存储空间。`
   - `ratedPower`（电源）：`额定功率，不是整机功耗或能效评分。` → `电源可长期稳定输出的额定功率，一般建议比整机估算功耗高出 15% 以上。`
   - `atxVersion`（电源）：`电源标准版本，不是主板板型。` → `电源供电规范版本（较新版本对中高端显卡瞬时功耗兼容性更好）。`
   - `maxGpuLength`（机箱）：`默认安装条件；前置冷排等额外占位需要另行核验。` → `机箱默认可容纳的最长显卡尺寸（如前面板加装水冷排，建议再多预留 30～50mm）。`
   - `maxCoolerHeight`（机箱）：`默认安装条件下的散热器高度限制。` → `机箱可容纳的塔式风冷散热器最大高度，选散热器时不能超过该数值。`
   - `height`（散热器）：`完整散热器高度，不是裸塔高度，不代表散热能力已验证。` → `散热器整体安装高度，需小于机箱的散热限高才能顺利合上侧板。`
   - `supportedSockets`（散热器）：`插槽支持清单，不是完整装机兼容结论。` → `该散热器附带扣具支持的 CPU 平台清单。`（保留后续拼接的 `完整清单：...`）
   - 兜底与摘要回退文案（L76, L84-86, L122, L166, L205）：
     - `插槽待核验` / `板型待核验` / `平台待核验` / `内存插槽数待核验` / `模组待核验` → `插槽待补充` / `板型待补充` / `平台待补充` / `插槽数待补充` / `线材类型待补充`（注意同步 `ProductCardSummaryTest.java`）。
     - `综合评分待核验` / `渲染评分待核验` / `能力资料待核验` → `评分整理中` / `参数整理中`。
2. **`PerformanceReferences.java`（L43-50）**：
   - 正常说明：`GPU型号级Blender渲染参考，不是该板卡单卡实测或游戏FPS。` → `基于同型号 GPU 的 Blender 公开渲染基准换算，适合用来对比不同显卡的大致性能档位。`
   - CPU 正常说明：`固定版本Blender渲染参考，不代表游戏FPS或整机性能。` → `基于 Blender 公开渲染基准换算，适合对比不同 CPU 的多核计算与渲染能力。`
   - 缺失说明：`尚无经过核验的性能参考。` → `暂未收录该型号的公开渲染基准数据。`
3. **`CapacityPerformance.java`（L57, L65, L75, L87）**：
   - 内存有效说明：`按商品标称内存容量优先，同容量比较标称速率和时序。标称档位的评分不代表整机实测速率。` → `优先按内存容量分档，同容量下结合频率与时序给出综合参考分，方便同品类横向对比。`
   - SSD 有效说明：`按十进制标称容量优先，同容量比较厂商标称顺序读写。随机读写和持续写入未计入。` → `优先按硬盘容量分档，同容量下结合顺序读写速度给出综合参考分，方便同品类横向对比。`
   - 保留 `INVALID` 中管理员排查所需的精准原因（如 `同一档位`，避免影响 `ProductPerformanceTagsTest` 对后台错误诊断的验证）。
4. **`CatalogScoreEstimate.java`（L17-40）**：
   - 将估算说明改为友好提示（例如 `根据多核跑分估算的参考分，用于无渲染基准时的横向参考。`、`根据容量档位估算的参考分。`）。

### A3. 智能装机推荐（欢迎页 + 推荐弹窗 + 后端推荐理由）

涉及文件：
- `frontend/src/DiyWelcome.vue`
- `frontend/src/ScenarioRecommendation.vue`
- `backend/src/main/java/cn/zhuangjimao/catalog/RecommendationService.java`
- `backend/src/main/java/cn/zhuangjimao/catalog/RecommendationScenario.java`

具体改动方向：

1. **`frontend/src/DiyWelcome.vue`**
   - 三个场景按钮文案统一（目前 `办公/游戏` 是 `开始推荐`，`创作` 是 `查看方案`，建议统一为 `去配一套` 或 `按预算推荐`）。
   - 底部提示（L54）：`推荐方案仅作起点，你仍可在后续步骤中调整配置。` → `小贴士：生成方案后可一键转入 DIY 工作区，随时按喜好更换任意配件。`
2. **`frontend/src/ScenarioRecommendation.vue`**
   - 输入框标签（L69）：`预算（CNY）` → `你的预算（元）`；placeholder：`例如 6000`；校验错误（L39）：`请输入大于 0、最多两位小数的 CNY 预算。` → `请输入大于 0 的预算金额（最多两位小数）。`
   - 加载文案（L73）：`正在筛选预算内的商品并复核兼容性…` → `正在为你挑选预算内最合适、且互相兼容的配件…`
   - 推荐理由区域（L104）：
     - 将原本默认展开的防御性声明拆分为两层：
       1. **默认展示「为什么推荐这套配置」**：面向小白提炼亮点（如场景定位、CPU/显卡搭配方式、是否使用核显省预算、内存与硬盘容量说明）。
       2. **默认折叠 `<details>`「评分算法与检测说明」**：放置门槛/权重公式、同分低价规则，以及 `当前已完成 9 项核心硬件兼容检测；主板 BIOS 版本、超频潜力及实机散热表现建议装机前另行留意。`（去掉生硬的 `6 项扩展检测未执行` 字样）。
3. **`RecommendationService.java`（L83-155） & `RecommendationScenario.java`（L40-50）**
   - 成功 `reasons`（L118-121）：去掉 `同价按固定商品 ID 排序`、`方案只反映当前报价与库存，不锁价、不预占；转入 DIY 后重新检测，修改后旧推荐解释失效`、`分数不代表游戏 FPS 或整机实测性能` 等强烈防御性话术，改为正面描述推荐依据：
     - 场景门槛说明（如：`已满足办公配置建议门槛：CPU 基准 ≥ 25 分、内存 ≥ 8 GB、固态硬盘 ≥ 256 GB。`）
     - 场景权重说明（如：`按办公体验侧重打分：CPU 占 50%、内存占 30%、固态硬盘占 20%。`）
     - 性价比策略（如：`在相近性能表现下，优先为你挑选更省预算的兼容组合。`）
     - 核显/独显亮点说明（例如办公方案使用核显时说明：`日常办公采用 CPU 内置核显，省去独显预算，机身更省电安静。`）
   - 失败提示文案口语化：
     - `当前预算低于必需配件的价格下界，请提高预算。` → `当前预算还不够配齐这套%s方案，当前在售配件最低约需 ¥%s，建议适当提高预算再试。`（把已算出的 `priceLowerBound` 透给用户！）
     - `已核验的兼容方案均超出当前预算，请提高预算。` → `当前预算内暂时凑不出兼容的%s配置，建议适当提高预算再试。`
     - `当前商品缺少已核验的评分或参数，或可核验的商品未达到XX门槛。` → `当前在售配件暂不足以组成满足%s要求的方案，建议稍后重试或调整预算。`

### A4. DIY 装机工作区、登录恢复与兼容诊断

涉及文件：
- `frontend/src/DiyWorkspace.vue`
- `frontend/src/diy.ts`
- `frontend/src/useDiyWorkspace.ts`
- `backend/src/main/java/cn/zhuangjimao/compatibility/CompatibilityRules.java`
- `backend/src/main/java/cn/zhuangjimao/compatibility/CompatibilityService.java`
- `backend/src/main/java/cn/zhuangjimao/catalog/DiyQuotation.java`

具体改动方向：

1. **`frontend/src/DiyWorkspace.vue`**
   - 顶部徽章（L312）：`当前为装机方案编辑页，可随时修订配置`（带警告图标）→ 移除警告感，改为轻松文案或新手引导入口按钮（见清单 B）。
   - 计数栏（L390）：`已选择 {{ count }} / 8 项 · 修订 {{ workspace.revision }}` → `已选 {{ count }} / 8 件配件`（把修订号仅保留在底部折叠的「检测详情」中）。
   - 建议区默认通过文案（L211）：`当前配置已完成九项核心检测，适用项目均通过；购买前仍需重新核验价格、库存及兼容结果。` → `这套配置已通过全部核心硬件兼容检测，配件之间可以正常搭配安装！`
   - 推荐过期提示（L407）：`配置或商品数据已变化，旧推荐评分与解释已失效。请以当前报价和兼容检测为准。` → `你已调整了配置，右侧已为你切换为当前配置的实时报价与性能评估。`
   - 登录恢复横幅（L315-341）：
     - 正在恢复：`正在按服务端当前数据重新读取已恢复的工作区…` → `正在为你同步刚才的配置与最新价格…`
     - 恢复成功且无变化：简化为一行可关闭的轻提示 `已为你找回登录前的 {{ restoredSummary.restored }} 项配件，价格与库存均为最新状态。`（去掉 `商品引用、来源与修订 X 均已保留`、`本次恢复不会自动加入购物车或下单`、`检测结论来自本次服务端重验` 等审计语句）。
     - 恢复成功且有变化（涨价/缺货/下架）：直接用清晰列表展示变动项 + `你可以直接在左侧替换受影响的配件。`
     - `catalogChanged`（L328）：`服务端参数指纹与登录前所见不同，已按当前参数重新检测。` → `部分配件规格刚有更新，已为你重新完成兼容检测。`
     - `superseded`（L337）：`恢复期间配置已变更，旧的恢复结果不再使用…` → 直接静默回到 `idle`，或简洁提示 `已按你最新的修改更新配置。`
   - 保存提醒（L438）：`方案保存在当前标签页，刷新后可继续编辑。` → `已自动暂存在当前页面，刷新也不会丢`（存储失败时提示 `当前浏览器暂不支持自动暂存，刷新页面前请先转入购物车保存`）。
   - 核显卡片（L474, L477）：
     - 标签 `渲染参考待核验` → `适合日常办公 / 影音`；
     - 展开说明：`实际显示输出取决于主板接口、分辨率与刷新率。核显随 CPU 提供，功耗包含于 CPU 估算中。` → `使用 CPU 自带的图形核心，无需额外购买独立显卡；显示器请直接插在主板背面的 HDMI / DP 接口上。`
   - 整组编辑保存弹窗（L510, L520）：
     - `请核对配件。确认后原子替换原组；冲突或失败保留原组。` → `请核对修改后的配件清单，确认后将更新购物车里的这套配置。`
     - `加入时会重新核验价格、库存和兼容性，参考价不锁定。` → `保存时会按最新价格和库存为你确认。`
   - 兼容冲突建议（L161-171）：把 `conflictSolutions` 改写得更口语化（如 C01：`CPU 和主板的接口不同，换一颗同接口 CPU 或换一块同平台主板即可。`；C08：`当前电源功率偏小，建议换一个额定功率更高的电源（系统已按整机估算功耗预留 15% 安全余量）。`）。
2. **`frontend/src/diy.ts`（L99, L105, L191）** & **`useDiyWorkspace.ts`（L102）**
   - 软化存储异常与登录重验失败提示，去掉 `原存储未删除`、`配置引用仍保留` 等工程措辞。
3. **`CompatibilityRules.java` & `CompatibilityService.java`**
   - `CompatibilityRules.java`：
     - 将每条 `UNKNOWN` 文案中的 `缺少已核验值或来源，无法判断` 改为 `暂缺该项规格参数，暂时无法自动判断兼容情况`（注意同步 `CompatibilityCheckTest.java` L318）。
     - C06 去掉后缀 `; 仅比较安装接口，不以 PCIe 代际差异判定冲突` 或改为更通俗的 `显卡接口与主板插槽匹配（PCIe 接口可向下兼容）`。
     - C05 去掉 `未提供同时满足 SSD 已核验条件` 的生硬句式，改为 `主板暂不支持这款 SSD 的规格与接口组合（当前主板支持：...）。`
   - `CompatibilityService.java`（L33）：
     - `P1 扩展检查未执行，相关风险尚未完全验证。` → `装机前建议再确认主板 BIOS 版本、内存兼容列表与机箱走线空间。`（保留 6 项结构与 `E01`–`E06` 编号，不破坏前端校验 `isCompatibility`）。

### A5. 购物车、预结算、订单与账号弹窗

涉及文件：
- `frontend/src/CartPanel.vue`
- `frontend/src/OrderPanel.vue`
- `frontend/src/OrderActionDialog.vue`
- `frontend/src/AccountPanel.vue`
- `frontend/src/ProfilePanel.vue`
- `frontend/src/cart.ts`

具体改动方向：

1. **`frontend/src/CartPanel.vue`**
   - L285：`配置组是一套完整装机方案，组内配件不能在购物车中单独修改或删除。` → `整套装机方案会按套结算；如需更换其中某个配件，点击「返回 DIY 编辑」即可调整。`
   - L308-317（下单确认弹窗）：
     - `服务端选中总额` → `订单合计`（同步更新 `aria-label` 与 `cart-checkout-preview.spec.ts`）；
     - `预检查通过，当前报价已确认。创建订单时仍须重新核验。` → `商品价格、库存与配置兼容性均已确认无误，可以放心下单。`
     - `重新核验报价不预占库存；点击“创建订单”后才会下单并预占。确认报价不锁价，价格再次变化须重新确认。` → `提交订单后将为你锁定库存；如结算前价格有变动，系统会再次提醒确认。`
2. **`frontend/src/OrderPanel.vue`**
   - L27/31：`订单结果` → `订单详情`；`成交单品` / `成交配置组` → `单品商品` / `整套装机方案`。
   - L46：`成交总额（CNY）` → `订单总额`。
   - L48：`已预占本单库存。仅支付截止前可模拟支付，截止以服务端判定为准。` → `已为你预留本单库存，请在支付截止时间前完成模拟支付，超时订单将自动取消。`
   - L52：`订单已取消，不会恢复购物车。` → `订单已取消，如需购买可重新加入购物车。`
3. **`frontend/src/OrderActionDialog.vue`**
   - L23-24：`本次为站内模拟支付。` / `成交金额（CNY）` → `当前为演示环境模拟支付，不会产生真实扣款。` / `应付金额`。
   - L26：`确认取消此待支付订单？成功后释放本单预占库存，不会恢复购物车。` → `确定取消这笔订单吗？取消后将释放已预留的库存，商品不会自动放回购物车。`
4. **`frontend/src/AccountPanel.vue` & `ProfilePanel.vue`**
   - `统一登录` → `登录装机猫`；
   - 密码提示：`8～64 个字符，UTF-8 编码不超过 72 字节` → `8～64 位字符（含中英文或符号均可，建议不要过长）`（后端 72 字节校验保持不变，仅在超限时返回清晰提示）；
   - `修改成功后，所有旧会话将失效，需要重新登录。` → `修改密码后，其他设备的登录状态会自动退出，当前页面需要重新登录。`
5. **`frontend/src/cart.ts`**
   - 软化重试/格式异常提示中的技术词（如 `首次加购结果仍未确认，请再次点击加入购物车重试同一次操作` → `网络波动导致加购状态暂未同步，请再点一次「加入购物车」确认（不会重复添加）。`）。

---

## 5. 改动清单 B：新手小白讲解与交互引导（嵌入决策点）

建议新建一个纯前端静态内容模块 **`frontend/src/beginnerGuide.ts`**，集中存放新手科普文本、分类贴士与参数词典，保持各 Vue 组件简洁易维护。

### B1. 欢迎页「30 秒看懂电脑八大件」入门指南（`DiyWelcome.vue`）

- 在欢迎页 Hero 区或场景卡片上方，增加一个轻量的引导入口按钮（如「装机新手？30 秒看懂 8 大硬件」），点击打开简洁弹窗或展开折叠面板。
- 内容覆盖：
  - 8 大核心配件的一句话生活化类比（CPU=大脑、主板=骨架与接口枢纽、内存=工作台、硬盘=文件柜、显卡=画师、散热器=空调、电源=心脏、机箱=房子）。
  - 3 条小白必看避坑要点：
    1. **核显 vs 独显**：日常办公/网课选带核显的 CPU 即可省下显卡预算；3D 游戏和剪辑渲染需要独显。
    2. **平台搭配**：Intel 和 AMD 的 CPU 不能混插对方的主板（系统会在 DIY 时自动帮你检查）。
    3. **内存与硬盘**：如今建议 16GB 内存 + 512GB/1TB SSD 起步，预算充足直接上 32GB 内存更省心。

### B2. 智能推荐「快捷预算档位」（`ScenarioRecommendation.vue`）

- 在预算输入框下方，按当前场景提供 3 个一键填入的快捷预算芯片按钮（点击即填入对应预算，方便新手不用瞎猜）：
  - **办公推荐**：`¥3,000（入门轻办公）`、`¥4,500（流畅多任务）`、`¥6,000（高配静音）`
  - **游戏推荐**：`¥5,500（1080P 主流）`、`¥8,000（2K 畅玩）`、`¥12,000（高画质进阶）`
  - **创作推荐**：`¥7,000（剪辑入门）`、`¥10,000（设计渲染）`、`¥15,000（重度创作）`

### B3. DIY 工作区「新手推荐顺序」与「分类一句话选购贴士」（`DiyWorkspace.vue`）

- **左侧硬件分类栏顶部**：增加简短指引 `新手建议按顺序选：CPU → 主板 → 显卡 → 内存/硬盘 → 散热 → 电源 → 机箱（也可随时打乱调整）`。
- **中间候选商品区顶部**：根据当前选中的 `activeCategory`，展示一条清爽的**可收起小白选购贴士**（记住收起状态或单页可切换），覆盖全部 8 类：
  - `CPU`：决定整机运算速度；Intel 型号带 `F / KF` 的不含核显，必须搭配独立显卡。
  - `COOLER`：给 CPU 降温用；注意两点——扣具要支持当前 CPU 插槽，高度不能超过机箱限高。
  - `MOTHERBOARD`：连接所有配件的底座；必须与 CPU 接口一致（Intel LGA1700 / AMD AM5），决定了内存代际和插槽数量。
  - `MEMORY`：影响多开软件与游戏流畅度；一般 16GB 起步，重度游戏或剪辑建议 32GB（优先选 2 根组双通道）。
  - `GPU`：玩大型游戏、AI 绘图和视频渲染的核心；如果只做日常办公且 CPU 带核显，可以直接选“使用 CPU 核显”。
  - `SSD`：存放系统和软件的地方；NVMe 协议固态硬盘开机和加载游戏最快，主流推荐 1TB 起步。
  - `PSU`：整机供电心脏；额定功率需高于整机估算功耗并留出 15% 以上余量，系统会自动帮你核算。
  - `CASE`：装下所有配件的“房子”；重点看三项——能装下当前主板板型、显卡限长够不够、散热器限高够不够。

### B4. 商品详情页「专业参数白话词典」（`ProductDetail.vue`）

- 在参数表（L86-88）和性能参考区（L65-84），为常见专业名词旁增加一个轻量 `?` 按钮或 `ElTooltip` / 行内小字解释（来自 `beginnerGuide.ts`）：
  - `socket`（插槽）：CPU 与主板的物理接口标准，两者必须完全一致才能安装。
  - `tdp`（热设计功耗）：CPU 常规满载时的发热与功耗参考值，用来搭配散热器和电源。
  - `formFactor`（板型）：主板尺寸大小（常见由大到小为 ATX > Micro-ATX > Mini-ITX），机箱必须支持对应板型。
  - `generation`（内存代际）：DDR4 与 DDR5 接口防呆口不同，不能混插，须与主板一致。
  - `dataRate` / `casLatency`（频率 / CL 时序）：频率越高、CL 数值越低，内存读写响应通常越快。
  - `protocol`（硬盘协议）：NVMe 走高速 PCIe 通道，速度远高于传统 SATA 固态。
  - `vram`（显存）：显卡专用高速缓存，分辨率越高（2K / 4K）或画质越高越吃显存。
  - `ratedPower`（额定功率）：电源持续稳定供电的上限瓦数，建议留足余量。
  - `Geekbench 7 单核 / 多核`：单核反映日常开关软件和多数网游的流畅度；多核反映视频导出、压缩和 3D 渲染速度。
  - `Blender 渲染参考分`：用于横向对比不同 CPU / 显卡的渲染算力，分数越高代表该维度越强。

### B5. 性能分档白话解读 + 兼容冲突「一键跳去修」（`DiyWorkspace.vue`）

1. **性能分档与短板白话翻译**（L394-398）：
   - 保留现有 `ScoreDisplay` 与分档标签，补充一句小白能看懂的总结：
     - `BELOW_OFFICE`：`基础入门配置，适合轻度浏览网页与文档处理。`
     - `OFFICE`：`日常办公、追剧、学习都很流畅；如果想玩大型 3D 游戏，建议升级独立显卡。`
     - `GAMING`：`主流游戏与日常办公都能轻松胜任。`
     - `CREATION`：`性能充沛，视频剪辑、3D 渲染、大型游戏和多任务办公都游刃有余。`
   - 当存在 `assessment.bottlenecks` 时，将 `限制分档 · XXX` 改写为更友善的 `当前主要短板：XXX（升级这项提升最明显）`。
2. **兼容冲突「一键跳去修改」按钮**（L425-431）：
   - 每条冲突（`item.categories`）下方，渲染直接跳转按钮（如 C01 展示「去换 CPU」「去换主板」，C09 展示「去换显卡」「去换机箱」），点击直接将 `activeCategory` 切换至目标分类并滚动到候选区，减少新手反复翻找。

### B6. 可选轻量加分项（若前几项顺利完成可一并落地）

- **DIY 右侧「复制配置单」按钮**：一键复制当前已选配件的名称、数量、单价和总价为纯文本清单（使用 `navigator.clipboard.writeText` + 降级提示），方便新手发给朋友把关。
- **DIY 整机估算功耗条**：从现有 C08 兼容检查的 `details` / `message` 解析出估算功耗与电源额定功率，在右侧展示直观进度条（不改后端接口即可实现）。

---

## 6. 改动清单 C：契约文档同步

以下 `docs/` 文档直接引用或约定了旧 UI 文案/演示展示方式，改动代码后须同步更新，保证文档与真实实现一致：

| 文档路径 | 需核对并同步的内容 |
| --- | --- |
| `docs/product-performance-tags.md` | 性能标签 tooltip 正向科普文案、待补充/整理中文案约定 |
| `docs/performance-data.md` | 性能参考说明文案、无基准时的展示口径 |
| `docs/diy-workspace.md` | 修订号隐藏至折叠记录、登录恢复轻量化展示、新手顺序与分类贴士、冲突一键跳修 |
| `docs/compatibility.md` | 兼容检测 `UNKNOWN` 与扩展说明（`E01`–`E06`）的新文案口径 |
| `docs/scenario-recommendation.md` | `你的预算（元）`、快捷预算档位、预算不足最低价提示、推荐理由与折叠说明分层 |
| `docs/office-recommendation.md` | 同步办公推荐弹窗标签与说明文案变化 |
| `docs/single-item-cart.md` | 商品详情加购提示与购物车重试友好文案 |
| `docs/configuration-cart.md` | 配置组不可单改的引导文案、整组替换确认弹窗文案 |
| `docs/cart-checkout-preview.md` | `订单合计` 标签、预结算确认提示文案 |
| `docs/order-payment-history.md` | 订单详情/模拟支付弹窗文案（去掉 `CNY` 与工程腔） |
| `docs/order-cancellation-timeout.md` | 取消订单弹窗与已取消状态文案 |
| `docs/data-sources.md` | 演示数据说明统一收口至页脚与详情折叠区的展示约定 |
| `docs/catalog-expansion.md` | 若有旧摘要回退文案引用（如 `待核验`）同步核对 |

---

## 7. 改动清单 D：Playwright 与 JUnit 测试断言同步

### D1. Playwright 端到端测试（`frontend/tests/`）

以下文件经扫描确认包含旧文案/Label 断言，重构后须逐一核对并同步（**只更新文案/Label 匹配，不删减行为校验**）：

- `frontend/tests/office-recommendation.spec.ts`：`getByLabel('预算（CNY）')` → 新预算输入 label
- `frontend/tests/scenario-recommendation.spec.ts`：`getByLabel('预算（CNY）')`、`6 项扩展检测未执行` 等
- `frontend/tests/recommendation-cart.spec.ts`：`getByLabel('预算（CNY）')`
- `frontend/tests/cart-checkout-preview.spec.ts`：`getByLabel('服务端选中总额')` → 新合计 label
- `frontend/tests/diy-workspace.spec.ts`：`保存在当前标签页`、`修订 2`、`限制分档 ·` 等
- `frontend/tests/compatibility-diagnostics.spec.ts`：`修订 8` / `修订 2`、兼容规则提示文本
- `frontend/tests/guest-restoration.spec.ts`：`本次恢复不会自动加入购物车或下单`、`服务端参数指纹与登录前所见不同`、`修订 2` 等
- `frontend/tests/order-cancellation-timeout.spec.ts`：`不会恢复购物车` 等
- `frontend/tests/product-performance-tags.spec.ts`：`暂无已核验成绩` 等（同时检查详情页折叠区展开/可查）
- `frontend/tests/product-browser.spec.ts` / `product-catalog.spec.ts` / `integrated-graphics.spec.ts` / `mixed-order.spec.ts` / `single-item-order.spec.ts` / `order-payment-history.spec.ts` / `price-stock.spec.ts` / `diy-welcome.spec.ts`：复查是否有依赖旧角标或旧标题的定位器

### D2. 新增 Playwright 回归测试（建议新建 `frontend/tests/beginner-guide.spec.ts`）

覆盖本次新增功能：
1. 欢迎页可打开「30 秒看懂电脑八大件」入门指南并正常关闭；
2. 推荐弹窗点击快捷预算按钮可正确填入预算并生成方案，且推荐结果中防御性规则说明默认折叠、可展开查看；
3. DIY 工作区切换分类时显示对应一句话选购贴士且可收起/展开；
4. DIY 出现兼容冲突（如选 Intel CPU + AMD 主板）时，点击冲突区的「去换主板」可直接切到主板分类；
5. 商品详情页可查看参数词典释义，且内部 ID / SKU / 来源位于底部折叠区。

### D3. 后端 JUnit 测试（`backend/src/test/java/`）

以下文件经扫描确认包含受影响文案断言，修改后端文案后须同步核对：
- `backend/src/test/java/cn/zhuangjimao/catalog/ProductCardSummaryTest.java`（L34：`模组待核验`）
- `backend/src/test/java/cn/zhuangjimao/compatibility/CompatibilityCheckTest.java`（L318：`contains("已核验")`）
- `backend/src/test/java/cn/zhuangjimao/catalog/ProductPerformanceTagsTest.java`（核对 `performanceTags` 与 `note` 断言；注意保留后台 `INVALID` 原因中 `同一档位` 的语义）
- `backend/src/test/java/cn/zhuangjimao/catalog/ScenarioRecommendationTest.java`（如有新增预算不足返回最低价提示，补充对应断言）
- `ProductBrowserTest.java` / `PerformanceDataTest.java` / `SingleItemOrderTest.java`：不改数据库 `price_note` 与 JSON `currency: "CNY"`，因此预计无需改动，执行全量测试确认即可。

---

## 8. 推荐执行顺序与验收标准

### 推荐执行步骤

1. **阶段 1（后端文案）**：更新 `ProductPerformanceTags.java`、`PerformanceReferences.java`、`CapacityPerformance.java`、`CatalogScoreEstimate.java`、`RecommendationService.java`、`RecommendationScenario.java`、`CompatibilityRules.java`、`CompatibilityService.java`，同步 JUnit 断言并运行后端测试。
2. **阶段 2（前端文案重构 + 新手引导）**：新增 `frontend/src/beginnerGuide.ts`，按清单 A 与清单 B 重构各 Vue/TS 文件，运行 `cd frontend && npm.cmd run typecheck`。
3. **阶段 3（测试与文档同步）**：逐个更新受影响的 Playwright 用例、新增 `frontend/tests/beginner-guide.spec.ts`、同步 `docs/*.md`。
4. **阶段 4（全量真实环境验收）**：按 `docs/development.md` 执行完整回归：
   ```powershell
   ./scripts/test.ps1
   git diff --check
   ```

### Acceptance criteria（完成标准）

- [ ] 买家主界面（商城列表、详情页主视图、推荐弹窗主视图、DIY 工作区、购物车/订单）不再出现 `CNY`、`修订 N`、`参数指纹`、`商品引用`、`服务端选中总额`、`原子替换`、`6 项扩展检测未执行` 等工程/防御性措辞。
- [ ] 商品性能标签 tooltip 全部转为正向易懂科普，无“不是……、不代表……”式否定免责刷屏。
- [ ] 演示数据说明、规格档案（ID/SKU/映射版本）及扩展检测边界已收纳至页脚或默认折叠区，仍可追溯查阅。
- [ ] 欢迎页八大件入门指南、推荐快捷预算与最低预算提示、DIY 分类选购贴士、详情页参数词典、性能分档白话解读、兼容冲突一键跳修均已上线且移动端布局正常（无横向溢出）。
- [ ] 对应 `docs/*.md` 契约文档全部与新实现同步。
- [ ] `./scripts/test.ps1`（真实 MySQL 后端测试 + TypeScript 类型检查 + 同源打包 + Edge 全量 Playwright 端到端测试）100% 通过，且未删减原有业务/安全校验。
