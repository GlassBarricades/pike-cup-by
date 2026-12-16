type Destination = 'table' | 'matrix' | 'feed' | 'teams' | 'about' | 'map' | 'compare'

const previousSections = {
  results: ['table', ''],
  table: ['table', ''],
  matrix: ['matrix', ''],
  catches: ['feed', ''],
  feed: ['feed', ''],
  teams: ['teams', ''],
  about: ['about', ''],
  map: ['map', ''],
  compare: ['compare', ''],
  rules: ['about', '#rules'],
  schedule: ['about', '#schedule'],
  now: ['table', ''],
  review: ['table', ''],
} satisfies Record<string, [Destination, string]>

type LegacySection = keyof typeof previousSections

export function legacySpectatorTarget({
  tournamentId,
  section,
  entryId,
  search = '',
  hash = '',
}: {
  tournamentId?: string
  section?: LegacySection
  entryId?: string
  search?: string
  hash?: string
}) {
  const params = new URLSearchParams(search)
  const sectionName = section ?? params.get('tab')
  params.delete('tab')
  const query = params.toString()
  const suffix = query ? '?' + query : ''
  if (!tournamentId) return '/tournament' + suffix + hash
  const base = '/live/t/' + encodeURIComponent(tournamentId)
  if (entryId) return base + '/team/' + encodeURIComponent(entryId) + suffix + hash
  const [page, anchor] =
    sectionName && Object.prototype.hasOwnProperty.call(previousSections, sectionName)
      ? previousSections[sectionName as LegacySection]
      : ['', '']
  return base + (page ? '/' + page : '') + suffix + (hash || anchor)
}

export function defaultSpectatorTab(stage: 'registration' | 'live' | 'completed') {
  return stage === 'registration' ? 'about' : 'table'
}
