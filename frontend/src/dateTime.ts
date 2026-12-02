const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i

export function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', {
    hour12: false,
    ...(hasTimezone.test(value) ? { timeZone: 'Asia/Shanghai' } : {}),
  })
}
