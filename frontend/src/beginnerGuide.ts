import type { HardwareCategory } from './diy'
import type { Scenario } from './recommendation'

export const hardwareBasics = [
  ['CPU', '电脑的大脑，负责计算和处理指令。'],
  ['主板', '电脑的骨架和接口枢纽，把各个配件连起来。'],
  ['内存', '一张工作台，越宽敞，越能同时摊开多个程序。'],
  ['硬盘', '长期存放系统、游戏和文件的文件柜。'],
  ['显卡', '负责把画面画出来的画师，游戏和渲染尤其依赖它。'],
  ['散热器', '给 CPU 降温的小空调。'],
  ['电源', '为各个配件稳定供电的心脏。'],
  ['机箱', '容纳和保护所有配件的房子。'],
] as const

export const starterTips = [
  '办公和网课通常用 CPU 自带的核显就够了。大型 3D 游戏和重度剪辑渲染建议搭配独立显卡。',
  'Intel 和 AMD 的 CPU 各有自己的主板平台。选配时，系统会自动核对 CPU 和主板的接口是否一致。',
  '可从 16 GB 内存和 512 GB 或 1 TB 固态硬盘起步。需要同时运行多个大型软件时，可选 32 GB 内存。',
]

export const selectionOrder = '新手建议按顺序选：CPU → 主板 → 显卡 → 内存 / 硬盘 → 散热 → 电源 → 机箱。也可随时调整顺序。'

export const categoryTips: Record<HardwareCategory, string> = {
  CPU: 'CPU 负责整机运算。Intel 型号以 F 或 KF 结尾时，需要另配独立显卡。',
  COOLER: '散热器给 CPU 降温。先看扣具是否支持 CPU 插槽，再看装进机箱后能否合上侧板。',
  MOTHERBOARD: '主板连接所有配件。先匹配 CPU 接口（如 Intel LGA1700、AMD AM5），再看支持的内存类型和插槽数量。',
  MEMORY: '16 GB 适合日常使用，重度游戏或剪辑可选 32 GB。主板支持时，优先选两根组成双通道。',
  GPU: '大型游戏、AI 绘图和视频渲染更依赖独立显卡。日常办公可用 CPU 自带的核显。',
  SSD: '固态硬盘用来装系统、软件和游戏。主板支持时可优先选 NVMe，1 TB 更方便安装多个游戏。',
  PSU: '选电源时，额定功率建议比整机估算功耗至少高 15%。系统会自动帮你计算。',
  CASE: '确认机箱能装下主板，并为显卡长度和散热器高度留足空间。',
}

export const quickBudgets: Record<Scenario, readonly (readonly [number, string])[]> = {
  OFFICE: [[3000, '入门轻办公'], [4500, '流畅多任务'], [6000, '高配静音']],
  GAMING: [[5500, '1080P 主流'], [8000, '2K 畅玩'], [12000, '高画质进阶']],
  CREATION: [[7000, '剪辑入门'], [10000, '设计渲染'], [15000, '重度创作']],
}

export const parameterGlossary: Partial<Record<string, string>> = {
  socket: 'CPU 与主板的物理接口标准。两者的插槽型号必须一致。',
  tdp: '热设计功耗，用来参考 CPU 的散热需求，并帮助估算配电源时需要的功率。',
  'MOTHERBOARD.formFactor': '主板的尺寸。常见板型从大到小是 ATX、Micro-ATX、Mini-ITX，选机箱时要确认支持对应板型。',
  'SSD.formFactor': '硬盘的外形和尺寸。M.2 2280 表示宽 22 mm、长 80 mm，需选主板支持的尺寸。',
  'PSU.formFactor': '电源的外形和尺寸。SFX 一般比 ATX 更小，购买前请确认机箱支持哪种规格。',
  generation: 'DDR4 与 DDR5 的接口不同，选内存时要与主板支持的类型一致。',
  dataRate: '内存每秒传输数据的速率，数值越高，每秒可传输的数据通常越多。',
  casLatency: '内存响应所需的周期数。速率相同时，CL 越低通常响应越快。',
  protocol: '硬盘与电脑传输数据的方式。NVMe 使用 PCIe 通道，通常比 SATA 固态硬盘更快。',
  vram: '显卡存放贴图和画面数据的专用内存。分辨率和画质越高，通常需要越多显存。',
  ratedPower: '电源能持续稳定输出的功率。选购时要为整机用电留出余量。',
  geekbench7SingleCore: '用一个 CPU 核心完成任务的速度，可参考日常软件和部分游戏的响应表现。',
  geekbench7MultiCore: '多个 CPU 核心一起工作的速度，可参考视频导出、压缩和渲染表现。',
  blender: '用于比较 CPU 或显卡的渲染算力，分数越高，代表这项渲染任务的参考表现越强。',
}

export const performanceTips = {
  BELOW_OFFICE: '基础入门配置，适合轻度浏览网页和处理文档。',
  OFFICE: '适合日常办公、追剧和学习。想玩大型 3D 游戏，可以考虑升级独立显卡。',
  GAMING: '适合主流游戏，也能轻松应对日常办公。',
  CREATION: '适合视频剪辑、3D 渲染、大型游戏和多任务办公。',
}
