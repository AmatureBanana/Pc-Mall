<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElButton, ElEmpty, ElSkeleton } from 'element-plus'
import HardwareIcon from './HardwareIcon.vue'
import OrderActionDialog from './OrderActionDialog.vue'
import { cancellationReasons, orderStates, useCart } from './cart'
import { categoryName, formatPrice } from './catalog'
import { formatDateTime } from './dateTime'
import { signedIn } from './auth'
import { sortHardwareItems } from './diy'

const props = defineProps<{ number: string }>()
const { order, error, loadOrder, paymentBusy, cancellationBusy } = useCart()
const action = ref<'pay' | 'cancel' | null>(null)
watch(() => [props.number, signedIn.value] as const, () => {
  action.value = null
  if (signedIn.value) void loadOrder(props.number)
}, { immediate: true })
const sections = computed(() => order.value ? [
  { id: null, title: '单品商品', amount: null, items: order.value.items.filter(item => item.configurationId === null) },
  ...order.value.configurations.map(group => ({ id: group.id, title: '整套装机方案', amount: group.amount,
    items: sortHardwareItems(order.value!.items.filter(item => item.configurationId === group.id)) })),
].filter(section => section.items.length) : [])
</script>

<template>
  <main class="order-result page-width" aria-label="订单详情">
    <header class="account-section-title">
      <span><HardwareIcon name="orders"/></span>
      <h1>订单详情</h1>
      <p>查看订单状态、商品成交快照与支付信息</p>
      <div class="order-top-links">
        <a href="#orders" class="order-nav-link">返回我的订单</a>
        <a href="#cart" class="order-nav-link">返回购物车</a>
      </div>
    </header>
    <div v-if="!signedIn" class="order-card order-empty">
      <ElEmpty description="请先登录查看本人订单。">
        <a href="#login" class="order-login-link">前往登录</a>
      </ElEmpty>
    </div>
    <template v-else>
      <p v-if="error && !action" role="alert" class="auth-error order-alert">{{ error }}</p>
      <section v-if="order && order.orderNumber === number" class="order-card" aria-label="订单商品明细">
        <header class="order-summary-head">
          <div class="order-status-wrap">
            <span class="order-status-pill" :class="order.status.toLowerCase()">
              <HardwareIcon :name="order.status === 'PENDING_PAYMENT' ? 'clock' : order.status === 'CANCELLED' ? 'alert' : 'check'"/>
              <h2>{{ orderStates[order.status] }}</h2>
            </span>
            <p v-if="order.status === 'PENDING_PAYMENT'" class="order-status-tip">
              已为你预留本单库存，请在截止时间前完成模拟支付，超时订单将自动取消。
            </p>
            <p v-else-if="order.status === 'CANCELLED'" class="order-status-tip">
              订单已取消，如需购买可重新加入购物车。
            </p>
          </div>
          <ElButton class="order-reload-btn" :disabled="paymentBusy || cancellationBusy" @click="loadOrder(number)">
            <HardwareIcon name="reset"/>重新读取订单
          </ElButton>
        </header>

        <dl class="order-meta">
          <div><dt>订单号</dt><dd>{{ order.orderNumber }}</dd></div>
          <div><dt>创建时间</dt><dd>{{ formatDateTime(order.createdAt) }}</dd></div>
          <div><dt>支付截止</dt><dd>{{ formatDateTime(order.paymentDeadline) }}</dd></div>
          <div v-if="order.paidAt"><dt>支付时间</dt><dd>{{ formatDateTime(order.paidAt) }}</dd></div>
          <div v-if="order.cancelledAt"><dt>取消时间</dt><dd>{{ formatDateTime(order.cancelledAt) }}</dd></div>
          <div v-if="order.cancellationReason"><dt>取消原因</dt><dd>{{ cancellationReasons[order.cancellationReason] }}</dd></div>
        </dl>

        <section v-for="section in sections" :key="section.id ?? 'singles'" :aria-label="section.title" class="order-group">
          <div class="order-group-head">
            <h3>{{ section.title }}</h3>
            <p v-if="section.amount" class="order-group-subtotal">整套小计：<strong>¥{{ formatPrice(section.amount) }}</strong></p>
          </div>
          <table class="order-detail-table">
            <thead>
              <tr>
                <th scope="col">商品 / SKU</th>
                <th scope="col">型号 / 类别</th>
                <th scope="col" class="num">单价</th>
                <th scope="col" class="num">数量</th>
                <th scope="col" class="num">小计</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in section.items" :key="item.productId">
                <td><span class="item-name">{{ item.name }}</span><small>{{ item.sku }}</small></td>
                <td>{{ item.model }} / {{ categoryName(item.category) }}</td>
                <td class="num">¥{{ formatPrice(item.price) }}</td>
                <td class="num">{{ item.quantity }}</td>
                <td class="num item-amount">¥{{ formatPrice(item.amount) }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <footer class="order-footer">
          <p class="order-total">订单总额：<strong aria-label="订单总额">¥{{ formatPrice(order.total) }}</strong></p>
          <div v-if="order.status === 'PENDING_PAYMENT'" class="order-footer-actions">
            <ElButton :loading="cancellationBusy" :disabled="paymentBusy" @click="action = 'cancel'">取消订单</ElButton>
            <ElButton type="primary" :loading="paymentBusy" :disabled="cancellationBusy" @click="action = 'pay'">模拟支付</ElButton>
          </div>
        </footer>
      </section>
      <div v-else-if="!error" class="order-card order-loading" role="status">
        <p class="sr-only">正在读取订单…</p>
        <ElSkeleton :rows="6" animated/>
      </div>
      <div v-else class="order-error-actions">
        <ElButton :disabled="paymentBusy || cancellationBusy" @click="loadOrder(number)">重新读取订单</ElButton>
      </div>
    </template>
    <OrderActionDialog :number="number" :action="action" @close="action = null"/>
  </main>
</template>

<style scoped>
.order-result { padding-block: 0 32px; color: #16233d; }
.order-top-links { margin-left: auto; display: flex; align-items: center; gap: 10px; }
.order-nav-link { display: inline-flex; align-items: center; padding: 7px 14px; border: 1px solid #d5e2f7; border-radius: 7px; background: #fff; color: #2b4c7e; font-size: 13px; font-weight: 600; }
.order-nav-link:hover { border-color: #8aafff; color: var(--blue); background: #f3f7ff; }
.order-login-link { color: var(--blue); font-weight: 600; }
.order-alert { margin: 0 0 16px; }
.order-card { padding: 24px; border: 1px solid #e0e8f7; border-radius: 15px; background: #fff; box-shadow: 0 3px 12px #173d760d; }
.order-empty { padding: 48px 24px; }
.order-loading { padding: 32px 24px; }
.order-error-actions { margin-top: 12px; }
.order-summary-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding-bottom: 18px; border-bottom: 1px solid #edf2fa; }
.order-status-wrap { display: flex; flex-direction: column; gap: 8px; }
.order-status-pill { display: inline-flex; align-items: center; gap: 8px; width: fit-content; padding: 6px 14px; border-radius: 999px; font-weight: 700; }
.order-status-pill h2 { margin: 0; font-size: 16px; line-height: 1.3; }
.order-status-pill svg { width: 18px; height: 18px; flex: none; }
.order-status-pill.pending_payment { background: #fff0f2; color: #f02848; }
.order-status-pill.paid { background: #eaf9ed; color: #159745; }
.order-status-pill.completed { background: #eaf1ff; color: #0867ff; }
.order-status-pill.cancelled { background: #edf0f5; color: #6c7a93; }
.order-status-tip { margin: 0; font-size: 13px; color: #566886; line-height: 1.6; }
.order-reload-btn { color: var(--blue); border-color: #8aafff; }
.order-reload-btn svg { width: 16px; height: 16px; margin-right: 6px; }
.order-meta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 24px; margin: 18px 0 22px; padding: 16px 20px; border-radius: 10px; background: #f4f8ff; }
.order-meta dt { font-size: 12px; color: #6c7f9e; margin-bottom: 4px; }
.order-meta dd { margin: 0; font-size: 14px; font-weight: 600; color: #1b3155; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.order-group { margin-bottom: 18px; border: 1px solid #e2eaf8; border-radius: 11px; overflow: hidden; }
.order-group-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 16px; background: #f2f6fe; border-bottom: 1px solid #e6eefb; }
.order-group-head h3 { margin: 0; font-size: 15px; color: #182b4d; }
.order-group-subtotal { margin: 0; font-size: 13px; color: #536582; }
.order-group-subtotal strong { color: #dd1435; font-size: 15px; font-variant-numeric: tabular-nums; }
.order-detail-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.order-detail-table th, .order-detail-table td { padding: 12px 16px; border-bottom: 1px solid #edf2fa; text-align: left; }
.order-detail-table thead th { background: #fafcff; color: #5f7290; font-weight: 600; font-size: 12px; }
.order-detail-table tbody tr:last-child td { border-bottom: 0; }
.order-detail-table .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.item-name { font-weight: 600; color: #152542; }
.order-detail-table small { display: block; margin-top: 3px; color: #6f809d; font-size: 12px; }
.item-amount { font-weight: 700; color: #182b4d; }
.order-footer { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-top: 20px; padding-top: 18px; border-top: 1px solid #edf2fa; }
.order-total { margin: 0; font-size: 14px; color: #4c5e7d; }
.order-total strong { margin-left: 6px; color: #dd1435; font-size: 26px; font-variant-numeric: tabular-nums; }
.order-footer-actions { display: flex; align-items: center; gap: 10px; }
.order-footer-actions .el-button { margin: 0; min-width: 112px; height: 40px; font-weight: 600; }
</style>
