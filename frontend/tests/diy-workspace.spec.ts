import { expect, test } from '@playwright/test'

test('DIY scores partial selections and keeps the three meters visible during compatibility conflicts', async ({ page }) => {
  await page.goto('/#diy')
  const scores = page.getByRole('region', { name: '场景适配评分' })
  const categories = page.getByRole('navigation', { name: 'DIY 硬件分类' })
  const meter = (scene: string) => scores.getByRole('meter', { name: scene + '体验' })
  const value = async (scene: string) => Number(await meter(scene).getAttribute('aria-valuenow'))
  const select = async (category: string, name: string) => {
    await categories.getByRole('button', { name: new RegExp('^' + category + ' ') }).click()
    await page.getByRole('button', { name: '选择 ' + name, exact: true }).click()
  }

  await expect(scores).toContainText('选择 CPU、显卡、内存或硬盘')
  await expect(scores.getByRole('meter')).toHaveCount(0)
  await select('CPU', 'Intel Core i5-14600KF')
  await expect(scores.getByRole('meter')).toHaveCount(3)
  await expect(scores).toContainText('补齐显卡、内存、硬盘')
  const cpuOnly = await value('办公')
  expect(cpuOnly).toBeGreaterThan(0)

  await select('内存', '金士顿 FURY Beast 16GB')
  await expect(scores).toContainText('补齐显卡、硬盘')
  const withMemory = await value('办公')
  expect(withMemory - cpuOnly).toBeCloseTo(24, 2)

  await select('硬盘', '三星 990 PRO 1TB')
  await expect(scores).toContainText('补齐显卡后可查看完整评分')
  const withStorage = await value('办公')
  expect(withStorage - withMemory).toBeCloseTo(20, 2)
  const withoutGpu = await value('游戏')

  await select('显卡', 'NVIDIA GeForce RTX 4070 SUPER')
  await expect.poll(() => value('游戏')).toBeGreaterThan(withoutGpu + 20)
  const oneModuleCreation = await value('创作')
  await select('主板', '华硕 TUF B760M-PLUS WIFI')
  await categories.getByRole('button', { name: /^内存 / }).click()
  const twoModuleQuote = (url: URL) => url.pathname === '/api/diy/quote' && url.searchParams.get('memoryQuantity') === '2'
  let release!: () => void
  const pendingQuote = new Promise<void>(resolve => { release = resolve })
  await page.route(twoModuleQuote, async route => {
    await pendingQuote
    await route.continue()
  }, { times: 1 })
  try {
    await page.getByRole('button', { name: '增加内存数量' }).click()
    await expect(scores).toHaveAttribute('aria-busy', 'true')
    await expect(scores).toContainText('正在更新体验分')
    expect(await value('创作')).toBe(oneModuleCreation)
  } finally {
    release()
  }
  await expect.poll(() => value('办公')).toBeCloseTo(withStorage + 6, 2)
  await expect.poll(() => value('创作')).toBeCloseTo(oneModuleCreation + 4, 2)
  await page.getByRole('button', { name: '减少内存数量' }).click()
  await expect.poll(() => value('创作')).toBeCloseTo(oneModuleCreation, 2)

  await page.route('**/api/compatibility/check', route => route.fulfill({ status: 503, json: { data: { status: 'ERROR' } } }))
  await page.reload()
  const compatibility = page.getByRole('region', { name: '兼容分项诊断' })
  await expect(compatibility).toContainText('检测暂不可用')
  await expect(scores.getByRole('meter')).toHaveCount(3)
  await page.unroute('**/api/compatibility/check')

  await select('CPU', 'AMD Ryzen 7 7800X3D')
  await expect(compatibility).toContainText('发现冲突')
  await expect(scores).toContainText('当前配件存在兼容冲突，请先按下方建议调整后再购买')
  await expect(scores.getByRole('meter')).toHaveCount(3)
  await page.getByRole('button', { name: '移除 显卡', exact: true }).click()
  await expect(scores).toContainText('补齐显卡后可查看完整评分')
  await expect(scores.getByRole('meter')).toHaveCount(3)
})

test('DIY displays the estimate notice and no upgrade advice for a full-score result', async ({ page }) => {
  await page.route(url => url.pathname === '/api/diy/quote' && url.searchParams.has('assessPerformance'), async route => {
    const response = await route.fetch()
    const body = await response.json()
    body.data.assessment = {
      scoringVersion: 'unified-scene-v2', estimated: true, estimatedParts: ['显卡'], missingCoreParts: [],
      recommendedScene: 'CREATION',
      scenes: Object.fromEntries(['OFFICE', 'GAMING', 'CREATION'].map(scenario => [scenario, {
        score: '100.00', level: '性能充沛', ready: true, advice: null,
        components: { cpu: '100.00', memory: '100.00', ssd: '100.00', ...(scenario === 'OFFICE' ? {} : { gpu: '100.00' }) },
      }])),
    }
    await route.fulfill({ response, json: body })
  })
  await page.goto('/#diy')
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  const scores = page.getByRole('region', { name: '场景适配评分' })
  await expect(scores.getByRole('meter')).toHaveCount(3)
  await expect(scores.getByText('100.00 / 100', { exact: true })).toHaveCount(3)
  await expect(scores).toContainText('性能充沛')
  await expect(scores).toContainText('部分配件暂缺公开跑分，已结合规格估算参考分')
  await expect(scores.locator('.diy-performance-advice')).toHaveCount(0)
})
test('editing a configuration automatically saves only this tab references and survives reload', async ({ page }) => {
  await page.goto('/#diy')
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  const configuration = page.getByRole('region', { name: '当前配置' })
  await expect(configuration.getByRole('button', { name: '转入购物车', exact: true })).toBeDisabled()
  await expect(configuration.getByRole('status')).toContainText('已自动暂存在当前页面')
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('pc-mall.diy.workspace.v1')!)))
    .toEqual({ version: 1, revision: 1, selections: [{ category: 'CPU', productId: 1, source: 'DIY' }] })
  await page.reload()
  await expect(configuration.getByRole('link', { name: 'Intel Core i5-14600KF', exact: true })).toBeVisible()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥1,499.00')
})

test('changing to a two-slot motherboard keeps the old memory quantity visible until reduced', async ({ page }) => {
  await page.route('**/api/compatibility/check', async route => {
    const response = await route.fetch()
    if (route.request().postDataJSON().MOTHERBOARD !== 4 || !response.ok()) {
      await route.fulfill({ response })
      return
    }
    const body = await response.json()
    body.data.memorySlots = 2
    await route.fulfill({ response, json: body })
  })
  await page.goto('/#diy')
  const categories = page.getByRole('navigation', { name: 'DIY 硬件分类' })
  const memoryCategory = categories.getByRole('button', { name: /^内存 / })
  const boardCategory = categories.getByRole('button', { name: /^主板 / })
  const counter = page.getByRole('group', { name: '内存数量' })
  const quantity = counter.getByLabel('当前内存根数')
  const increase = counter.getByRole('button', { name: '增加内存数量' })
  const decrease = counter.getByRole('button', { name: '减少内存数量' })
  await memoryCategory.click()
  await page.getByRole('button', { name: '选择 金士顿 FURY Beast 16GB', exact: true }).click()
  await expect(quantity).toHaveText('1')
  await expect(increase).toBeDisabled()
  await expect(decrease).toBeDisabled()
  await boardCategory.click()
  await page.getByRole('button', { name: /^选择 华硕 TUF B760M/ }).click()
  await expect(page.getByText('主板 4 槽 · 当前最多 4 根')).toBeVisible()
  await memoryCategory.click()
  for (const count of [2, 3, 4]) {
    await increase.click()
    await expect(quantity).toHaveText(String(count))
  }
  await expect(increase).toBeDisabled()
  await boardCategory.click()
  await page.getByRole('button', { name: /^选择 微星 MAG B650M/ }).click()
  await expect(page.getByText('主板 2 槽 · 当前最多 2 根')).toBeVisible()
  await memoryCategory.click()
  await expect(quantity).toHaveText('4')
  await expect(increase).toBeDisabled()
  await expect(page.getByText('当前选择 4 根，请调低数量或更换主板。')).toBeVisible()
  await decrease.click()
  await expect(quantity).toHaveText('3')
  await expect(page.getByText('当前选择 3 根，请调低数量或更换主板。')).toBeVisible()
  await decrease.click()
  await expect(quantity).toHaveText('2')
  await expect(page.getByText('当前选择 2 根，请调低数量或更换主板。')).not.toBeVisible()
})

test('an automatic save failure keeps editing available and never claims a successful save', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage unavailable', 'QuotaExceededError') }
  })
  await page.goto('/#diy')
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  const configuration = page.getByRole('region', { name: '当前配置' })
  await expect(page.getByRole('alert')).toContainText('当前浏览器暂时无法自动保存配置')
  await expect(configuration.getByText('已自动暂存在当前页面，刷新后可继续编辑。')).toHaveCount(0)
  await expect(configuration.getByRole('link', { name: 'Intel Core i5-14600KF', exact: true })).toBeVisible()
  await configuration.getByRole('button', { name: '移除 CPU', exact: true }).click()
  await expect(configuration).toContainText('已选 0 / 8 件配件')
})

test('F02 workspace: arbitrary order, replacement, removal, cancelled clear and tab refresh', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'DIY 装机', exact: true }).click()
  await page.getByRole('button', { name: '开始手动 DIY', exact: true }).click()
  const categories = page.getByRole('navigation', { name: 'DIY 硬件分类' })
  const configuration = page.getByRole('region', { name: '当前配置' })
  await expect(categories.getByRole('button')).toHaveCount(8)
  await categories.getByRole('button', { name: /内存/ }).click()
  await page.getByRole('button', { name: '选择 金士顿 FURY Beast 16GB', exact: true }).click()
  await expect(configuration).toContainText('¥449.50')
  await categories.getByRole('button', { name: /^CPU / }).click()
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥1,948.50')
  await page.getByRole('button', { name: '选择 AMD Ryzen 7 7800X3D', exact: true }).click()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥2,848.50')
  await expect(configuration).not.toContainText('Intel Core i5-14600KF')
  await configuration.getByRole('button', { name: '移除 内存', exact: true }).click()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥2,399.00')
  await configuration.getByRole('button', { name: '清空配置', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: '清空当前配置？' })
  await confirm.getByRole('button', { name: '取消', exact: true }).click()
  await expect(configuration).toContainText('AMD Ryzen 7 7800X3D')
  await page.reload()
  await expect(configuration).toContainText('AMD Ryzen 7 7800X3D')
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥2,399.00')
  await expect(page.getByRole('region', { name: '兼容分项诊断' })).toContainText('尚未选齐')
  await page.getByLabel('候选商品排序').selectOption('price-desc')
  await configuration.getByRole('button', { name: '清空配置', exact: true }).click()
  await confirm.getByRole('button', { name: '确认清空', exact: true }).click()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥0.00')
  await expect(page.getByLabel('候选商品排序')).toHaveValue('default')
  await page.reload()
  await expect(configuration).toContainText('已选 0 / 8 件配件')
})

test('quotation failure retains references through reload and retry, without showing an old total', async ({ page }) => {
  await page.goto('/#diy')
  const configuration = page.getByRole('region', { name: '当前配置' })
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥1,499.00')
  await page.route('**/api/diy/quote?*', route => route.fulfill({ status: 503, json: { code: 'CATALOG_UNAVAILABLE' } }))
  await configuration.getByRole('button', { name: '刷新价格与库存' }).click()
  await expect(configuration.getByRole('alert')).toContainText('已保留当前选择')
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('报价暂不可用')
  await page.reload()
  await expect(configuration).toContainText('已选 1 / 8 件配件')
  await expect(configuration.getByRole('alert')).toContainText('已保留当前选择')
  await page.unroute('**/api/diy/quote?*')
  await configuration.getByRole('button', { name: '重试参考报价' }).click()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥1,499.00')
  const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem('pc-mall.diy.workspace.v1')!))
  expect(saved).toEqual({ version: 1, revision: 1, selections: [{ category: 'CPU', productId: 1, source: 'DIY' }] })
})

test('a late quotation cannot overwrite a replacement configuration', async ({ page, request }) => {
  const oldQuote = await (await request.get('/api/diy/quote?revision=1&CPU=1')).json()
  let release!: () => void
  let started!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const pending = new Promise<void>(resolve => { started = resolve })
  await page.route('**/api/diy/quote?*', async route => {
    if (new URL(route.request().url()).searchParams.get('revision') !== '1') { await route.continue(); return }
    started()
    await gate
    await route.fulfill({ json: oldQuote })
  })
  await page.goto('/#diy')
  const configuration = page.getByRole('region', { name: '当前配置' })
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥0.00')
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  await pending
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥0.00')
  await expect(configuration.getByLabel('当前参考总价')).not.toHaveText('正在核价…')
  await page.getByRole('button', { name: '选择 AMD Ryzen 7 7800X3D', exact: true }).click()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥2,399.00')
  release()
  await page.unrouteAll({ behavior: 'wait' })
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥2,399.00')
  await configuration.getByText('检测详情', { exact: true }).click()
  await expect(configuration.getByLabel('检测详情').getByText(/修订 2 · 规则/)).toBeVisible()
  await expect(configuration).not.toContainText('Intel Core i5-14600KF')
})

test('all eight sales units remain editable with complete core compatibility and catalog details', async ({ page }) => {
  await page.goto('/#diy')
  const categories = page.getByRole('navigation', { name: 'DIY 硬件分类' })
  const configuration = page.getByRole('region', { name: '当前配置' })
  const choices = [
    ['CPU', 'Intel Core i5-14600KF'], ['主板', '华硕 TUF B760M-PLUS WIFI'],
    ['显卡', 'NVIDIA GeForce RTX 4070 SUPER'], ['内存', '金士顿 FURY Beast 16GB'],
    ['硬盘', '三星 990 PRO 1TB'], ['电源', '海盗船 RM750e 全模组电源'],
    ['机箱', '九州风神 CC560 中塔机箱'], ['CPU散热器', '九州风神 AK400 风冷散热器'],
  ]
  for (const [category, name] of choices) {
    await categories.getByRole('button', { name: new RegExp(`^${category} `) }).click()
    await page.getByRole('button', { name: `选择 ${name}`, exact: true }).click()
    await expect(configuration.getByRole('link', { name, exact: true })).toBeVisible()
    if (category === '主板') {
      await configuration.getByRole('button', { name: '替换 CPU', exact: true }).click()
      await page.screenshot({ path: 'test-results/evidence/task-11-workspace.png', fullPage: true, animations: 'disabled' })
    }
  }
  await expect(configuration).toContainText('已选 8 / 8 件配件')
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥10,102.50')
  await expect(page.getByRole('region', { name: '兼容分项诊断' })).toContainText('核心检测通过')
  await expect(configuration).not.toContainText('核心通过不代表可售、有库存或全面兼容')
  await configuration.getByRole('link', { name: '金士顿 FURY Beast 16GB', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '商品详情' })
  await expect(detail.getByRole('row', { name: /实际内存条数/ })).toContainText('1 条')
  await detail.getByRole('button', { name: '关闭详情' }).click()
  await expect(page).toHaveURL(/#diy$/)
  await expect(configuration).toContainText('已选 8 / 8 件配件')
})

test('off-sale and out-of-stock quotation feedback retains the selected SKU and excludes its amount', async ({ page, request }) => {
  const response = await (await request.get('/api/diy/quote?revision=1&CPU=1')).json()
  await page.goto('/#diy')
  const configuration = page.getByRole('region', { name: '当前配置' })
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥1,499.00')
  // Browser boundary fixtures; real MySQL state transitions are covered by DiyWorkspaceTest.
  for (const [state, message] of [['OFF_SALE', '商品已下架，请替换。'], ['OUT_OF_STOCK', '商品暂时缺货，请替换。']]) {
    await page.route('**/api/diy/quote?*', route => route.fulfill({ json: { data: {
      ...response.data, total: null, validSubtotal: '0.00', items: response.data.items.map((item: object) =>
        ({ ...item, state, message, amount: null })),
    } } }))
    await configuration.getByRole('button', { name: '刷新价格与库存' }).click()
    await expect(configuration).toContainText(message!)
    await expect(configuration.getByLabel('当前参考总价')).toHaveText('配置存在问题')
    await expect(configuration).toContainText('当前可售配件小计')
    await expect(configuration).toContainText('Intel Core i5-14600KF')
    await page.unroute('**/api/diy/quote?*')
  }
})

test('an authenticated account can enter the same public workspace', async ({ page }) => {
  await page.goto('/#login')
  const login = page.getByRole('dialog', { name: '登录装机猫' })
  await login.getByLabel('用户名', { exact: true }).fill(process.env.BROWSER_ADMIN_USERNAME!)
  await login.getByLabel('密码', { exact: true }).fill(process.env.BROWSER_ADMIN_PASSWORD!)
  await login.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '管理后台' })).toBeVisible()
  await page.goto('/#diy')
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  await expect(page.getByRole('region', { name: '当前配置' }).getByLabel('当前参考总价')).toHaveText('¥1,499.00')
})

test('returning to a category shows the current selection first, including discrete and integrated graphics', async ({ page }) => {
  await page.goto('/#diy')
  const navigation = page.getByRole('navigation', { name: 'DIY 硬件分类' })
  const region = page.getByRole('region', { name: '候选商品' })
  const cards = region.locator('.diy-product')
  const category = (name: string) => navigation.getByRole('button', { name: new RegExp('^' + name + ' ') })
  const select = (name: string) => region.getByRole('button', { name: '选择 ' + name, exact: true }).click()

  await select('AMD Ryzen 7 7800X3D')
  await category('主板').click()
  await category('CPU').click()
  await expect(cards.first().getByRole('heading')).toHaveText('AMD Ryzen 7 7800X3D')
  await region.getByLabel('候选商品排序').selectOption('price-asc')
  await expect(cards.first().getByRole('heading')).toHaveText('AMD Ryzen 7 7800X3D')

  await category('显卡').click()
  await expect(region.getByRole('article', { name: 'CPU 核显候选' })).toBeVisible()
  await select('NVIDIA GeForce RTX 4070 SUPER')
  await category('CPU').click()
  await category('显卡').click()
  await expect(cards.first().getByRole('heading')).toHaveText('NVIDIA GeForce RTX 4070 SUPER')
  await expect(cards.nth(1)).toHaveAttribute('aria-label', 'CPU 核显候选')

  await select('CPU 核显')
  await category('主板').click()
  await category('显卡').click()
  await expect(cards.first()).toHaveAttribute('aria-label', 'CPU 核显候选')
  await expect(cards.first().getByRole('button', { name: '已选择 CPU 核显' })).toBeDisabled()
})

test('damaged tab storage is reported without deleting it and a new edit can recover', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('pc-mall.diy.workspace.v1', '{broken'))
  await page.goto('/#diy')
  await expect(page.getByRole('alert')).toContainText('暂时找不到上次的配置')
  expect(await page.evaluate(() => sessionStorage.getItem('pc-mall.diy.workspace.v1'))).toBe('{broken')
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  await expect(page.getByRole('region', { name: '当前配置' }).getByLabel('当前参考总价')).toHaveText('¥1,499.00')
  await expect(page.getByText('暂时找不到上次的配置', { exact: false })).toHaveCount(0)
})

test('unavailable session storage does not prevent editing or clear the in-memory configuration', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Quota exceeded', 'QuotaExceededError') }
  })
  await page.goto('/#diy')
  await page.getByRole('button', { name: '选择 Intel Core i5-14600KF', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('当前浏览器暂时无法自动保存配置')
  await expect(page.getByRole('region', { name: '当前配置' }).getByLabel('当前参考总价')).toHaveText('¥1,499.00')
})
