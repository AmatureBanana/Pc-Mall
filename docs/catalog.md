# 商品目录与结构化参数

## 数据模型与参数契约

商品基础资料保存在 `products`，商品描述与分类结构化参数保存在一对一的 `product_specifications`。公开商品查询、DIY 工作区、兼容检测、推荐与交易服务均读取同一商品来源与结构化参数，不解析展示摘要。

`parameters` 为 JSON 数组，每项包含：
- 稳定的 `code`、中文 `label`、有类型的 `value`、`unit`
- 逐字段 `sourceUrl`（HTTP/HTTPS 厂商或公开事实来源）与 `note`

约定：
- 集合以无重复 JSON 数组记录，数值不混入单位字符串；未知值使用 `null`，前台显示「暂无数据」。`null`、空集合或缺失字段绝不当作兼容通过。
- `displayOutputs`、`gpuInterfaces` 的空集合表示已确认无该能力，区别于 `null`（未知）。
- 单位统一：SSD 容量按十进制 GB（`1 TB = 1000 GB`、`1 GiB = 1.073741824 GB`、`1 TiB = 1099.511627776 GB`）并另存原始容量与单位；内存采用厂商标称 GB，在售内存均按单根销售（`stickCount = 1`）；功率用 W，长度/高度用 mm，数据速率用 MT/s；板型将 mATX/M-ATX 统一为 `Micro-ATX`。
- 主板 `ssdSlots` 以 `{formFactor, interface, protocol}` 有效组合集合建模，避免对独立字段集合做笛卡尔积；M.2 物理槽总数仍由 `m2Slots` 表达。
- 电源模组类型支持全模组、半模组或直出线；卡片摘要按「额定功率 · 模组类型 · 电源板型」展示，缺项时提示「线材类型待补充」。

### 核心规则（C01～C06、C08～C10）对应参数

| 规则 | 依赖参数 |
| --- | --- |
| C01 / C03 | CPU `socket`、主板 `socket`、散热器 `supportedSockets` |
| C02 | 内存 `generation` / `stickCount`、主板 `memoryGenerations` / `memorySlots` |
| C04 | 主板 `formFactor`、机箱 `supportedMotherboardFormFactors` |
| C05 | SSD `formFactor` / `interface` / `protocol`、主板 `ssdSlots` |
| C06 / C09 | 独显 `installationInterface` / `length`、主板 `gpuInterfaces`、机箱 `maxGpuLength` |
| C08 | CPU `tdp`、独显 `boardPowerEstimate`、电源 `ratedPower` |
| C10 | 散热器 `height`、机箱 `maxCoolerHeight` |

> C07 图形输出路径检查已移除。显卡栏仍须显式选择核显或独显，`integratedGraphics` 用于服务端核验所选 CPU 的核显能力。

## CPU 核显参数（`igpu*`）

`HardwareParameters` 保留必需布尔字段 `integratedGraphics`，并为带核显的 CPU 提供可选 `igpu*` 参数（每项均保留厂商来源链接与备注，不创建独立 GPU 商品或 SKU，也不代表主板一定提供对应物理接口）：

| 参数 code | 类型与单位 | 含义 |
| --- | --- | --- |
| `igpuModel` | text | 核显型号名称（如 Intel UHD Graphics 770、AMD Radeon Graphics） |
| `igpuCores` / `igpuExecutionUnits` | 正整数（`个` / `EU`） | 厂商公布的图形核心数或执行单元数 |
| `igpuFrequency` / `igpuBaseFrequency` / `igpuMaxFrequency` | 正数（`MHz`） | 图形频率 / 基础频率 / 明确标注的最大动态频率 |
| `igpuOutputInterfaces` | text | 处理器支持的显示接口协议 |
| `igpuMaxResolutionHdmi` / `igpuMaxResolutionDisplayPort` / `igpuMaxResolutionEdp` | text | 厂商标称各接口最高分辨率与刷新率 |
| `igpuMaxDisplays` | 正整数（`台`） | 处理器支持的最大显示输出数量 |

无核显 CPU（如 `i5-14600KF`）不写入 `igpu*` 字段，`integratedGraphics=false` 为权威值。

## 演示目录构成与边界

- **常规测试库（`test` profile）**：仅加载 `db/migration`（含 13 件基础在售夹具商品 + 1 件下架样本），供回归测试使用。
- **默认演示库**：叠加 `db/catalog`（V32～V36、V38～V44），经扩展导入、Blender/Geekbench/厂商参数补录、中国大陆主流零售渠道筛选、大陆常见装机品牌补充、下架仅含估算分的演示商品（V43）及电源模组类型补录（V44）后，空库初始共 **574 件在售商品**，覆盖 CPU、主板、显卡、内存、SSD、电源、机箱、CPU 散热器 8 大品类。
- **价格与库存**：所有 CNY 售价与库存均为本地演示值，不引用厂商实时报价，并与兼容性结论解耦。
- **数据来源与许可**：基础型号参数均为按型号核验的厂商公开事实引用；V32 扩展目录基于 [Doc Oliver PC Part Dataset](https://github.com/docyx/pc-part-dataset/tree/c52a04ca9465c83997ed335f7767b09a2005dd26/data/json)（[MIT 许可](catalog-expansion-LICENSE.txt)）筛选去重并补充厂商规格；品类插图为项目原创 SVG（`scripts/build-illustrations.mjs` 生成），不复制厂商图片或长篇文案。
