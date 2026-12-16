import { Navigate, useLocation } from 'react-router-dom'

export function FestivalsScreen() {
  const { search, hash } = useLocation()
  const params = new URLSearchParams(search)
  params.set('series', 'festivals')
  return <Navigate to={{ pathname: '/tournament', search: params.toString(), hash }} replace />
}
