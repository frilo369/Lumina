export interface Goal {
  id: string
  category: 'Passive' | 'Gem' | 'Gear' | 'Custom'
  label: string
  level?: number
  detail?: string
  done: boolean
}

export interface Build {
  name: string
  author?: string
  ascendancy?: string
  goals: Goal[]
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function clean(value: unknown, max = 240): string | undefined {
  return typeof value === 'string' ? value.replace(/<\/?(?:[rbiusml]|bold|italic|color:[^>]+|#[\da-f]+)>/gi, '').trim().slice(0, max) || undefined : undefined
}

function levelOf(value: unknown): number | undefined {
  const level = Array.isArray(value) ? value[0] : value
  return typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 100 ? level : undefined
}

function labelOf(value: string): string {
  const id = value.split('/').at(-1) ?? value
  return id.replace(/^(?:SkillGem|SupportGem)/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ')
}

export function parseBuild(raw: string): Build {
  if (raw.length > 2 * 1024 * 1024) throw new Error('Build text exceeds 2 MB.')
  let data: Record<string, unknown> | undefined
  try {
    data = record(JSON.parse(raw.replace(/^\uFEFF/, '')))
  } catch {
    throw new Error('This file is not valid Build Planner JSON.')
  }
  const name = clean(data?.name, 80)
  if (!data || !name) throw new Error('Choose a Path of Exile 2 .build file with a build name.')

  const goals: Goal[] = []
  for (const [key, category] of [['passives', 'Passive'], ['skills', 'Gem'], ['inventory_slots', 'Gear']] as const) {
    const entries = data[key]
    if (!Array.isArray(entries)) continue
    for (const [index, entry] of entries.slice(0, 500).entries()) {
      const value = record(entry)
      const id = clean(value?.id ?? value?.inventory_id ?? value?.name ?? value?.slot ?? value?.slot_id ?? value?.inventory_slot ?? entry)
      if (!id) continue
      const supportIds = Array.isArray(value?.support_skills) ? value.support_skills.slice(0, 16).flatMap(support => {
        const key = clean(record(support)?.id ?? support)
        return key ? [labelOf(key)] : []
      }) : []
      const details = [clean(value?.unique_name) ? 'Unique · ' + clean(value?.unique_name) : undefined, clean(value?.additional_text), supportIds.length ? 'Supports · ' + supportIds.join(', ') : undefined].filter(Boolean)
      goals.push({ id: key + '-' + index, category, label: labelOf(id), level: levelOf(value?.level_interval), detail: details.join('\n').slice(0, 480) || undefined, done: false })
    }
  }
  if (!goals.length) throw new Error('This build has no recognized passives, skills or gear slots.')
  goals.sort((a, b) => (a.level ?? 101) - (b.level ?? 101))
  return { name, author: clean(data.author, 80), ascendancy: clean(data.ascendancy, 60), goals }
}
