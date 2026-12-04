import { onUnmounted, ref, shallowRef } from 'vue'
import { ProductRequestError } from './catalog'

/** Shared catalog request policy: timeout, cancellation and stale-response protection. */
export function useCatalogRequest<T>(load: (signal: AbortSignal) => Promise<T>, subject: string) {
  const data = shallowRef<T>()
  const status = ref<'loading' | 'ready' | 'error'>('loading')
  const pending = ref(false)
  const error = ref('')
  const retryable = ref(true)
  let activeRequest: AbortController | undefined

  async function run(silent: boolean) {
    activeRequest?.abort()
    const controller = new AbortController()
    activeRequest = controller
    const keepPrevious = silent && status.value === 'ready' && data.value !== undefined
    pending.value = true
    if (!keepPrevious) {
      data.value = undefined
      status.value = 'loading'
    }
    const timeout = window.setTimeout(() => controller.abort(), 8000)
    try {
      const result = await load(controller.signal)
      if (controller !== activeRequest) return
      data.value = result
      status.value = 'ready'
    } catch (cause) {
      if (controller !== activeRequest) return
      data.value = undefined
      error.value = cause instanceof DOMException && cause.name === 'AbortError'
        ? `${subject}连接超时，请检查连接后重试。`
        : cause instanceof Error ? cause.message : `${subject}加载失败，请稍后重试。`
      retryable.value = !(cause instanceof ProductRequestError) || cause.retryable
      status.value = 'error'
    } finally {
      window.clearTimeout(timeout)
      if (controller === activeRequest) pending.value = false
    }
  }
  const refresh = () => run(false)
  const refreshSilently = () => run(true)
  function invalidate() {
    activeRequest?.abort()
    activeRequest = undefined
    data.value = undefined
    status.value = 'loading'
    pending.value = false
  }
  onUnmounted(() => { activeRequest?.abort(); activeRequest = undefined })
  return { data, status, pending, error, retryable, refresh, refreshSilently, invalidate }
}
