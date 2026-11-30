<script setup lang="ts">
import { parameterGlossary } from './beginnerGuide'

defineProps<{ code: string; label: string }>()
</script>

<template>
  <details v-if="parameterGlossary[code]" class="parameter-help">
    <summary :aria-label="`${label}释义`">?</summary>
    <p>{{ parameterGlossary[code] }}</p>
  </details>
</template>

<style scoped>
.parameter-help { display: inline-block; max-width: 100%; margin-inline-start: 6px; vertical-align: middle; }
.parameter-help summary { display: inline-grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: #eaf2ff; color: #225ca3; cursor: pointer; font: 600 13px/1 sans-serif; list-style: none; }
.parameter-help summary::-webkit-details-marker { display: none; }
.parameter-help[open] { display: block; margin: 4px 0 0; }
.parameter-help p { margin: 4px 0 0; color: #3d5173; font-size: 12px; line-height: 1.6; font-weight: 400; overflow-wrap: anywhere; }
</style>
