import { expect, test } from '@playwright/test'

test('cart transfer stays disabled until a complete current build passes compatibility', async ({ page }) => {
  await page.goto('/#diy')
  const transfer = page.getByRole('button', { name: '转入购物车', exact: true })
  await expect(transfer).toBeDisabled()
  await expect(transfer).toHaveCSS('background-color', 'rgb(228, 231, 237)')
  const products = (await (await page.request.get('/api/products')).json()).data as { id: number; sku: string }[]
  const memory = products.find(p => p.sku === 'KINGSTON-KF560C36BBE2-16')!.id
  const integratedCpu = products.find(p => p.sku === 'INTEL-I5-14600K')!.id
  const parts = { CPU: 1, MOTHERBOARD: 3, GPU: 5, MEMORY: memory, SSD: 9, PSU: 11, CASE: 12, COOLER: 8 }
  async function load(selections: Record<string, number>, integratedGraphicsCpuId?: number) {
    await page.evaluate(value => sessionStorage.setItem('pc-mall.diy.workspace.v1', JSON.stringify(value)), {
      version: 1, revision: 1, selections: Object.entries(selections).map(([category, productId]) => ({ category, productId, source: 'DIY' })),
      ...(integratedGraphicsCpuId ? { integratedGraphicsCpuId } : {}),
    })
    await page.reload()
  }
  await load({ CPU: 1 })
  await expect(page.getByRole('region', { name: '兼容分项诊断' })).toContainText('尚未选齐')
  await expect(transfer).toBeDisabled()
  await load(parts)
  await expect(transfer).toBeEnabled()
  await load({ ...parts, CPU: 2 })
  await expect(page.getByRole('region', { name: '兼容分项诊断' })).toContainText('发现冲突')
  await expect(transfer).toBeDisabled()
  const { GPU: _gpu, ...base } = parts
  await load({ ...base, CPU: integratedCpu }, integratedCpu)
  await expect(transfer).toBeEnabled()
  await page.route('**/api/compatibility/check', route => route.fulfill({ status: 503, json: { code: 'UNAVAILABLE' } }))
  await page.getByRole('button', { name: '刷新价格与库存', exact: true }).click()
  await expect(page.getByRole('region', { name: '兼容分项诊断' })).toContainText('检测暂不可用')
  await expect(transfer).toBeDisabled()
  await page.unroute('**/api/compatibility/check')
})

test('editing keeps previous price and pass visible without flicker, and transfer or exit revalidates', async ({ page }) => {
  await page.goto('/#diy')
  const products = (await (await page.request.get('/api/products')).json()).data as { id: number; sku: string }[]
  const memory = products.find(p => p.sku === 'KINGSTON-KF560C36BBE2-16')!.id
  const parts = { CPU: 1, MOTHERBOARD: 3, GPU: 5, MEMORY: memory, SSD: 9, PSU: 11, CASE: 12, COOLER: 8 }
  await page.evaluate(value => sessionStorage.setItem('pc-mall.diy.workspace.v1', JSON.stringify(value)), {
    version: 1, revision: 1,
    selections: Object.entries(parts).map(([category, productId]) => ({ category, productId, source: 'DIY' })),
  })
  await page.reload()
  const configuration = page.getByRole('region', { name: '当前配置' })
  const diagnostics = page.getByRole('region', { name: '兼容分项诊断' })
  const transfer = page.getByRole('button', { name: '转入购物车', exact: true })
  await expect(diagnostics).toContainText('核心检测通过')
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥10,102.50')
  await expect(transfer).toBeEnabled()

  let releaseEdit!: () => void
  let editStarted!: () => void
  let holdSecondCall = false
  let releaseTransferCheck!: () => void
  let transferCheckStarted!: () => void
  const editGate = new Promise<void>(resolve => { releaseEdit = resolve })
  const editPending = new Promise<void>(resolve => { editStarted = resolve })
  const transferGate = new Promise<void>(resolve => { releaseTransferCheck = resolve })
  const transferPending = new Promise<void>(resolve => { transferCheckStarted = resolve })
  const cartSubmissions: string[] = []
  page.on('request', req => {
    if (new URL(req.url()).pathname === '/api/cart/configurations' && req.method() === 'POST') cartSubmissions.push(req.url())
  })
  await page.route('**/api/compatibility/check', async route => {
    const sent = route.request().postDataJSON()
    if (sent.revision !== 2) { await route.continue(); return }
    if (!holdSecondCall) {
      holdSecondCall = true
      editStarted()
      await editGate
      await route.continue()
      return
    }
    transferCheckStarted()
    await transferGate
    await route.continue()
  })

  await page.getByRole('button', { name: '选择 AMD Ryzen 7 7800X3D', exact: true }).click()
  await editPending
  // Silent edit keeps previous total, pass state and untouched part names visible without flashing loading placeholders.
  await expect(configuration.getByLabel('当前参考总价')).toHaveText('¥10,102.50')
  await expect(diagnostics).toContainText('核心检测通过')
  await expect(configuration).toContainText('华硕 TUF B760M-PLUS WIFI')
  await expect(configuration).not.toContainText('正在查看已选配件')

  // Clicking transfer while the edit is unconfirmed invalidates the stale pass and blocks incompatible transfer.
  await transfer.click()
  releaseEdit()
  await transferPending
  await expect(diagnostics).toContainText('正在检测')
  await expect(diagnostics).not.toContainText('核心检测通过')
  releaseTransferCheck()
  await expect(diagnostics).toContainText('发现冲突')
  await expect(transfer).toBeDisabled()
  expect(cartSubmissions).toEqual([])
  await page.unrouteAll({ behavior: 'wait' })

  // Exiting the DIY view and returning forces fresh server validation.
  let exitRecheckCount = 0
  await page.route('**/api/compatibility/check', async route => {
    exitRecheckCount++
    await route.continue()
  })
  await page.getByRole('link', { name: '商品浏览', exact: true }).click()
  await page.goto('/#diy')
  await expect(diagnostics).toContainText('发现冲突')
  expect(exitRecheckCount).toBeGreaterThanOrEqual(1)
  await page.unrouteAll({ behavior: 'wait' })
})
