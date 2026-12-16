import { useMemo } from 'react'
import { getFormat, isAthleteCatch, scoringCatches } from '../../features/tournament/formats'
import { buildIndividualRace, buildRace, projectStory } from '../../features/tournament/spectator'
import { useNow } from '../../features/tournament/useNow'
import { useV2Tournament } from './context'

// Rebuilding every intermediate standing is only needed for matrix and comparison.
export function useV2Race() {
  const { tournament, entries, catches, miniTours, segments, draws } = useV2Tournament()
  return useMemo(() => {
    const format = getFormat(tournament)
    const counted = scoringCatches(format, catches)
    return isAthleteCatch(format)
      ? buildIndividualRace(format, tournament, entries, counted, miniTours, segments, draws)
      : buildRace(tournament, entries, counted, miniTours, segments)
  }, [tournament, entries, catches, miniTours, segments, draws])
}

// Kept for the experimental day views, not run on the spectator landing page.
export function useV2Story() {
  const value = useV2Tournament()
  const race = useV2Race()
  const now = useNow(5_000)
  const { tournament, entries, catches, miniTours, segments, draws } = value
  const story = projectStory(race, tournament, entries, catches, miniTours, segments, now, draws)
  return { ...value, race, story }
}
