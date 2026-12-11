/**
 * Hook for calculating routes with TanStack Query mutations.
 * Integrates with the workspace store for state management.
 */
import { useCallback, useRef } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchRoadRoute, fetchRouteElevation } from './buyerApi'
import { useWorkspaceStore } from './workspaceStore'
import type { Place, LifeTrip, ElevationProfile, RoadRoute } from './types'

const unavailableTerrain = (): ElevationProfile => ({
  status: 'unavailable',
  source: 'USGS 3DEP',
  sampleSpacingMeters: 0,
  samples: [],
  ascentMeters: null,
  descentMeters: null
})

interface RouteCalculationResult {
  tripId: string
  route: RoadRoute | null
  error?: string
}

interface RouteCalculationParams {
  origin: Place
  trips: LifeTrip[]
}

export function useRouteCalculation() {
  const controllerRef = useRef<AbortController | null>(null)
  const requestIdRef = useRef(0)

  const setTripRoute = useWorkspaceStore((s) => s.setTripRoute)
  const setTripElevation = useWorkspaceStore((s) => s.setTripElevation)
  const setTripError = useWorkspaceStore((s) => s.setTripError)
  const setTripLoading = useWorkspaceStore((s) => s.setTripLoading)
  const setRouting = useWorkspaceStore((s) => s.setRouting)

  const mutation = useMutation({
    mutationFn: async ({
      origin,
      trips
    }: RouteCalculationParams): Promise<RouteCalculationResult[]> => {
      // Abort previous requests
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      const currentRequestId = ++requestIdRef.current

      // Set all trips to loading
      for (const trip of trips) {
        setTripLoading(trip.id)
      }

      const results = await Promise.all(
        trips.map(async (trip): Promise<RouteCalculationResult> => {
          try {
            const route = await fetchRoadRoute(
              origin.coordinates,
              trip.place.coordinates,
              trip.roundTrip,
              controller.signal
            )

            // Check if this request is still current
            if (
              currentRequestId !== requestIdRef.current ||
              controller.signal.aborted
            ) {
              return { tripId: trip.id, route: null }
            }

            // Update the store with the route
            setTripRoute(trip.id, route)

            // Fetch elevation as enrichment (non-blocking)
            fetchRouteElevation(
              origin.coordinates,
              trip.place.coordinates,
              trip.roundTrip,
              controller.signal
            )
              .catch(unavailableTerrain)
              .then((elevation) => {
                if (
                  currentRequestId !== requestIdRef.current ||
                  controller.signal.aborted
                ) {
                  return
                }
                setTripElevation(trip.id, elevation)
              })

            return { tripId: trip.id, route }
          } catch (error) {
            if (currentRequestId !== requestIdRef.current) {
              return { tripId: trip.id, route: null }
            }

            const errorMessage = controller.signal.aborted
              ? 'The route request timed out. Please try again.'
              : error instanceof Error
                ? error.message
                : 'Route unavailable.'

            setTripError(trip.id, errorMessage)
            return { tripId: trip.id, route: null, error: errorMessage }
          }
        })
      )

      return results
    },
    onMutate: () => {
      setRouting(true)
    },
    onSettled: () => {
      setRouting(false)
    }
  })

  const calculateRoutes = useCallback(
    (origin: Place | null, trips: LifeTrip[]) => {
      if (!origin || !trips.length) return

      mutation.mutate({ origin, trips })
    },
    [mutation]
  )

  const cancel = useCallback(() => {
    controllerRef.current?.abort()
    requestIdRef.current++
  }, [])

  return {
    calculateRoutes,
    cancel,
    isCalculating: mutation.isPending
  }
}
