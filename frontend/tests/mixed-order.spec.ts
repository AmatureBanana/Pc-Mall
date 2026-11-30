import { expect, test, type APIRequestContext } from '@playwright/test'

async function write(api: APIRequestContext, path: string, data: unknown) {
  const csrf = (await (await api.get('/api/auth/csrf')).json()).data
  return api.post(path, { data, headers: { [csrf.headerName]: csrf.token } })
}

test('mixed checkout rejects aggregate shortage and retains grouped snapshots through payment and completion', async ({ page, browser, baseURL, playwright }) => {
  test.setTimeout(90_000)
  const admin = await playwright.request.newContext({ baseURL: process.env.BROWSER_BASE_URL })
  const privateIds: number[] = []
  try {
    expect((await write(admin, '/api/auth/login', { username: process.env.BROWSER_ADMIN_USERNAME,
      password: process.env.BROWSER_ADMIN_PASSWORD })).status()).toBe(200)
    const catalog = (await (await admin.get('/api/products')).json()).data as { id: number; sku: string }[]
    const memory = catalog.find(product => product.sku === 'KINGSTON-KF560C36BBE2-16')!.id
    const selections: { category: string; productId: number }[] = []
    const fixture = Date.now().toString(36)
    for (const templateId of [1, 3, 5, memory, 9, 11, 12, 8]) {
      const detail = (await (await admin.get(`/api/admin/products/${templateId}`)).json()).data
      const p = detail.product
      const created = await write(admin, '/api/admin/products', {
        sku: `WEB17-${fixture}-${p.category}`, category: p.category, name: `混合订单-${p.category}`,
        brand: '任务17夹具', model: `Mixed17-${p.category}`, summary: p.summary, description: detail.description,
        imageUrl: p.imageUrl, sourceUrl: p.sourceUrl, priceNote: p.priceNote, price: p.price, parameters: detail.parameters,
      })
      expect(created.status(), await created.text()).toBe(201)
      const id = (await created.json()).data.product.id
      privateIds.push(id)
      selections.push({ category: p.category, productId: id })
      expect((await write(admin, `/api/admin/products/${id}/status`, { revision: 0, status: 'ON_SALE' })).status()).toBe(200)
      expect((await write(admin, `/api/admin/products/${id}/stock`, { delta: 101, reason: '混合订单隔离夹具' })).status()).toBe(200)
    }
    const psu = selections.find(part => part.category === 'PSU')!.productId
    const username = `o17${fixture}${Math.random().toString(36).slice(2, 5)}`
    const password = 'OrderPassword123!'
    expect((await write(page.request, '/api/auth/register', { username, password, confirmPassword: password })).status()).toBe(201)
    await page.goto('/#login')
    const login = page.getByRole('dialog', { name: '登录装机猫' })
    await login.getByLabel('用户名', { exact: true }).fill(username)
    await login.getByLabel('密码', { exact: true }).fill(password)
    await login.getByRole('button', { name: '登录', exact: true }).click()
    await expect(login).not.toBeVisible()
    for (const memoryQuantity of [1, 2]) {
      expect((await write(page.request, '/api/cart/configurations', { selections, memoryQuantity })).status()).toBe(200)
    }
    const added = await write(page.request, '/api/cart/items', { productId: psu, quantity: 99, requestKey: `mixed-${fixture}` })
    expect(added.status()).toBe(200)
    const original = (await added.json()).data
    await page.getByRole('button', { name: /^购物车/ }).click()
    const cart = page.getByRole('main', { name: '我的购物车' })
    await expect(cart.getByRole('region', { name: '装机方案 1', exact: true }).getByRole('checkbox')).toHaveCount(1)
    // Change stock between automatic quote confirmation and the final order transaction.
    await page.route('**/api/orders', async route => {
      expect((await write(admin, `/api/admin/products/${psu}/stock`, { delta: -1, reason: '聚合缺货验收' })).status()).toBe(200)
      await route.continue()
    })
    await cart.getByRole('button', { name: '结算订单', exact: true }).click()
    const quote = page.getByRole('dialog', { name: '创建订单' })
    await expect(quote.getByRole('alert')).toContainText('选中项缺货')
    await page.unroute('**/api/orders')
    await expect(quote.getByRole('alert')).toContainText('选中项缺货')
    const retained = (await (await page.request.get('/api/cart')).json()).data
    expect(retained.items).toHaveLength(1)
    expect(retained.configurations).toHaveLength(2)
    expect((await (await admin.get(`/api/admin/products/${psu}`)).json()).data.reservedStock).toBe(0)
    expect((await write(admin, `/api/admin/products/${psu}/stock`, { delta: 1, reason: '恢复混合成交库存' })).status()).toBe(200)
    await quote.getByRole('button', { name: '确认并更新报价' }).click()
    await quote.getByRole('button', { name: '确认并更新报价' }).click()
    await expect(quote).toContainText('所选商品的价格、库存与配件搭配已确认')
    const forged = await write(page.request, '/api/orders', { revision: original.revision, itemIds: [],
      configurationIds: [original.configurations[0].id], quoteToken: '0'.repeat(64), requestKey: `split-${fixture}`,
      configurationItems: [selections[0]] })
    expect(forged.status()).toBe(400)
    // A refused server response preserves the cart; the exact request can safely be retried.
    await page.route('**/api/orders', route => route.fulfill({ status: 503, contentType: 'application/json',
      body: JSON.stringify({ code: 'CART_UNAVAILABLE', message: '数据库暂不可用' }) }))
    await quote.getByRole('button', { name: '创建订单', exact: true }).click()
    await expect(quote).toContainText('下单结果暂未同步')
    expect((await (await page.request.get('/api/cart')).json()).data.configurations).toHaveLength(2)
    await page.unroute('**/api/orders')
    // Commit once but return a malformed grouped response. Never display it as a partial success.
    let committed: { orderNumber: string; total: string; configurations: { id: number }[] } | undefined
    await page.route('**/api/orders', async route => {
      const response = await route.fetch()
      expect(response.status()).toBe(200)
      const body = await response.json()
      committed = body.data
      body.data.configurations = []
      await route.fulfill({ response, json: body })
    })
    await quote.getByRole('button', { name: '重试确认上次下单', exact: true }).click()
    await expect(quote).toContainText('下单结果暂未同步')
    await page.unroute('**/api/orders')
    await quote.getByRole('button', { name: '重试确认上次下单', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`#order/${committed!.orderNumber}$`))
    const result = page.getByRole('main', { name: '订单详情' })
    await expect(result.getByLabel('订单总额')).toHaveText('¥79,955.50')
    await expect(result.getByRole('region', { name: '单品商品', exact: true }).locator('tbody tr')).toHaveCount(1)
    const groups = result.getByRole('region', { name: '整套装机方案', exact: true })
    await expect(groups).toHaveCount(2)
    for (let index = 0; index < 2; index++) await expect(groups.nth(index).locator('tbody tr')).toHaveCount(8)
    const stock = (await (await admin.get(`/api/admin/products/${psu}`)).json()).data
    expect(stock.reservedStock).toBe(101)
    expect(stock.product.stock).toBe(0)
    const remaining = (await (await page.request.get('/api/cart')).json()).data
    expect(remaining.items).toHaveLength(0)
    expect(remaining.configurations).toHaveLength(0)
    const snapshot = (await (await page.request.get(`/api/orders/${committed!.orderNumber}`)).json()).data
    expect((await write(admin, `/api/admin/products/${psu}/price`, { revision: stock.product.revision,
      price: '999.99', reason: '验证历史快照稳定' })).status()).toBe(200)
    const updated = (await (await admin.get(`/api/admin/products/${psu}`)).json()).data.product
    expect((await write(admin, `/api/admin/products/${psu}/status`, { revision: updated.revision, status: 'OFF_SALE' })).status()).toBe(200)
    await page.reload()
    await expect(result.getByLabel('订单总额')).toHaveText('¥79,955.50')
    expect((await (await page.request.get(`/api/orders/${committed!.orderNumber}`)).json()).data).toEqual(snapshot)
    await page.screenshot({ path: 'test-results/task17-mixed-order.png', fullPage: true, animations: 'disabled' })

    await result.getByRole('button', { name: '模拟支付', exact: true }).click()
    const payment = page.getByRole('dialog', { name: '确认模拟支付' })
    await payment.getByRole('button', { name: '确认模拟支付', exact: true }).click()
    await expect(result).toContainText('已支付')

    const ordersPage = await browser.newPage({ baseURL, viewport: page.viewportSize() })
    try {
      await ordersPage.goto('/#login')
      const adminLogin = ordersPage.getByRole('dialog', { name: '登录装机猫' })
      await adminLogin.getByLabel('用户名', { exact: true }).fill(process.env.BROWSER_ADMIN_USERNAME!)
      await adminLogin.getByLabel('密码', { exact: true }).fill(process.env.BROWSER_ADMIN_PASSWORD!)
      await adminLogin.getByRole('button', { name: '登录', exact: true }).click()
      const administration = ordersPage.getByRole('dialog', { name: '管理后台' })
      await administration.getByRole('navigation').getByRole('button', { name: '订单管理' }).click()
      await administration.getByLabel('查询订单号').fill(committed!.orderNumber)
      await administration.getByRole('button', { name: '查询', exact: true }).click()
      const orderRow = administration.getByRole('row').filter({ hasText: committed!.orderNumber })
      await orderRow.getByRole('button', { name: '查看订单' }).click()
      await expect(administration.getByLabel('订单成交总额')).toHaveText('¥79,955.50')
      await administration.getByRole('button', { name: '完成交易', exact: true }).click()
      await administration.getByRole('button', { name: '确认完成', exact: true }).click()
      await expect(administration.getByRole('status')).toContainText('交易已完成')
    } finally {
      await ordersPage.close()
    }

    await page.reload()
    await expect(result).toContainText('已完成')
    await expect(result.getByLabel('订单总额')).toHaveText('¥79,955.50')
    const completed = (await (await page.request.get(`/api/orders/${committed!.orderNumber}`)).json()).data
    expect(completed.status).toBe('COMPLETED')
    expect(completed.items).toEqual(snapshot.items)
    expect(completed.configurations).toEqual(snapshot.configurations)
    const finalStock = (await (await admin.get(`/api/admin/products/${psu}`)).json()).data
    expect(finalStock.product.stock).toBe(stock.product.stock)
    expect(finalStock.reservedStock).toBe(stock.reservedStock)
  } finally {
    await page.unroute('**/api/orders')
    for (const id of privateIds) {
      const current = (await (await admin.get(`/api/admin/products/${id}`)).json()).data.product
      if (current.status === 'ON_SALE') await write(admin, `/api/admin/products/${id}/status`, { revision: current.revision, status: 'OFF_SALE' })
    }
    await admin.dispose()
  }
})
