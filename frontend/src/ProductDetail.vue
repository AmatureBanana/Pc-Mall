<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElButton, ElDialog, ElSkeleton } from 'element-plus'
import { formatParameter, formatPrice, imageFallback, loadProduct, motherboardPlatform } from './catalog'
import { formatPerformanceScore } from './performance'
import { useCatalogRequest } from './useCatalogRequest'
import ProductPerformanceTags from './ProductPerformanceTags.vue'
import ParameterHelp from './ParameterHelp.vue'
import { useCart } from './cart'

const props = defineProps<{ id: string; signedIn?: boolean }>()
const emit = defineEmits<{ close: []; signIn: [] }>()
const { data: detail, status, error, retryable, refresh } = useCatalogRequest(
  signal => loadProduct(props.id, signal), '商品详情')
const { add, error: cartError, notice: cartNotice } = useCart()
const adding = ref(false)
const cpuBenchmarks = [
  { code: 'geekbench7SingleCore', label: 'Geekbench 7 单核' },
  { code: 'geekbench7MultiCore', label: 'Geekbench 7 多核' },
]
const cpuScores = computed(() => detail.value?.product.category === 'CPU' ? cpuBenchmarks.map(benchmark => ({
  ...benchmark, parameter: detail.value?.parameters.find(parameter => parameter.code === benchmark.code),
})) : [])
const cpuScoreNotes = computed(() => [...new Set(cpuScores.value.map(benchmark => benchmark.parameter?.note).filter(Boolean))])
const categoryParameters = computed(() => detail.value?.parameters.filter(parameter =>
  !cpuScores.value.some(benchmark => benchmark.code === parameter.code)) ?? [])
const scoreEstimate = computed(() => detail.value?.product.performanceTags.find(tag => tag.kind === 'ESTIMATE'))
watch(() => props.id, refresh, { immediate: true })

async function addToCart() {
  if (!detail.value || adding.value) return
  adding.value = true
  await add(detail.value.product.id, 1)
  adding.value = false
}
</script>

<template>
  <ElDialog :model-value="true" title="商品详情" class="product-detail-dialog" width="min(920px, calc(100vw - 32px))" top="5vh" @update:model-value="emit('close')">
    <div v-if="status === 'loading'" aria-label="正在加载商品详情" aria-busy="true"><ElSkeleton animated :rows="8"/></div>
    <div v-else-if="status === 'error'" class="detail-error" role="alert"><h2>无法查看商品详情</h2><p>{{ error }}</p><ElButton v-if="retryable" type="primary" @click="refresh">重新加载详情</ElButton></div>
    <div v-else-if="detail" class="product-detail">
      <div class="detail-overview">
        <div class="detail-image"><div :data-motherboard-platform="motherboardPlatform(detail.product)"><img :src="detail.product.imageUrl" :alt="`${detail.product.categoryLabel}品类示意图`" @error="imageFallback"/></div></div>
        <div><p class="detail-category">{{ detail.product.categoryLabel }} · {{ detail.product.brand }}</p><h2>{{ detail.product.name }}</h2><p class="detail-description">{{ detail.description }}</p>
          <div class="detail-price"><span class="product-price">¥ {{ formatPrice(detail.product.price) }}</span><span class="stock" :class="{ unavailable: detail.product.stock === 0 }">{{ detail.product.stock === 0 ? '暂时缺货' : `库存 ${detail.product.stock} 件` }}</span></div>
          <div class="detail-cart">
            <ElButton v-if="!signedIn" type="primary" @click="emit('signIn')">登录后加入购物车</ElButton>
            <ElButton v-else type="primary" :loading="adding" :disabled="adding || detail.product.stock === 0" @click="addToCart">
              {{ detail.product.stock === 0 ? '暂时缺货，无法加入购物车' : '加入购物车' }}
            </ElButton>
            <p v-if="cartError" role="alert" class="auth-error">{{ cartError }}</p>
            <p v-else-if="cartNotice" role="status" class="auth-success">{{ cartNotice }}<a href="#cart">查看购物车</a></p>
            <p v-else class="detail-demo-note">可在购物车随时调整购买数量。</p>
          </div>
        </div>
      </div>
      <section class="detail-performance-tags"><h3>性能标签</h3><ProductPerformanceTags :tags="detail.product.performanceTags"/></section>
      <section v-if="detail.performance || cpuScores.length" class="performance-public" aria-label="性能参考">
        <h3>性能参考</h3>
        <template v-if="scoreEstimate">
          <p><strong class="performance-score">{{ scoreEstimate.label }}</strong> · {{ scoreEstimate.note }}</p>
          <div v-if="detail.product.category === 'CPU' || detail.product.category === 'GPU'">
            暂未收录渲染参考分<ParameterHelp code="blender" label="Blender 渲染参考分"/>
          </div>
        </template>
        <template v-else-if="detail.performance">
          <div>
            <strong class="performance-score">
              <template v-if="detail.performance.score === null">{{ detail.product.category === 'CPU' || detail.product.category === 'GPU' ? '暂未收录渲染参考分' : '评分整理中' }}</template>
              <template v-else>{{ detail.performance.performanceScore ? '综合评分' : 'Blender 渲染参考分' }} {{ formatPerformanceScore(detail.performance.score) }} / 100</template>
            </strong>
            <ParameterHelp v-if="detail.product.category === 'CPU' || detail.product.category === 'GPU'" code="blender" label="Blender 渲染参考分"/>
            <span v-if="detail.performance.score !== null"> · {{ detail.performance.note }}</span>
          </div>
          <p v-if="detail.performance.performanceScore">性能子分 {{ formatPerformanceScore(detail.performance.performanceScore) }} / 100（仅比较性能参数）</p>
        </template>
        <dl v-if="cpuScores.length" class="detail-cpu-benchmarks">
          <template v-for="benchmark in cpuScores" :key="benchmark.code">
            <dt>{{ benchmark.label }}<ParameterHelp :code="benchmark.code" :label="benchmark.label"/></dt>
            <dd v-if="benchmark.parameter?.value != null && benchmark.parameter.sourceUrl">
              <strong>{{ formatParameter(benchmark.parameter) }}</strong>
              <a :href="benchmark.parameter.sourceUrl" target="_blank" rel="noopener noreferrer" :aria-label="`${benchmark.label}来源`">来源 ↗</a>
            </dd>
            <dd v-else>暂未收录该型号跑分</dd>
          </template>
        </dl>
      </section>
      <h3>分类参数</h3>
      <table class="parameter-table"><thead><tr><th scope="col">参数</th><th scope="col">数值 / 支持集合</th><th scope="col">资料</th></tr></thead><tbody>
        <tr v-for="parameter in categoryParameters" :key="parameter.code">
          <th scope="row">{{ parameter.label }}<ParameterHelp :code="parameter.code === 'formFactor' ? `${detail.product.category}.formFactor` : parameter.code" :label="parameter.label"/></th>
          <td><span :class="{ 'unverified-value': parameter.value === null }">{{ parameter.code === 'socket' && detail.socketLabel ? detail.socketLabel : formatParameter(parameter) }}</span></td>
          <td><a v-if="parameter.sourceUrl" :href="parameter.sourceUrl" target="_blank" rel="noopener noreferrer" :aria-label="`${parameter.label}的厂商来源`">来源 ↗</a></td>
        </tr>
      </tbody></table>
      <details class="detail-archive">
        <summary>规格档案与数据来源</summary>
        <dl class="detail-identity">
          <dt>商品 ID</dt><dd>{{ detail.product.id }}</dd><dt>销售 SKU</dt><dd>{{ detail.product.sku }}</dd>
          <dt>品牌</dt><dd>{{ detail.product.brand }}</dd><dt>型号</dt><dd>{{ detail.product.model }}</dd>
          <dt>图片地址</dt><dd><a :href="detail.product.imageUrl" target="_blank" rel="noopener noreferrer">{{ detail.product.imageUrl }}</a></dd>
          <dt>型号来源</dt><dd><a :href="detail.product.sourceUrl" target="_blank" rel="noopener noreferrer">型号资料 ↗</a></dd>
          <template v-if="detail.performance"><dt>映射版本</dt><dd>{{ detail.performance.mappingVersion }}</dd></template>
        </dl>
        <p>商品图片为品类示意图。{{ detail.product.priceNote }}</p>
        <ul v-if="cpuScoreNotes.length || categoryParameters.some(parameter => parameter.note)">
          <li v-for="note in cpuScoreNotes" :key="note">{{ note }}</li>
          <template v-for="parameter in categoryParameters" :key="parameter.code"><li v-if="parameter.note">{{ parameter.label }}：{{ parameter.note }}</li></template>
        </ul>
      </details>
    </div>
    <template #footer><ElButton @click="emit('close')">关闭详情</ElButton><ElButton v-if="status === 'ready'" type="primary" @click="refresh">刷新价格与库存</ElButton></template>
  </ElDialog>
</template>

<style scoped>
.detail-cpu-benchmarks { display: grid; grid-template-columns: fit-content(55%) minmax(0, 1fr); gap: 6px 14px; margin: 12px 0 0; }
.detail-cpu-benchmarks dd { margin: 0; }
.detail-cpu-benchmarks a { display: inline-block; margin-left: 8px; font-size: 12px; }
.detail-archive { margin-top: 20px; color: #526884; line-height: 1.7; overflow-wrap: anywhere; }
.detail-archive summary { cursor: pointer; font-weight: 600; }
.detail-archive .detail-identity { margin-block: 12px; }
</style>
