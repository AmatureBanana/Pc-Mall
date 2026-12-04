<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { ElButton, ElDialog, ElEmpty, ElMessage, ElSkeleton } from 'element-plus'
import 'element-plus/es/components/message/style/css'
import HardwareIcon from './HardwareIcon.vue'
import ProductPerformanceTags from './ProductPerformanceTags.vue'
import ScoreDisplay from './ScoreDisplay.vue'
import { categoryTips, performanceScenes, selectionOrder } from './beginnerGuide'
import { formatPrice, formatParameter, imageFallback, loadProduct, loadProducts, motherboardPlatform, type Product } from './catalog'
import { formatDateTime } from './dateTime'
import { describeRestoration, hardwareCategories, hardwareDisplayOrder, hardwareLabels, isDiyAssessment,
  seenSnapshot, type DiyAssessment, type HardwareCategory, type SeenSnapshot } from './diy'
import { useCatalogRequest } from './useCatalogRequest'
import { useProductFilters } from './useProductFilters'
import { useDiyWorkspace } from './useDiyWorkspace'
import { signedIn } from './auth'
import { useCart } from './cart'
import { beginWorkspaceSignIn } from './workspaceSession'
import { takeRecommendation, recommendedWorkspace } from './recommendation'
import { recommendationScenarios, scoringScenarios } from './sceneScoring'

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const emit = defineEmits<{ 'session-expired': [] }>()
const activeCategory = ref<HardwareCategory>('CPU')
const searchInput = ref('')
const keyword = ref('')
const sort = ref('default')
const candidateList = ref<HTMLDivElement | null>(null)
const candidatePanel = ref<HTMLElement | null>(null)
const clearOpen = ref(false)
const transferOpen = ref(false)
const transferring = ref(false)
const transferError = ref('')
const { addConfiguration, error: cartError, editing, cancelEdit, replaceConfiguration } = useCart()
const { workspace, storageWarning, count, select, selectIntegratedGraphics, remove, clear, load,
  memoryQuantity, memorySlots, memoryLimit, setMemoryQuantity,
  quotation, compatibility, restoration, restore, dismissRestoration } = useDiyWorkspace(() => Boolean(editing.value))
watch(workspace, value => { if (editing.value) editing.value.workspace = value }, { flush: 'sync' })
watch(editing, (edit, previous) => {
  transferOpen.value = false
  if (edit) {
    edit.previousWorkspace ??= workspace.value
    load(edit.workspace)
  } else if (previous?.previousWorkspace) load(previous.previousWorkspace)
}, { immediate: true })
const { data: quote, status: quoteStatus, pending: quotePending, error: quoteError, refresh: refreshQuote, invalidate: invalidateQuote } = quotation
const { data: check, status: checkStatus, pending: checkPending, error: checkError, refresh: refreshCheck, invalidate: invalidateCheck } = compatibility
const assessedCoreKey = ref('')
watch(() => props.active, (active, previous) => {
  if (active === previous || restoration.value.phase === 'running') return
  if (!active) {
    assessedCoreKey.value = ''
    invalidateQuote()
    invalidateCheck()
  } else {
    if (!quotePending.value) void refreshQuote()
    if (!checkPending.value) void refreshCheck()
  }
})
const transferBaseline = ref<SeenSnapshot | null>(null)
watch([transferOpen, quote, check], ([open, currentQuote, currentCheck]) => {
  if (!open) transferBaseline.value = null
  else if (!transferBaseline.value && currentQuote?.revision === workspace.value.revision
    && currentCheck?.revision === currentQuote.revision) {
    transferBaseline.value = seenSnapshot(currentQuote.revision, currentQuote.items, currentCheck)
  }
})
const transferChanges = computed(() => transferBaseline.value && quote.value && check.value
  ? describeRestoration(transferBaseline.value, quote.value, check.value) : null)
const hasCoreSelection = computed(() => workspace.value.selections.some(item =>
  item.category === 'CPU' || item.category === 'GPU' || item.category === 'MEMORY' || item.category === 'SSD'))
const quoteUpdating = computed(() => quoteStatus.value === 'loading'
  || (quotePending.value && quote.value?.revision !== workspace.value.revision))
const coreSelectionKey = computed(() => [
  selectedId('CPU') ?? '',
  selectedId('GPU') ?? '',
  workspace.value.integratedGraphicsCpuId ?? '',
  selectedId('MEMORY') ?? '',
  memoryQuantity.value,
  selectedId('SSD') ?? '',
].join(':'))
watch(quote, next => {
  if (next?.revision === workspace.value.revision) assessedCoreKey.value = coreSelectionKey.value
})
const updatingScores = computed(() => hasCoreSelection.value && quoteUpdating.value
  && assessedCoreKey.value !== coreSelectionKey.value)
const assessment = computed<DiyAssessment | null>(previous => {
  if (hasCoreSelection.value && quoteUpdating.value && quote.value !== undefined) return previous ?? null
  const result = quote.value?.assessment
  return quoteStatus.value === 'ready' && quote.value?.revision === workspace.value.revision
    && isDiyAssessment(result) ? result : null
})
const performanceAdvice = computed(() => {
  const result = assessment.value
  if (!result || !result.recommendedScene || result.missingCoreParts.length) return null
  if (workspace.value.integratedGraphicsCpuId) return result.scenes.GAMING.advice ?? result.scenes.CREATION.advice
  const scene = result.recommendedScene === 'BELOW_OFFICE' ? 'OFFICE' : result.recommendedScene
  return result.scenes[scene].advice
})
onMounted(() => {
  const plan = takeRecommendation()
  if (plan) load(recommendedWorkspace(plan))
})
const { data: products, status, error, refresh } = useCatalogRequest(
  signal => loadProducts(signal, activeCategory.value, keyword.value), '候选商品')
const knownProducts = new Map<number, Product>()
watch(products, items => {
  for (const item of items ?? []) knownProducts.set(item.id, item)
})
const displayCategories = hardwareDisplayOrder.map(code => hardwareCategories.find(item => item.code === code)!)
const labels: Record<HardwareCategory, string> = hardwareLabels
const activeLabel = computed(() => labels[activeCategory.value])
const { brand, platform, brands, platforms, capacity, capacities, ratedPower, ratedPowers,
  filteredProducts, selectPlatform } = useProductFilters(products, activeCategory)
const candidates = computed(() => {
  const items = [...filteredProducts.value]
  if (sort.value === 'price-asc') items.sort((a, b) => Number(a.price) - Number(b.price) || a.id - b.id)
  if (sort.value === 'price-desc') items.sort((a, b) => Number(b.price) - Number(a.price) || a.id - b.id)
  return items
})
const selectedId = (category: HardwareCategory) => workspace.value.selections.find(item => item.category === category)?.productId
const quoteItem = (category: HardwareCategory) => {
  const id = selectedId(category)
  return id === undefined ? undefined : quote.value?.items.find(item => item.category === category && item.productId === id)
}
const unitPrices = computed(() => Object.fromEntries(quote.value?.items.flatMap(item =>
  item.product ? [[item.category, item.product.price] as const] : []) ?? []))
const memoryLimitsLoading = computed(() => quoteStatus.value === 'loading' || checkStatus.value === 'loading')
const memoryQuantityTooHigh = computed(() => memoryQuantity.value > memoryLimit.value && !memoryLimitsLoading.value)
const totalUnits = computed(() => workspace.value.selections.length + memoryQuantity.value - 1)
const cpuDetails = useCatalogRequest(async signal => {
  const cpuId = selectedId('CPU')
  return cpuId ? loadProduct(String(cpuId), signal) : null
}, 'CPU 核显参数')
const cpuDetail = cpuDetails.data
const integratedGraphics = computed(() => {
  const detail = cpuDetail.value
  if (!detail || detail.product.id !== selectedId('CPU') || quoteItem('CPU')?.state !== 'VALID') return null
  const capability = detail.parameters.find(item => item.code === 'integratedGraphics')
  return capability?.value === true && /^https?:\/\//.test(capability.sourceUrl) ? detail : null
})
const integratedSelected = computed(() => Boolean(workspace.value.integratedGraphicsCpuId
  && workspace.value.integratedGraphicsCpuId === selectedId('CPU')))
const listedCandidates = computed(() => {
  const items = status.value === 'ready' ? [...candidates.value] : []
  const selected = selectedId(activeCategory.value)
  const selectedIndex = items.findIndex(product => product.id === selected)
  const pinned = selectedIndex < 0 ? [] : items.splice(selectedIndex, 1)
  // A null entry represents the CPU's integrated graphics candidate.
  return activeCategory.value === 'GPU' && integratedGraphics.value
    ? [...pinned, null, ...items] : [...pinned, ...items]
})
const slotSelected = (category: HardwareCategory) => Boolean(selectedId(category) || category === 'GPU' && integratedSelected.value)
const transferCategories = computed(() => displayCategories.filter(({ code }) => slotSelected(code)))
const canTransfer = computed(() => displayCategories.every(({ code }) => slotSelected(code))
  && quoteStatus.value === 'ready' && quote.value?.revision === workspace.value.revision && quote.value.total !== null
  && checkStatus.value === 'ready' && check.value?.revision === workspace.value.revision
  && check.value.complete && check.value.corePassed && !memoryQuantityTooHigh.value
  && !['running', 'error'].includes(restoration.value.phase))
const canClickTransfer = computed(() => canTransfer.value || (displayCategories.every(({ code }) => slotSelected(code))
  && quoteStatus.value === 'ready' && quote.value !== undefined && quote.value.total !== null
  && checkStatus.value === 'ready' && check.value !== undefined && check.value.complete && check.value.corePassed
  && !memoryQuantityTooHigh.value && !['running', 'error'].includes(restoration.value.phase)
  && (quotePending.value || checkPending.value || quote.value.revision !== workspace.value.revision
    || check.value.revision !== workspace.value.revision)))
const integratedParameters = computed(() => integratedGraphics.value?.parameters.filter(item => item.code.startsWith('igpu')) ?? [])
const integratedModel = computed(() => integratedParameters.value.find(item => item.code === 'igpuModel')?.value ?? 'CPU 内置图形处理器')
let lastCpuId: number | null | undefined = null
let lastCpuRevision: number | undefined
watch(() => [selectedId('CPU'), quoteItem('CPU')?.product?.revision] as const, ([cpuId, revision]) => {
  if (cpuId !== lastCpuId) {
    lastCpuId = cpuId
    lastCpuRevision = revision
    void cpuDetails.refresh()
    return
  }
  if (revision === undefined) return
  if (lastCpuRevision !== undefined && revision !== lastCpuRevision) {
    lastCpuRevision = revision
    void cpuDetails.refreshSilently()
    return
  }
  lastCpuRevision = revision
}, { immediate: true })
function selectionName(category: HardwareCategory) {
  if (category === 'GPU' && integratedSelected.value) {
    if (integratedGraphics.value) return '核显 · ' + integratedModel.value
    return cpuDetails.status.value === 'ready' && quoteStatus.value === 'ready' && !quotePending.value
      ? '核显 · 当前不可用' : '核显 · 正在核对规格'
  }
  const id = selectedId(category)
  if (id === undefined) return '尚未选择'
  return quoteItem(category)?.product?.name
    ?? products.value?.find(product => product.id === id)?.name
    ?? knownProducts.get(id)?.name
    ?? (quoteStatus.value === 'loading' || quotePending.value ? '正在查看已选配件' : '已选配件详情暂不可用')
}
const ruleLabels: Record<string, string> = {
  C01: 'CPU 与主板插槽', C02: '内存代际与条数', C03: 'CPU 与散热器插槽',
  C04: '主板板型与机箱', C05: 'SSD 规格、接口与协议',
  C06: '独显与主板安装接口', C08: '电源额定功率',
  C09: '显卡长度与机箱', C10: '散热器高度与机箱',
}
const conflictSolutions: Record<string, string> = {
  C01: 'CPU 和主板的接口不同。换一颗同接口的 CPU，或换一块支持这颗 CPU 的主板。',
  C02: '换成主板支持的内存类型，并把内存根数调到可用插槽数以内。',
  C03: '换一款扣具支持当前 CPU 插槽的散热器。',
  C04: '换一个能装下当前板型的机箱，或选一块能装进这个机箱的主板。',
  C05: '选一块与主板同一个插槽的尺寸、接口和协议都匹配的硬盘，或换一块支持这款硬盘的主板。',
  C06: '选一张接口匹配的独立显卡，或换一块有对应插槽的主板。',
  C08: '建议换一个额定功率更高的电源。最低需求已在整机估算功耗上预留 15%。',
  C09: '换一张更短的显卡，或选一个能装下当前显卡的机箱。',
  C10: '换一款更矮的散热器，或选一个能装下当前散热器的机箱。',
}
async function jumpToCategory(category: HardwareCategory) {
  activeCategory.value = category
  await nextTick()
  candidatePanel.value?.focus({ preventScroll: true })
  candidatePanel.value?.scrollIntoView({ block: 'start' })
}
const extensionChecks = ['主板 BIOS 版本', '内存兼容列表和超频设置', '电源线材与接头', '实机散热表现', '机箱走线和额外占位', '主板插槽或通道共享']
const conflicts = computed(() => check.value?.checks.filter(item => item.state === 'FAIL') ?? [])
const categoryCompatibility = ref<Partial<Record<HardwareCategory, 'conflict' | 'unknown'>>>({})
watch(check, result => {
  if (!result || result.revision !== workspace.value.revision) return
  const next: typeof categoryCompatibility.value = {}
  for (const rule of result.checks) {
    if (rule.state !== 'FAIL' && rule.state !== 'UNKNOWN') continue
    for (const category of rule.categories) {
      if (rule.state === 'FAIL') next[category] = 'conflict'
      else if (!next[category]) next[category] = 'unknown'
    }
  }
  categoryCompatibility.value = next
})
const categoryCompatibilityLabels = { conflict: '冲突', unknown: '待核实' }
function categoryCompatibilityLabel(category: HardwareCategory) {
  const state = categoryCompatibility.value[category]
  return state && slotSelected(category) ? categoryCompatibilityLabels[state] : undefined
}
const checkedTime = computed(() => check.value ? formatDateTime(check.value.checkedAt) : '')
const storyState = computed(() => {
  if (checkStatus.value === 'loading') return '正在检测'
  if (checkStatus.value === 'error') return '检测暂不可用'
  return { CORE_PASSED: '核心检测通过', INCOMPATIBLE: '发现冲突', INCOMPLETE: '尚未选齐',
    UNVERIFIED: '存在未知参数', ERROR: '检测暂不可用' }[check.value?.status ?? 'ERROR']
})
const checkTone = computed(() => {
  if (checkStatus.value !== 'ready') return 'pending'
  return { CORE_PASSED: 'pass', INCOMPATIBLE: 'fail', INCOMPLETE: 'pending', UNVERIFIED: 'unknown', ERROR: 'pending' }[check.value?.status ?? 'ERROR']
})
const suggestions = computed(() => {
  const invalid = quote.value?.items.find(item => item.state !== 'VALID')
  if (invalid) return [invalid.message, '在左侧替换或移除失效配件，重新获取参考报价。']
  const result: string[] = []
  if (!selectedId('MOTHERBOARD')) result.push(selectedId('CPU')
    ? '优先选择与 CPU 插槽匹配的主板。'
    : '可以从 CPU 或主板开始，按自己的顺序选择配件。')
  if (checkTone.value === 'unknown') result.unshift('先核实标记为“未知”的参数，再确认配件搭配。')
  if (!result.length) result.push(checkStatus.value === 'ready'
    ? check.value?.corePassed ? '这套配置已通过全部核心硬件兼容检测。' : '补齐配件并确认缺少的规格后，可以再检查一次。'
    : '请先完成兼容检测，再确认这些配件的搭配；当前配置仍可继续编辑。')
  return result.slice(0, 3)
})
function search() {
  const next = searchInput.value.trim()
  if (keyword.value === next) void refresh()
  else keyword.value = next
}
function resetFilters() {
  searchInput.value = keyword.value = brand.value = platform.value = capacity.value = ''
  ratedPower.value = null
  void refresh()
}
function clearConfiguration() {
  clear()
  clearOpen.value = false
  activeCategory.value = 'CPU'
  sort.value = 'default'
  resetFilters()
}
async function openTransfer() {
  if (!canClickTransfer.value || transferring.value) return
  if (!canTransfer.value) {
    transferError.value = ''
    transferring.value = true
    try {
      await Promise.allSettled([refreshQuote(), refreshCheck()])
    } finally { transferring.value = false }
    if (!canTransfer.value) return
  }
  if (!editing.value) {
    void transferConfiguration()
    return
  }
  cartError.value = ''
  transferOpen.value = true
}
async function transferConfiguration() {
  if (!canTransfer.value || transferring.value || editing.value) return
  transferError.value = ''
  if (!signedIn.value) {
    beginWorkspaceSignIn(true, { resumeCart: true })
    window.location.hash = 'login'
    return
  }
  const submitted = workspace.value
  const route = window.location.hash
  transferring.value = true
  try {
    const result = await addConfiguration(submitted)
    if (result === 'added') {
      if (workspace.value === submitted) clearConfiguration()
      if (window.location.hash === route) window.location.hash = 'cart'
      ElMessage.success('装机方案已加入购物车')
    } else if (result === 'sign-in') {
      emit('session-expired')
      transferError.value = '登录已过期，请重新登录后继续操作。'
    } else {
      transferError.value = cartError.value
      if (result === 'revalidate') {
        void refreshQuote()
        void refreshCheck()
      }
    }
  } finally { transferring.value = false }
}
async function saveConfigurationEdit() {
  if (!canTransfer.value || transferring.value || !editing.value) return
  transferring.value = true
  try {
    if (await replaceConfiguration(workspace.value)) {
      transferOpen.value = false
      ElMessage.success('购物车里的装机方案已更新')
    }
  } finally { transferring.value = false }
}
const restoredSummary = computed(() => {
  if (restoration.value.phase !== 'ready') return null
  const detail = restoration.value.restoration
  return {
    restored: restoration.value.restored,
    changes: detail.changes,
    catalogChanged: detail.catalogChanged,
  }
})
// The candidate list is a catalog read like the quote; a restoration must not leave it showing pre-login data.
watch(restoration, state => {
  if (state.phase !== 'ready') return
  void refresh()
  if (state.resumeCart && window.location.hash === '#diy') void transferConfiguration()
})
watch(activeCategory, () => {
  searchInput.value = keyword.value = brand.value = platform.value = capacity.value = ''
  ratedPower.value = null
  sort.value = 'default'
  candidateList.value?.scrollTo({ top: 0 })
  void refresh()
})
watch(keyword, () => { brand.value = ''; void refresh() })
onMounted(() => { void refresh() })
</script>

<template>
  <main class="diy-workspace page-width">
    <div class="diy-heading">
      <HardwareIcon name="monitor"/><h1>DIY 电脑装机</h1><p>自由选择八类硬件，搭建你的专属电脑配置</p>
    </div>
    <p v-if="storageWarning" class="diy-warning" role="alert">{{ storageWarning }}</p>
    <section v-if="restoration.phase !== 'idle'" class="diy-restoration" :class="'restoration-' + restoration.phase"
      role="region" aria-label="登录恢复" aria-live="polite">
      <div class="restoration-head">
        <h2><HardwareIcon name="check"/>登录恢复</h2>
        <button v-if="restoration.phase === 'ready'" aria-label="关闭登录恢复摘要" @click="dismissRestoration">×</button>
      </div>
      <p v-if="restoration.phase === 'running'" class="restoration-note">正在为你同步刚才的配置与最新价格…</p>
      <template v-else-if="restoration.phase === 'ready' && restoredSummary">
        <p class="restoration-note">已为你找回登录前的 {{ restoredSummary.restored }} 项配件，价格与库存均为最新状态。</p>
        <ul v-if="restoredSummary.changes.length" class="restoration-changes" aria-label="登录恢复发现的商品变化">
          <li v-for="change in restoredSummary.changes" :key="change.category + change.kind">{{ change.message }}</li>
        </ul>
        <p v-if="restoredSummary.catalogChanged" class="restoration-change">部分配件资料刚有更新，已为你重新完成兼容检测。</p>
        <p v-if="restoredSummary.changes.length" class="restoration-note">
          你可以在配件列表中替换或移除受影响的配件。</p>
      </template>
      <template v-else-if="restoration.phase === 'superseded'">
        <p class="restoration-note">已按你最新的修改更新配置。</p>
      </template>
      <p v-else-if="restoration.phase === 'error'" class="diy-warning" role="alert">{{ restoration.error }}
        <button @click="restore()">重试同步配置</button></p>
    </section>
    <div class="diy-columns">
      <section class="diy-configuration-region" aria-label="当前配置">
        <section class="diy-panel diy-categories">
          <div class="diy-panel-heading"><h2>硬件分类</h2><p>{{ selectionOrder }}</p></div>
          <nav aria-label="DIY 硬件分类" class="diy-category-list">
            <div v-for="category in displayCategories" :key="category.code" class="diy-category"
              :class="{ active: activeCategory === category.code, chosen: slotSelected(category.code), invalid: quoteItem(category.code) && quoteItem(category.code)!.state !== 'VALID' }"
              :data-compatibility="slotSelected(category.code) ? categoryCompatibility[category.code] : undefined"
              role="group" :aria-label="category.label + '配置'">
              <button class="diy-category-button" :aria-pressed="activeCategory === category.code"
                :aria-label="(category.code === 'GPU' ? '显卡' : category.label) + ' ' + selectionName(category.code)"
                :aria-description="categoryCompatibilityLabel(category.code)"
                @click="activeCategory = category.code">
                <HardwareIcon :name="category.icon"/>
                <span class="category-copy"><strong>{{ labels[category.code] }}</strong><small :title="selectionName(category.code)">{{ selectionName(category.code) }}</small></span>
                <span v-if="categoryCompatibilityLabel(category.code)" class="selection-state compatibility-state">{{ categoryCompatibilityLabel(category.code) }}</span>
                <span v-else class="selection-state"><span>{{ slotSelected(category.code) ? '✓' : '○' }}</span>{{ slotSelected(category.code) ? '已选择' : '未选择' }}</span>
              </button>
              <div v-if="slotSelected(category.code)" class="category-controls">
                <a v-if="quoteItem(category.code)?.product" :href="'#diy/product/' + selectedId(category.code)" :aria-label="quoteItem(category.code)!.product!.name">型号与详情 ↗</a>
                <span v-if="category.code === 'GPU' && integratedSelected" class="slot-price">¥0.00</span>
                <span v-if="quoteItem(category.code)?.amount" class="slot-price">¥{{ formatPrice(quoteItem(category.code)!.amount!) }}</span>
                <button :aria-label="'替换 ' + (category.code === 'GPU' ? '显卡' : category.label)" title="替换配件" @click="activeCategory = category.code"><HardwareIcon name="replace"/></button>
                <button :aria-label="'移除 ' + (category.code === 'GPU' ? '显卡' : category.label)" title="移除配件" @click="remove(category.code)"><HardwareIcon name="trash"/></button>
              </div>
              <div v-if="category.code === 'MEMORY' && slotSelected('MEMORY')" class="memory-quantity">
                <span>已选 {{ memoryQuantity }} 根</span>
                <small v-if="memoryLimitsLoading">正在核对插槽和库存…</small>
                <small v-else-if="memorySlots === null">选定主板后可增加根数。</small>
                <small v-else>主板 {{ memorySlots }} 槽 · 当前最多 {{ memoryLimit }} 根</small>
              </div>
              <small v-if="category.code === 'MEMORY' && memoryQuantityTooHigh" class="slot-problem">
                当前选择 {{ memoryQuantity }} 根，请调低数量或更换主板。
              </small>
              <small v-if="quoteItem(category.code) && quoteItem(category.code)!.state !== 'VALID'" class="slot-problem">{{ quoteItem(category.code)!.message }}</small>
            </div>
          </nav>
        </section>

        <section class="diy-panel diy-configuration" aria-label="配置总览">
          <div class="diy-panel-heading"><h2>配置总览</h2></div>
          <div class="diy-configuration-body">
            <div class="diy-total" aria-live="polite">
              <div><strong>当前参考总价：</strong><b v-if="quoteStatus === 'ready' && quote?.total !== null" aria-label="当前参考总价">¥{{ formatPrice(quote!.total!) }}</b><b v-else class="pending-total" aria-label="当前参考总价">{{ quoteStatus === 'loading' ? '正在核价…' : quoteStatus === 'error' ? '报价暂不可用' : '配置存在问题' }}</b></div>
            </div>
            <p v-if="quoteStatus === 'ready' && quote?.total === null" class="diy-warning" role="alert">部分配件暂时无法购买，请替换或移除。当前可售配件小计 ¥{{ formatPrice(quote.validSubtotal) }}。</p>
            <p v-if="quoteStatus === 'error'" class="diy-warning" role="alert">{{ quoteError }}</p>
            <div class="diy-quote-meta"><span>已选 {{ count }} / 8 件配件</span><button :disabled="quoteStatus === 'loading' || restoration.phase === 'running'" @click="refreshQuote(); refreshCheck()">{{ quoteStatus === 'error' ? '重试参考报价' : '刷新价格与库存' }}</button></div>

            <section class="diy-performance" aria-label="场景适配评分" aria-live="polite" :aria-busy="updatingScores">
              <h3>场景适配评分</h3>
              <template v-if="assessment">
                <div v-for="scene in scoringScenarios" :key="scene" class="diy-scene-score">
                  <ScoreDisplay :label="recommendationScenarios[scene].label + '体验'" :score="assessment.scenes[scene].score" compact bar/>
                  <p class="diy-score-level">{{ assessment.scenes[scene].level }}</p>
                </div>
                <p v-if="updatingScores">正在更新体验分…</p>
                <template v-else>
                  <p v-if="assessment.missingCoreParts.length">已实时计入当前配件，补齐{{ assessment.missingCoreParts.join('、') }}后可查看完整评分</p>
                  <p v-else-if="assessment.recommendedScene" class="diy-performance-scenario">{{ performanceScenes[assessment.recommendedScene] }}</p>
                  <p v-if="performanceAdvice" class="diy-performance-advice">{{ performanceAdvice }}</p>
                  <p v-if="assessment.estimated">部分配件暂缺公开跑分，已结合规格估算参考分</p>
                  <p v-if="checkStatus === 'ready' && conflicts.length" class="diy-performance-conflict">
                    当前配件存在兼容冲突，请先按下方建议调整后再购买
                  </p>
                </template>
              </template>
              <p v-else-if="updatingScores">正在更新体验分…</p>
              <p v-else-if="hasCoreSelection && quoteStatus === 'error'">评分暂不可用，请重试参考报价</p>
              <p v-else>选择 CPU、显卡、内存或硬盘后，这里会实时显示办公 / 游戏 / 创作体验分</p>
            </section>
            <section class="diy-status-note" aria-label="兼容分项诊断" :aria-busy="checkStatus === 'loading'">
              <div class="revision-section-heading"><h3><HardwareIcon name="shield"/>兼容性检查</h3><span :class="'check-' + checkTone"><HardwareIcon :name="checkTone === 'pass' ? 'check' : 'alert'"/>{{ storyState }}</span></div>
              <p v-if="checkStatus === 'loading'" class="diy-check-note">正在检查配件能否搭配使用…</p>
              <p v-else-if="checkStatus === 'error'" class="diy-warning" role="alert">{{ checkError }}<button :disabled="restoration.phase === 'running'" @click="refreshCheck">重试兼容检测</button></p>
              <template v-else-if="check">
                <ul v-if="conflicts.length" class="diy-conflicts" aria-label="兼容冲突">
                  <li v-for="item in conflicts" :key="item.rule">
                    <span class="conflict-dot" aria-hidden="true"></span>
                    <strong>{{ ruleLabels[item.rule] ?? '配件兼容冲突' }}</strong>
                  </li>
                </ul>
              </template>
            </section>

            <section class="diy-suggestions" aria-label="配置建议">
              <div class="revision-section-heading"><h3><HardwareIcon name="bulb"/>配置建议</h3></div>
              <ul v-if="conflicts.length" class="conflict-advice" aria-label="冲突原因与解决建议">
                <li v-for="item in conflicts" :key="item.rule">
                  <strong>{{ ruleLabels[item.rule] ?? '配件兼容冲突' }}</strong>
                  <p><span>原因：</span>{{ item.message }}</p>
                  <p><span>建议：</span>{{ conflictSolutions[item.rule] ?? '替换相关配件，核实参数后重新检测。' }}</p>
                  <div class="conflict-actions"><ElButton v-for="category in item.categories" :key="category" size="small" plain
                    @click="jumpToCategory(category)">去换{{ category === 'COOLER' ? '散热器' : category === 'GPU' ? '显卡' : labels[category] }}</ElButton></div>
                </li>
              </ul>
              <ul v-else><li v-for="suggestion in suggestions" :key="suggestion">{{ suggestion }}</li></ul>
              <ul v-if="check?.checks.some(item => item.state === 'UNKNOWN')" aria-label="待核实参数"><li v-for="item in check.checks.filter(item => item.state === 'UNKNOWN')" :key="item.rule">{{ ruleLabels[item.rule] }}：{{ item.message }}</li></ul>
              <details v-if="check" class="verification-note" aria-label="检测详情">
                <summary>检测详情</summary>
                <p>修订 {{ check.revision }} · 规则 {{ check.ruleVersion }}<br/>参数版本 {{ check.catalogVersion.slice(0, 12) }} · {{ checkedTime }}（北京时间）</p>
                <p>核心检测覆盖配件的常规搭配。装机前请另行确认以下项目。</p>
                <ul><li v-for="extension in extensionChecks" :key="extension">{{ extension }}</li></ul>
              </details>
            </section>
            <div class="diy-actions">
              <p v-if="!editing && transferError" class="auth-error" role="alert">{{ transferError }}</p>
              <p v-if="!editing && !storageWarning" class="diy-save-note" role="status">已自动暂存在当前页面，刷新后可继续编辑。</p>
              <div><ElButton v-if="editing" :disabled="transferring" @click="cancelEdit">取消整组编辑</ElButton><ElButton v-else :disabled="!count || transferring" aria-label="清空配置" @click="clearOpen = true"><HardwareIcon name="reset"/>重置配置</ElButton><ElButton type="primary" :disabled="!canClickTransfer || transferring" :loading="transferring" @click="openTransfer"><HardwareIcon name="layers"/>{{ editing ? '保存整组修改' : '转入购物车' }}</ElButton></div>
            </div>
          </div>
        </section>
      </section>

      <section ref="candidatePanel" tabindex="-1" class="diy-panel diy-candidates" aria-label="候选商品" :aria-busy="status === 'loading'">
        <div class="diy-panel-heading"><div class="diy-title-row"><h2>候选商品（{{ activeLabel }}）</h2><span class="candidate-count">{{ status === 'ready' ? '共 ' + (candidates.length + (activeCategory === 'GPU' && integratedGraphics ? 1 : 0)) + ' 件' : '加载中' }}</span></div></div>
        <details class="diy-category-tip" open><summary>{{ activeLabel }}选购贴士</summary><p>{{ categoryTips[activeCategory] }}</p></details>
        <div class="diy-filters">
          <div v-if="platforms.length" class="product-filter-options" role="group" aria-label="平台">
            <span>平台：</span>
            <button :aria-pressed="!platform" @click="selectPlatform('')">全部</button>
            <button v-for="item in platforms" :key="item" :aria-pressed="platform === item"
              @click="selectPlatform(item)">{{ item }}</button>
          </div>
          <div class="product-filter-options" role="group" aria-label="品牌"><span>品牌：</span><button :aria-pressed="!brand" @click="brand = ''">全部</button><button v-for="item in brands" :key="item" :aria-pressed="brand === item" @click="brand = item">{{ item }}</button></div>
          <div v-if="capacities.length" class="product-filter-options" role="group" aria-label="容量">
            <span>容量：</span>
            <button :aria-pressed="!capacity" @click="capacity = ''">全部</button>
            <button v-for="item in capacities" :key="item" :aria-pressed="capacity === item" @click="capacity = item">{{ item }}</button>
          </div>
          <div v-if="ratedPowers.length" class="product-filter-options" role="group" aria-label="额定功率">
            <span>额定功率：</span>
            <button :aria-pressed="ratedPower === null" @click="ratedPower = null">全部</button>
            <button v-for="watts in ratedPowers" :key="watts" :aria-pressed="ratedPower === watts" @click="ratedPower = watts">{{ watts }}W</button>
          </div>
          <div class="diy-search-row"><label>排序：<select v-model="sort" aria-label="候选商品排序"><option value="default">综合排序</option><option value="price-asc">价格从低到高</option><option value="price-desc">价格从高到低</option></select></label><form class="product-list-search" @submit.prevent="search"><HardwareIcon name="search"/><input v-model="searchInput" aria-label="搜索当前类别商品" placeholder="在当前类别中搜索型号或参数" maxlength="100"/><button type="submit" aria-label="搜索候选商品">搜索</button></form></div>
        </div>
        <div ref="candidateList" class="diy-candidate-list">
          <p v-if="activeCategory === 'GPU' && integratedSelected && !integratedGraphics && cpuDetails.status.value === 'ready' && quoteStatus === 'ready'" class="diy-warning" role="alert">当前 CPU 核显不可用，请移除核显选择或更换 CPU / 独立显卡。</p>
          <p v-if="activeCategory === 'GPU' && selectedId('CPU') && cpuDetails.status.value === 'error'" class="diy-warning" role="alert">{{ cpuDetails.error.value }}<button @click="cpuDetails.refresh">重试核显参数</button></p>
          <template v-for="product in listedCandidates" :key="product?.id ?? 'integrated'">
            <article v-if="!product && integratedGraphics" class="diy-product diy-integrated" :class="{ selected: integratedSelected }" aria-label="CPU 核显候选">
              <div class="diy-product-image"><div class="igpu-logo" :class="{ amd: integratedGraphics.product.brand === 'AMD' }"><strong>{{ integratedGraphics.product.brand }}</strong><small>{{ integratedGraphics.product.brand === 'AMD' ? 'Radeon' : 'UHD' }}<br/>Graphics</small></div></div>
              <div class="diy-product-copy"><h3>核显（使用 CPU 自带）</h3><p>{{ integratedGraphics.product.name }} · {{ integratedModel }}</p>
                <div class="igpu-tags"><span>集成显卡</span><span>共享系统内存</span><span>适合日常办公 / 影音</span></div>
                <details class="igpu-specs"><summary>核显规格与支持能力 ›</summary>
                  <dl><template v-for="parameter in integratedParameters" :key="parameter.code"><dt>{{ parameter.label }}</dt><dd>{{ formatParameter(parameter) }} <a :href="parameter.sourceUrl" target="_blank" rel="noopener noreferrer">来源 ↗</a></dd></template></dl>
                  <p>使用 CPU 自带的图形核心可以省下独立显卡的预算。请确认主板提供与显示器匹配的 HDMI 或 DP 接口，并将显示器接到主板上。</p>
                </details>
              </div>
              <div class="diy-product-price"><strong>¥0.00</strong><small>可用（随 CPU 提供）</small></div>
              <ElButton :type="integratedSelected ? 'success' : 'primary'" :plain="!integratedSelected" :disabled="integratedSelected" :aria-label="integratedSelected ? '已选择 CPU 核显' : '选择 CPU 核显'" @click="selectIntegratedGraphics(integratedGraphics.product.id)">{{ integratedSelected ? '✓ 已选择' : '＋ 选择' }}</ElButton>
            </article>
            <article v-else-if="product" class="diy-product" :class="{ selected: selectedId(product.category) === product.id }">
              <a :href="'#diy/product/' + product.id" class="diy-product-image" :data-motherboard-platform="motherboardPlatform(product)" tabindex="-1" aria-hidden="true"><img :src="product.imageUrl" :alt="product.categoryLabel + '品类示意图'" @error="imageFallback"/></a>
              <div class="diy-product-copy"><h3><a :href="'#diy/product/' + product.id">{{ product.name }}</a></h3><p>{{ product.summary }}</p><ProductPerformanceTags :tags="product.performanceTags" compact/><a :href="'#diy/product/' + product.id" class="diy-spec-link">型号与完整参数 ›</a></div>
              <div class="diy-product-price"><strong>¥{{ formatPrice(product.price) }}</strong><small :class="{ unavailable: !product.stock }">{{ product.stock ? '库存 ' + product.stock + ' 件' : '暂时缺货' }}</small></div>
              <div v-if="product.category === 'MEMORY' && selectedId('MEMORY') === product.id"
                class="memory-stepper" role="group" aria-label="内存数量">
                <button type="button" aria-label="减少内存数量" :disabled="memoryQuantity <= 1"
                  @click="setMemoryQuantity(memoryQuantity - 1)">−</button>
                <output aria-label="当前内存根数">{{ memoryQuantity }}</output>
                <button type="button" aria-label="增加内存数量" :disabled="memoryQuantity >= memoryLimit"
                  @click="setMemoryQuantity(memoryQuantity + 1)">+</button>
              </div>
              <ElButton v-else :type="selectedId(product.category) === product.id ? 'success' : 'primary'" :plain="selectedId(product.category) !== product.id"
                :disabled="product.stock === 0 || selectedId(product.category) === product.id" :aria-label="(selectedId(product.category) === product.id ? '已选择' : '选择') + ' ' + product.name" @click="select(product)">
                {{ selectedId(product.category) === product.id ? '✓ 已选择' : '＋ 选择' }}
              </ElButton>
            </article>
          </template>
          <ElSkeleton v-if="status === 'loading'" animated :rows="8"/>
          <div v-else-if="status === 'error'" class="diy-empty" role="alert"><HardwareIcon name="alert"/><h3>候选商品加载失败</h3><p>{{ error }}</p><ElButton type="primary" @click="refresh">重新加载候选商品</ElButton></div>
          <ElEmpty v-else-if="!listedCandidates.length" description="没有找到符合条件的商品"><ElButton @click="resetFilters">清除候选筛选</ElButton></ElEmpty>
        </div>
      </section>
    </div>
    <ElDialog v-model="clearOpen" title="清空当前配置？" width="420px" align-center :close-on-click-modal="false"><p>将移除本标签页的全部已选硬件。取消可继续编辑。</p><template #footer><ElButton @click="clearOpen = false">取消</ElButton><ElButton type="danger" @click="clearConfiguration">确认清空</ElButton></template></ElDialog>
    <ElDialog v-model="transferOpen" title="保存整组修改" width="min(720px, calc(100vw - 32px))" align-center
      :close-on-click-modal="false" :show-close="!transferring" :close-on-press-escape="!transferring">
      <p class="transfer-intro">请核对修改后的配件清单，确认后将更新购物车里的这套配置。</p>
      <section class="transfer-preview" aria-label="待加入的装机方案">
        <strong>当前装机方案</strong><span> · {{ totalUnits }} 件配件</span>
        <ul><li v-for="category in transferCategories" :key="category.code">
          {{ labels[category.code] }} · {{ selectionName(category.code) }}
          <span v-if="category.code === 'MEMORY'"> ×{{ memoryQuantity }} 根</span>
          <span v-if="unitPrices[category.code]"> · 单价 ¥{{ formatPrice(unitPrices[category.code]!) }}</span>
        </li></ul>
      </section>
      <dl class="transfer-total"><div><dt>参考总价</dt><dd>{{ quote?.total != null && quote.revision === workspace.revision && quoteStatus === 'ready' ? '¥' + formatPrice(quote.total) : '待核价' }}</dd></div></dl>
      <p class="transfer-intro">加入购物车时会再次确认最新价格、库存与配件搭配。</p>
      <p v-if="workspace.origin && (restoredSummary?.changes.length || restoredSummary?.catalogChanged)"
        class="diy-warning" role="status">推荐后商品数据或配置已变化，请核对当前报价和兼容检测。</p>
      <ul v-if="workspace.origin && restoredSummary?.changes.length" class="restoration-changes" aria-label="登录后发现的商品变化">
        <li v-for="change in restoredSummary.changes" :key="change.category + change.kind">{{ change.message }}</li>
      </ul>
      <ul v-if="transferChanges?.changes.length" class="restoration-changes" aria-label="核对期间的商品变化">
        <li v-for="change in transferChanges.changes" :key="change.category + change.kind">{{ change.message }}</li>
      </ul>
      <p v-if="transferChanges?.catalogChanged" class="diy-warning" role="status">核对期间商品参数或上架状态已变化，已重新执行兼容检测。</p>
      <p v-if="cartError" class="auth-error" role="alert">{{ cartError }}</p>
      <p v-else-if="quoteStatus === 'loading' || checkStatus === 'loading'" class="transfer-intro" role="status">正在重验当前方案…</p>
      <p v-else-if="quoteStatus === 'error' || checkStatus === 'error'" class="auth-error" role="alert">{{ quoteError || checkError }}</p>
      <p v-else-if="quote?.total === null" class="auth-error" role="alert">{{ quote.items.find(item => item.state !== 'VALID')?.message }}</p>
      <p v-else-if="!check?.corePassed" class="auth-error" role="alert">{{ storyState }}，请返回 DIY 查看兼容分项诊断。</p>
      <p v-else-if="memoryQuantityTooHigh" class="auth-error" role="alert">请调低内存数量或更换主板后再转入购物车。</p>
      <template #footer><ElButton :disabled="transferring" @click="transferOpen = false">取消</ElButton><ElButton type="primary" :loading="transferring" :disabled="!canTransfer" @click="saveConfigurationEdit">确定</ElButton></template>
    </ElDialog>
  </main>
</template>

<style scoped>
.transfer-intro { margin: 0 0 14px; color: #657e9f; line-height: 1.6; }
.transfer-preview, .transfer-total { padding: 15px 18px; background: #f1f5fb; border-radius: 10px; color: #234268; }
.transfer-preview { border: 1px solid #dbe6f8; }
.transfer-preview ul { margin: 10px 0 0; padding-left: 20px; color: #526077; line-height: 1.85; }
.transfer-total { margin: 14px 0; }
.transfer-total dt { color: #657e9f; }
.transfer-total dd { margin: 5px 0 0; font-size: 20px; font-weight: 750; }
.diy-workspace { color: #101a35; padding-bottom: 26px; }
.diy-heading { display: flex; align-items: center; gap: 18px; min-height: 78px; }
.diy-heading > svg { width: 38px; height: 38px; color: var(--blue); flex-shrink: 0; }
.diy-heading h1 { font-size: 27px; margin: 0; color: #080f2c; white-space: nowrap; }
.diy-heading > p { border-left: 1px solid #dce4ef; padding-left: 18px; font-size: 14px; color: #344b72; }
.diy-columns { display: grid; grid-template-columns: minmax(265px, .72fr) minmax(0, 1.36fr) minmax(0, 1fr); gap: 12px; align-items: stretch; }
/* Group the selected references and revision tools as one accessible configuration region. */
.diy-configuration-region { display: contents; }
.diy-panel { min-width: 0; min-height: max(680px, calc(100vh - 222px)); background: #ffffffdc; border: 1px solid #dce5f5; border-radius: 19px; overflow: hidden; }
.diy-categories { grid-column: 1; grid-row: 1; display: flex; flex-direction: column; }
.diy-candidates { grid-column: 2; grid-row: 1; display: flex; flex-direction: column; scroll-margin-block-start: 16px; }
/* Keep the jump destination in view when the focused panel replaces its loading rows. */
.diy-workspace:has(.diy-candidates:focus) { overflow-anchor: none; }
.diy-configuration { grid-column: 3; grid-row: 1; display: flex; flex-direction: column; }
.diy-panel-heading { padding: 15px 17px 13px; border-bottom: 1px solid #edf1f8; }
.diy-panel-heading h2 { margin: 0; font-size: 21px; line-height: 1.5; color: #0b1025; white-space: nowrap; }
.diy-panel-heading p { margin: 6px 0 0; font-size: 12px; line-height: 1.7; color: #45567b; }
.diy-title-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.candidate-count { background: #eaf0ff; padding: 3px 10px; border-radius: 20px; font-size: 12px; color: #334c78; white-space: nowrap; }
.diy-category-list { padding: 12px 10px 0; }
.diy-category { border: 1px solid #edf1f9; border-radius: 10px; margin-bottom: 3px; background: #fff; overflow: hidden; }
.diy-category.active, .diy-category.chosen { background: #eaf1ff; border-color: #eaf1ff; }
.diy-category.invalid { background: #fff8ec; border-color: #edcf9b; }
.diy-category[data-compatibility="conflict"] { background: #ffe0e3; border-color: #e69099; --category-alert-color: #9e263a; --category-alert-hover: #ffd4d9; }
.diy-category[data-compatibility="unknown"] { background: #fff1ba; border-color: #d8ac43; --category-alert-color: #79500a; --category-alert-hover: #ffeaa2; }
.diy-category-button { display: flex; align-items: center; gap: 13px; width: 100%; min-height: 59px; padding: 9px 12px; border: 0; background: transparent; text-align: left; }
.diy-category-button:hover { background: var(--category-alert-hover, #e8effc); }
.diy-category.chosen .diy-category-button { min-height: 54px; padding-block: 7px; }
.diy-category-button > svg { width: 31px; height: 31px; flex-shrink: 0; color: #111626; }
.diy-category.active .diy-category-button > svg { color: var(--blue); }
.diy-category[data-compatibility] .diy-category-button > svg { color: var(--category-alert-color); }
.category-copy { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; }
.category-copy strong { font-size: 17px; color: #080e20; }
.category-copy small { font-size: 12px; color: #42547b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.selection-state { display: flex; align-items: center; gap: 4px; font-size: 12px; color: #7e8cab; white-space: nowrap; }
.selection-state > span { font-size: 19px; line-height: 1; }
.chosen .selection-state { color: #079a24; font-weight: 650; }
.diy-category[data-compatibility] .compatibility-state { color: var(--category-alert-color); font-weight: 650; }
.category-controls { display: flex; align-items: center; gap: 9px; padding: 0 10px 4px 56px; margin-top: -2px; min-height: 19px; font-size: 10px; color: #4b6a9b; }
.category-controls a:hover { color: var(--blue); }
.category-controls .slot-price { color: #bd4d61; margin-left: auto; font-variant-numeric: tabular-nums; }
.category-controls button { display: flex; padding: 0; background: transparent; border: 0; color: #5c75a0; }
.category-controls button:hover { color: var(--blue); }
.category-controls button:last-child:hover { color: #d6364f; }
.category-controls svg { width: 14px; height: 14px; }
.slot-problem { display: block; padding: 0 12px 8px 56px; font-size: 11px; color: #995a17; line-height: 1.6; }
.memory-quantity { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 4px 10px 8px; color: #4b6a9b; font-size: 11px; }
.diy-category-tip { margin: 0 16px 12px; padding: 10px 12px; border-radius: 8px; background: #edf4ff; color: #345582; line-height: 1.6; font-size: 13px; }
.diy-category-tip summary, .verification-note summary { cursor: pointer; font-weight: 600; }
.diy-category-tip p { margin: 6px 0 0; }
.conflict-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.conflict-actions .el-button { margin: 0; }
.diy-filters { padding: 17px 16px 14px; display: grid; gap: 15px; font-size: 13px; }
.diy-search-row { display: flex; align-items: center; gap: 18px; justify-content: space-between; }
.diy-search-row label { white-space: nowrap; font-weight: 600; font-size: 12px; }
.diy-search-row select { border: 1px solid #dce3f0; border-radius: 6px; color: #1f3152; background: #fff; padding: 7px 9px; max-width: 125px; font-size: 12px; }
.diy-search-row .product-list-search { flex: 1; max-width: 325px; }
.diy-candidate-list { margin: 0 12px; padding: 3px 0; min-height: 320px; max-height: 660px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #d0daf0 transparent; }
.diy-product { display: grid; grid-template-columns: 78px minmax(0, 1fr) auto 82px; align-items: center; gap: 10px; min-height: 132px; border: 1px solid #dfe6f4; border-radius: 13px; padding: 13px 12px; margin-bottom: 8px; background: #fff9; }
.igpu-logo { width: 64px; height: 64px; border-radius: 6px; background: #0076ce; color: white; display: flex; flex-direction: column; justify-content: center; padding: 8px; box-sizing: border-box; }
.igpu-logo.amd { background: #bd2226; }.igpu-logo strong { font-size: 17px; }.igpu-logo small { font-size: 9px; }
.igpu-tags { display: flex; flex-wrap: wrap; gap: 5px; margin: 7px 0; }.igpu-tags span { background: #edf3ff; border: 1px solid #dee8ff; padding: 3px 6px; border-radius: 6px; font-size: 11px; }
.igpu-specs { font-size: 11px; color: #62759c; }.igpu-specs summary { cursor: pointer; }.igpu-specs dl { display: grid; grid-template-columns: auto 1fr; gap: 6px; }.igpu-specs dd { margin: 0; overflow-wrap: anywhere; }.igpu-specs a { color: #0968fa; }.igpu-specs p { line-height: 1.6; }
.diy-product.selected { border-color: #90b5fc; background: #f0f5ff; }
.diy-product-image { display: flex; align-items: center; justify-content: center; height: 88px; }
.diy-product-image img { width: 78px; height: 88px; object-fit: contain; }
.diy-product-copy { min-width: 0; }
.diy-product-copy h3 { font-size: 18px; margin: 0 0 6px; color: #0a102c; line-height: 1.45; }
.diy-product-copy h3 a:hover { color: var(--blue); }
.diy-product-copy > p { font-size: 12px; color: #4a5c7e; margin: 0 0 6px; line-height: 1.6; }
.diy-product-copy :deep(.performance-tags) { margin-block: 5px; }
.diy-product-copy :deep(.performance-tag) { font-size: 10px; }
.diy-spec-link { font-size: 10px; color: #62759c; }
.diy-product-price { display: flex; align-items: flex-end; flex-direction: column; gap: 8px; }
.diy-product-price strong { font-size: 20px; color: #ff101c; white-space: nowrap; font-variant-numeric: tabular-nums; }
.diy-product-price small { color: #0b9d29; font-size: 12px; white-space: nowrap; }
.diy-product-price small.unavailable { color: #ac7328; }
.diy-product .el-button { width: 82px; height: 35px; margin: 0; font-weight: 600; }
.diy-product.selected .el-button { background: #e9f7ed; border-color: #b2dfbe; color: #0b9131; opacity: 1; }
.memory-stepper { display: grid; grid-template-columns: 28px 1fr 28px; align-items: stretch; width: 82px; min-height: 35px; border: 1px solid #b2dfbe; border-radius: 5px; background: #e9f7ed; color: #166b32; text-align: center; }
.memory-stepper button { border: 0; background: transparent; color: inherit; font-size: 17px; cursor: pointer; }
.memory-stepper button:hover:enabled { background: #d7efdf; }
.memory-stepper button:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
.memory-stepper button:disabled { opacity: .45; cursor: default; }
.memory-stepper output { display: grid; place-items: center; border-inline: 1px solid #b2dfbe; font-weight: 600; font-variant-numeric: tabular-nums; }
.diy-empty { padding: 65px 18px; text-align: center; color: #637693; }
.diy-empty > svg { width: 32px; height: 32px; }
.diy-empty p { font-size: 13px; line-height: 1.7; }
.diy-configuration-body { padding: 12px 12px 18px; display: flex; flex-direction: column; gap: 10px; flex: 1; }
.diy-total { padding: 11px 15px; background: linear-gradient(115deg, #eaf1ff, #e2eaff); border-radius: 10px; }
.diy-total > div { display: flex; flex-direction: column; gap: 7px; }
.diy-total strong { font-size: 16px; color: #0c1425; }
.diy-total b { font-size: 34px; font-weight: 750; color: #f31a35; white-space: nowrap; font-variant-numeric: tabular-nums; }
.diy-total .pending-total { font-size: 19px; }
.diy-quote-meta { display: flex; justify-content: space-between; gap: 7px; align-items: center; font-size: 10px; color: #7485a6; margin-top: -5px; }
.diy-quote-meta button { border: 0; background: transparent; color: #4774b4; padding: 0; white-space: nowrap; font-size: inherit; }
.diy-quote-meta button:disabled { color: #8799b6; }
.diy-performance { padding: 12px 15px; border: 1px solid #d8e5f9; border-radius: 10px; background: #f6f8fc; color: #304b70; }
.diy-performance h3 { margin: 0 0 8px; font-size: 15px; color: #101d36; }
.diy-scene-score + .diy-scene-score { margin-top: 8px; }
.diy-performance p.diy-score-level { margin-top: 2px; text-align: right; }
.diy-performance p.diy-performance-conflict { color: #874b17; }
.diy-performance p { margin: 5px 0 0; font-size: 12px; line-height: 1.6; color: #536886; }
.diy-performance .diy-performance-scenario { font-weight: 700; color: #17457f; }
.diy-status-note, .diy-suggestions { border: 1px solid #e0e7f5; border-radius: 11px; overflow: hidden; }
.revision-section-heading { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 7px 10px; background: linear-gradient(100deg, #f7faff, #eaf1ff); }
.revision-section-heading h3 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 18px; color: #0d172c; }
.revision-section-heading h3 svg { width: 23px; height: 23px; color: #0861ff; }
.revision-section-heading > span { display: flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; white-space: nowrap; }
.revision-section-heading > span svg { width: 16px; height: 16px; }
.check-pass { color: #0a9e2b; }.check-fail { color: #c42d3c; }.check-unknown { color: #a96e15; }.check-pending { color: #6d83ab; }
.diy-conflicts { list-style: none; margin: 8px 13px 10px; padding: 0; }
.diy-conflicts li { display: flex; align-items: flex-start; gap: 8px; padding: 6px 0; color: #a43138; font-size: 12px; line-height: 1.7; }
.conflict-dot { width: 6px; height: 6px; margin-top: 7px; border-radius: 50%; background: #dc4854; flex-shrink: 0; }
.diy-conflicts strong { font-weight: 600; }
.diy-check-note { font-size: 12px; line-height: 1.8; color: #617394; margin: 12px; }
.diy-suggestions ul { margin: 8px 13px; padding-left: 17px; color: #26354f; font-size: 13px; line-height: 1.7; }
.diy-suggestions li { padding-left: 1px; margin: 3px 0; }
.diy-suggestions .conflict-advice { list-style: none; padding-left: 0; }
.conflict-advice li + li { border-top: 1px solid #edf1f8; padding-top: 9px; margin-top: 9px; }
.conflict-advice strong { color: #a43138; font-size: 12px; }
.conflict-advice p { margin: 4px 0; font-size: 12px; color: #4a5a77; line-height: 1.8; }
.conflict-advice p span { color: #203959; font-weight: 600; }
.verification-note { margin: 8px 12px 10px; font-size: 10px; color: #7e8da6; line-height: 1.65; }
.diy-actions { margin-top: auto; padding-top: 8px; }
.diy-actions > div { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.diy-actions .el-button { height: 41px; margin: 0; font-size: 14px; font-weight: 650; border-color: #5389ff; color: #0968fa; border-radius: 8px; background: #fff; }
.diy-actions .el-button--primary { background: #075dff; color: #fff; border-color: #075dff; }
.diy-actions .el-button.is-disabled { opacity: .5; }
.diy-actions .el-button--primary.is-disabled { background: #e4e7ed; border-color: #dcdfe6; color: #909399; opacity: 1; }
.diy-actions svg { width: 18px; height: 18px; margin-right: 7px; }
.diy-save-note { text-align: center; font-size: 10px; line-height: 1.7; color: #8593ae; margin: 0 0 9px; }
.diy-warning { color: #9c5d16; border: 1px solid #f0d6aa; background: #fff8ec; padding: 10px 12px; border-radius: 7px; font-size: 12px; line-height: 1.7; margin: 0; }
.diy-warning button { color: #0968fa; border: 0; background: transparent; padding-inline: 5px; }
.diy-restoration { margin: 0 0 12px; border: 1px solid #d7e4f8; border-radius: 12px; background: #f4f8ff; padding: 12px 16px; font-size: 12px; color: #2c4368; }
.diy-restoration.restoration-error { background: #fff8ec; border-color: #f0d6aa; }
.restoration-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.restoration-head h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px; color: #0d172c; }
.restoration-head h2 svg { width: 18px; height: 18px; color: #0a9e2b; }
.restoration-head button { border: 0; background: transparent; font-size: 18px; line-height: 1; color: #6b7fa3; padding: 0 2px; }
.restoration-note { margin: 7px 0 0; line-height: 1.75; }
.restoration-changes { margin: 7px 0 0; padding-left: 18px; color: #9c5d16; line-height: 1.8; }
.restoration-change { margin: 7px 0 0; color: #9c5d16; line-height: 1.75; }
@media (max-width: 1450px) {
  .diy-columns { grid-template-columns: minmax(240px, .73fr) minmax(0, 1.3fr) minmax(340px, 1fr); }
  .diy-category-button { padding-inline: 9px; gap: 9px; }.category-copy strong { font-size: 15px; }.category-copy small { font-size: 11px; }.selection-state { font-size: 10px; }
  .diy-product { grid-template-columns: 66px minmax(0,1fr) auto; }.diy-product-image img { width: 66px; }
  .diy-product > .el-button { grid-column: 3; grid-row: 2; justify-self: end; }.diy-product-image, .diy-product-copy { grid-row: span 2; }.diy-product-copy h3 { font-size: 15px; }
  .memory-stepper { grid-column: 3; grid-row: 2; justify-self: end; }
  .diy-heading { gap: 12px; }.diy-heading > p { font-size: 12px; padding-left: 12px; }
  .diy-total { padding: 12px; }.diy-total b { font-size: 28px; }.diy-panel-heading h2 { font-size: 18px; }
}
@media (max-width: 1100px) {
  .diy-columns { grid-template-columns: 260px minmax(0, 1fr); }.diy-configuration { grid-column: 1 / -1; grid-row: 2; min-height: 0; }.diy-panel { min-height: 650px; }
  .diy-configuration { min-height: 0; }.diy-configuration-body { display: grid; grid-template-columns: 1fr 1fr; align-items: start; }.diy-status-note { grid-column: 2; grid-row: 1 / 5; }.diy-actions { grid-column: 1 / -1; }
  .diy-heading > p { display: none; }.diy-heading h1 { font-size: 24px; }.diy-heading { min-height: 74px; }
}
</style>
