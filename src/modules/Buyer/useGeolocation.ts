/**
 * Hook for accessing user's geolocation.
 */
import { useCallback, useState } from 'react'
import type { Place } from './types'

interface UseGeolocationResult {
  locating: boolean
  requestLocation: (onSuccess: (place: Place) => void) => void
}

export function useGeolocation(
  onError: (message: string) => void
): UseGeolocationResult {
  const [locating, setLocating] = useState(false)

  const requestLocation = useCallback(
    (onSuccess: (place: Place) => void) => {
      if (!navigator.geolocation) {
        onError(
          'Location access is unavailable. Search for a starting point instead.'
        )
        return
      }
      setLocating(true)
      navigator.geolocation.getCurrentPosition(
        (position) => {
          onSuccess({
            id: 'current-location',
            label: 'Current location',
            coordinates: [position.coords.longitude, position.coords.latitude]
          })
          setLocating(false)
        },
        () => {
          onError(
            'Could not access your location. You can search for a starting point instead.'
          )
          setLocating(false)
        },
        { timeout: 10000 }
      )
    },
    [onError]
  )

  return {
    locating,
    requestLocation
  }
}
