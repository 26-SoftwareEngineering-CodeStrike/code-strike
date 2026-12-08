/** A resolved skill label, or a visibly truncated id when the catalog cannot name it. */
export interface SkillChip {
  label: string
  known: boolean
  fullId?: string
}

export type SkillNameMap = Record<string, string>

export function truncateSkillId(id: string): string {
  return id.length > 8 ? `${id.slice(0, 8)}…` : id
}

function chipForId(id: string, names: SkillNameMap): SkillChip {
  const name = names[id]
  return name ? { label: name, known: true } : { label: truncateSkillId(id), known: false, fullId: id }
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/**
 * Recruitment payloads carry `skillIds`; some effective payloads embed resolved
 * `skills` objects instead. The live catalog wins for any id it knows, so a
 * renamed skill shows its current name.
 */
export function resolveSkillChips(payload: Record<string, unknown>, names: SkillNameMap): SkillChip[] {
  const ids = stringList(payload.skillIds)
  if (ids.length) return ids.map(id => chipForId(id, names))
  if (!Array.isArray(payload.skills)) return []

  const chips: SkillChip[] = []
  for (const item of payload.skills) {
    if (typeof item === 'string') {
      chips.push(chipForId(item, names))
      continue
    }
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id : ''
    const catalogName = id ? names[id] : undefined
    if (catalogName) chips.push({ label: catalogName, known: true })
    else if (typeof record.name === 'string' && record.name) chips.push({ label: record.name, known: true })
    else if (id) chips.push(chipForId(id, names))
  }
  return chips
}

export function buildSkillNameMap(catalog: { id: string; name: string }[]): SkillNameMap {
  return Object.fromEntries(catalog.map(skill => [skill.id, skill.name]))
}
