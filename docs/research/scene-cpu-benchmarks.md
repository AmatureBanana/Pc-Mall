# 装机场景 CPU 单核与多核基准数据

采集日期为 2026-11-18（北京时间，UTC+08:00）。下表从同一份 Primate Labs Geekbench Browser 处理器总榜读取，使用 **Geekbench 7 CPU Benchmark** 的型号级单核和多核原始分数。逐型号页用于复核处理器名称和两项分数。 [Geekbench Processor Benchmark Chart](https://browser.geekbench.com/processor-benchmarks)

## 目录 CPU

| Geekbench 精确型号 | 单核分数 | 多核分数 | 型号页 | 厂商型号核对 |
| --- | ---: | ---: | --- | --- |
| Intel Core i5-14600K | 2512 | 17129 | [Geekbench](https://browser.geekbench.com/processors/intel-core-i5-14600k) | [Intel ARK 236799](https://www.intel.com/content/www/us/en/products/sku/236799/intel-core-i5-processor-14600k-24m-cache-up-to-5-30-ghz/specifications.html) |
| Intel Core i5-14600KF | 2458 | 17209 | [Geekbench](https://browser.geekbench.com/processors/intel-core-i5-14600kf) | [Intel ARK 236778](https://www.intel.com/content/www/us/en/products/sku/236778/intel-core-i5-processor-14600kf-24m-cache-up-to-5-30-ghz/specifications.html) |
| AMD Ryzen 7 7800X3D | 2437 | 15609 | [Geekbench](https://browser.geekbench.com/processors/amd-ryzen-7-7800x3d) | [AMD 产品规格](https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7800x3d.html) |

按品牌与完整型号匹配目录 CPU。`i5-14600K` 和 `i5-14600KF` 各自使用独立的榜单条目，`7800X3D` 保留完整后缀。 [商品参数](../catalog-parameters.md) · [性能参考](../performance-data.md)

## 扩展目录补录

2026-11-25 为扩展目录新增 60 款 CPU 的单核和多核成绩。48 款按品牌和完整型号匹配官方 Geekbench 7 处理器总榜，原先已录入的 3 款保留其历史成绩。详情页随成绩显示来源和采集口径。 [Geekbench 7 处理器总榜](https://browser.geekbench.com/processor-benchmarks) · [补录迁移](../../backend/src/main/resources/db/catalog/V38__expanded_cpu_geekbench7_references.sql)

另外 12 款采用 Geekbench Browser 上可核对准确型号、单核和多核的单次 CPU 测试。这些成绩受测试平台及设置影响，不能当作型号平均分。Geekbench 7.0 和 7.1 的 CPU 分数可以比较。 [版本说明](https://www.geekbench.com/blog/2026/09/geekbench-71/)

| 型号 | 单核 | 多核 | 测试版本和系统 | 来源 |
| --- | ---: | ---: | --- | --- |
| AMD Ryzen 5 7600X3D | 2371 | 11534 | Geekbench 7.1.0 Linux | [公开结果](https://browser.geekbench.com/v7/cpu/812463) |
| AMD Ryzen 5 8400F | 2236 | 10331 | Geekbench 7.1.0 Windows | [公开结果](https://browser.geekbench.com/v7/cpu/906853) |
| AMD Ryzen 5 8500G | 2145 | 9149 | Geekbench 7.1.0 Windows | [公开结果](https://browser.geekbench.com/v7/cpu/875358) |
| AMD Ryzen 5 8600G | 2314 | 11234 | Geekbench 7.1.0 Linux | [公开结果](https://browser.geekbench.com/v7/cpu/958663) |
| Intel Core Ultra 5 245K | 2617 | 19492 | Geekbench 7.0.0 Windows | [公开结果](https://browser.geekbench.com/v7/cpu/146096) |
| Intel Core Ultra 5 225F | 2125 | 11849 | Geekbench 7.1.0 Windows | [公开结果](https://browser.geekbench.com/v7/cpu/921808) |
| Intel Core Ultra 5 235 | 2661 | 16108 | Geekbench 7.1.0 Linux | [公开结果](https://browser.geekbench.com/v7/cpu/compare/727915?baseline=684680) |
| Intel Core Ultra 5 225 | 2492 | 11676 | Geekbench 7.0.0 Windows | [公开结果](https://browser.geekbench.com/v7/cpu/compare/457613?baseline=451232) |
| Intel Core Ultra 9 285 | 2825 | 20194 | Geekbench 7.0.0 Windows | [公开结果](https://beta.geekbench.com/v7/cpu/65903) |
| Intel Core Ultra 7 265 | 2842 | 21974 | Geekbench 7.1.0 Linux | [公开结果](https://browser.geekbench.com/v7/cpu/compare/730336?baseline=5431) |
| Intel Core Ultra 7 265F | 2629 | 21892 | Geekbench 7.1.0 Windows | [公开结果](https://browser.geekbench.com/v7/cpu/956564) |
| Intel Core Ultra 5 245KF | 2974 | 21097 | Geekbench 7.1.0 Linux | [公开结果](https://browser.geekbench.com/v7/cpu/495022) |

## 同口径参考型号

这些型号用于观察单核和多核分数的跨度。所列数值同样来自上表使用的 Geekbench 7 总榜，供后续讨论场景阈值。 [Geekbench Processor Benchmark Chart](https://browser.geekbench.com/processor-benchmarks)

| Geekbench 精确型号 | 单核分数 | 多核分数 | 型号页 |
| --- | ---: | ---: | --- |
| Intel Core i3-12100 | 1899 | 6823 | [Geekbench](https://browser.geekbench.com/processors/intel-core-i3-12100) |
| AMD Ryzen 5 5600 | 1925 | 9096 | [Geekbench](https://browser.geekbench.com/processors/amd-ryzen-5-5600) |
| AMD Ryzen 7 7700 | 2508 | 15240 | [Geekbench](https://browser.geekbench.com/processors/amd-ryzen-7-7700) |
| AMD Ryzen 7 9800X3D | 2965 | 18725 | [Geekbench](https://browser.geekbench.com/processors/amd-ryzen-7-9800x3d) |
| Intel Core i9-14900K | 2658 | 22001 | [Geekbench](https://browser.geekbench.com/processors/intel-core-i9-14900k) |

## 采集口径与使用限制

- **入榜条件**。Primate Labs 将用户提交的 Geekbench 7 结果按型号汇总，用来反映型号的平均表现。榜单要求每个型号至少有五条不同结果。官网总榜没有标明每款处理器的实际样本数、汇总统计量的具体算法、操作系统构成、内存和功耗设置。记录的样本口径是官网型号级汇总。 [Geekbench Processor Benchmark Chart](https://browser.geekbench.com/processor-benchmarks)
- **版本核对**。总榜明确标注 Geekbench 7。逐型号页的简介仍含 Geekbench 6 字样，页面的 Geekbench 7 校准说明和本次核对的分数与总榜一致，因此采集版本以总榜标注为准。Primate Labs 明确说明 Geekbench 7.0 与 7.1 的 CPU 分数可以比较。 [总榜](https://browser.geekbench.com/processor-benchmarks) · [型号页示例](https://browser.geekbench.com/processors/intel-core-i5-14600kf) · [Geekbench 7.1 发布说明](https://www.geekbench.com/blog/2026/09/geekbench-71/)
- **校准与固定值**。官方用 AMD Ryzen 7 7700 校准机定义 2500 分基准。同型号在社区总榜的这次观测值为单核 2508、多核 15240。总榜与型号页会随提交更新，本文件记录采集当天读到的整数。 [总榜与校准说明](https://browser.geekbench.com/processor-benchmarks) · [Ryzen 7 7700 型号页](https://browser.geekbench.com/processors/amd-ryzen-7-7700)
- **分数含义**。测试覆盖网页浏览、图像处理、媒体编解码等工作负载，也受内存表现影响。单核和多核各自用于衡量这组工作负载中的表现。整机游戏帧率和具体创作应用的耗时需要相应的实测数据。 [Geekbench 7 CPU 工作负载](https://www.geekbench.com/doc/geekbench7-cpu-workloads.pdf) · [Geekbench 7 发布说明](https://www.geekbench.com/blog/2026/07/geekbench-7/)

## 统一三场景 CPU 评分

推荐与 DIY 共用 CPU 分数。有来源的 Geekbench 7 单核和多核成绩各自按相邻节点线性插值，超过最高原始节点封顶 100。归一化分和场景 CPU 子分均用十进制数保留六位小数，按 HALF_UP 舍入。

| 指标 | 0 分 | 40 分 | 75 分 | 100 分 |
| --- | ---: | ---: | ---: | ---: |
| Geekbench 7 单核 | 0 | 1800 | 2400 | 3200 |
| Geekbench 7 多核 | 0 | 6500 | 15000 | 25000 |

| 场景 | 单核权重 | 多核权重 |
| --- | ---: | ---: |
| 办公 | 60% | 40% |
| 游戏 | 70% | 30% |
| 创作 | 30% | 70% |

缺少任一项 Geekbench 7 成绩时，采用有效的 Blender 4.3.0 CPU 参考分。两项实测来源均不可用时，DIY 可以用「核心数 ÷ 32 × 100」估算并封顶 100 分。推荐会过滤参考状态为 INVALID 或 STALE 的 CPU，且要求可用实测成绩。四项整机权重、核显与容量评分规则见统一场景契约。 [三场景预算推荐](../scenario-recommendation.md) · [Blender 性能分映射](../performance-data.md)
