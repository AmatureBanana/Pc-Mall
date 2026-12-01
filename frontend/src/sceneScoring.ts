export const recommendationScenarios = {
  OFFICE: { label: '办公', version: 'office-v2' },
  GAMING: { label: '游戏', version: 'gaming-v2' },
  CREATION: { label: '创作', version: 'creation-v2' },
} as const

export type Scenario = keyof typeof recommendationScenarios
export const scoringScenarios = Object.keys(recommendationScenarios) as Scenario[]
