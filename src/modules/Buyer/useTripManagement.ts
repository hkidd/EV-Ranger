/**
 * Hook for managing trips (add, remove, toggle round-trip).
 */
import { useCallback, useRef } from 'react'
import { fetchRoadRoute, fetchRouteElevation } from './buyerApi'
import type { LifeTrip, Place, DiscoveryPlace, ElevationProfile } from './types'

const unavailableTerrain = (): ElevationProfile => ({
  status: 'unavailable',
  source: 'USGS 3DEP',
  sampleSpacingMeters: 0,
  samples: [],
  ascentMeters: null,
  descentMeters: null
})

interface UseTripManagementProps {
  trips: LifeTrip[]
  setTrips: React.Dispatch<React.SetStateAction<LifeTrip[]>>
  origin: Place | null
  setOrigin: (place: Place | null) => void
  setActiveTripId: (id: string) => void
  setNotice: (notice: string) => void
  setMapMode: (mode: 'trips' | 'discover') => void
  goToSection: (id: string) => void
}

interface UseTripManagementResult {
  /** Set the home/origin location and recalculate all routes */
  setHome: (place: Place | null) => void
  /** Add a new trip from the composer */
  addTrip: (destination: Place, label: string) => void
  /** Add a trip from discovery results */
  addDiscoveryTrip: (place: DiscoveryPlace, roundTrip: boolean) => void
  /** Toggle round-trip or remove a trip */
  invalidateTrip: (id: string, remove?: boolean) => void
  /** Recalculate routes for all trips */
  recalculateRoutes: () => void
  /** Whether routes are currently being calculated */
  isCalculating: boolean
  /** Abort controller ref for external cleanup */
  routeRequestRef: React.MutableRefObject<AbortController | null>
  /** Request ID ref for stale request detection */
  routeRequestIdRef: React.MutableRefObject<number>
}

export function useTripManagement({
  trips,
  setTrips,
  origin,
  setOrigin,
  setActiveTripId,
  setNotice,
  setMapMode,
  goToSection
}: UseTripManagementProps): UseTripManagementResult {
  const routeRequestRef = useRef<AbortController | null>(null)
  const routeRequestIdRef = useRef(0)

  const mapPlaces = useCallback(
    async (routeTrips: LifeTrip[] = trips, from: Place | null = origin) => {
      if (!from || !routeTrips.length) return
      routeRequestRef.current?.abort()
      const controller = new AbortController()
      routeRequestRef.current = controller
      const current = ++routeRequestIdRef.current
      const deadline = setTimeout(() => controller.abort(), 25000)
      setNotice('')
      setTrips(
        routeTrips.map((trip) => ({
          ...trip,
          status: 'loading',
          route: null,
          error: undefined
        }))
      )
      await Promise.all(
        routeTrips.map(async (trip) => {
          try {
            const route = await fetchRoadRoute(
              from.coordinates,
              trip.place.coordinates,
              trip.roundTrip,
              controller.signal
            )
            if (
              current === routeRequestIdRef.current &&
              !controller.signal.aborted
            )
              setTrips((previous) =>
                previous.map((item) =>
                  item.id === trip.id
                    ? { ...item, status: 'ready', route }
                    : item
                )
              )
            if (
              current === routeRequestIdRef.current &&
              !controller.signal.aborted
            ) {
              void fetchRouteElevation(
                from.coordinates,
                trip.place.coordinates,
                trip.roundTrip,
                controller.signal
              )
                .catch(unavailableTerrain)
                .then((elevation) => {
                  if (
                    current !== routeRequestIdRef.current ||
                    controller.signal.aborted
                  )
                    return
                  setTrips((previous) =>
                    previous.map((item) =>
                      item.id === trip.id && item.route
                        ? { ...item, route: { ...item.route, elevation } }
                        : item
                    )
                  )
                })
            }
          } catch (error) {
            if (current === routeRequestIdRef.current)
              setTrips((previous) =>
                previous.map((item) =>
                  item.id === trip.id
                    ? {
                        ...item,
                        status: 'error',
                        error: controller.signal.aborted
                          ? 'The route request timed out. Please try again.'
                          : error instanceof Error
                            ? error.message
                            : 'Route unavailable.'
                      }
                    : item
                )
              )
          }
        })
      )
      clearTimeout(deadline)
      if (current === routeRequestIdRef.current)
        setTrips((previous) =>
          previous.map((trip) =>
            trip.status === 'loading'
              ? {
                  ...trip,
                  status: 'error',
                  error: 'The route request timed out. Please try again.'
                }
              : trip
          )
        )
    },
    [trips, origin, setTrips, setNotice]
  )

  const setHome = useCallback(
    (place: Place | null) => {
      routeRequestRef.current?.abort()
      routeRequestIdRef.current++
      const nextTrips = trips.map((trip): LifeTrip => ({
        ...trip,
        status: 'idle',
        route: null,
        error: undefined
      }))
      setOrigin(place)
      setNotice('')
      setTrips(nextTrips)
      if (place && nextTrips.length) void mapPlaces(nextTrips, place)
    },
    [trips, setOrigin, setNotice, setTrips, mapPlaces]
  )

  const addTrip = useCallback(
    (destination: Place, label: string) => {
      if (trips.length >= 5) return
      const trip: LifeTrip = {
        id: crypto.randomUUID(),
        label: label.trim() || destination.label.split(',')[0] || 'My place',
        place: destination,
        roundTrip: true,
        route: null,
        status: 'idle'
      }
      setTrips((previous) => [...previous, trip])
      setActiveTripId(trip.id)
      setNotice('')
      if (origin) void mapPlaces([...trips, trip])
    },
    [trips, origin, setTrips, setActiveTripId, setNotice, mapPlaces]
  )

  const addDiscoveryTrip = useCallback(
    (place: DiscoveryPlace, roundTrip: boolean) => {
      if (!origin || trips.length >= 5 || !place.route) return
      const trip: LifeTrip = {
        id: crypto.randomUUID(),
        label: place.label,
        place,
        roundTrip,
        route: { ...place.route },
        status: 'ready'
      }
      setTrips((previous) => [...previous, trip])
      setActiveTripId(trip.id)
      setMapMode('trips')
      goToSection('buyer-road-view')
      if (!trip.route!.elevation) {
        const controller =
          routeRequestRef.current && !routeRequestRef.current.signal.aborted
            ? routeRequestRef.current
            : new AbortController()
        routeRequestRef.current = controller
        const current = routeRequestIdRef.current
        void fetchRouteElevation(
          origin.coordinates,
          place.coordinates,
          roundTrip,
          controller.signal
        )
          .catch(unavailableTerrain)
          .then((elevation) => {
            if (
              current !== routeRequestIdRef.current ||
              controller.signal.aborted
            )
              return
            setTrips((previous) =>
              previous.map((item) =>
                item.id === trip.id && item.route
                  ? { ...item, route: { ...item.route, elevation } }
                  : item
              )
            )
          })
      }
    },
    [origin, trips, setTrips, setActiveTripId, setMapMode, goToSection]
  )

  const invalidateTrip = useCallback(
    (id: string, remove = false) => {
      routeRequestRef.current?.abort()
      routeRequestIdRef.current++
      const nextTrips = trips
        .filter((trip) => !remove || trip.id !== id)
        .map((trip): LifeTrip => ({
          ...trip,
          ...(trip.id === id
            ? { roundTrip: !trip.roundTrip, route: null, status: 'idle' }
            : trip.status === 'loading'
              ? { status: 'idle' }
              : {}),
          error: undefined
        }))
      setTrips(nextTrips)
      if (origin && nextTrips.length) void mapPlaces(nextTrips)
    },
    [trips, origin, setTrips, mapPlaces]
  )

  const recalculateRoutes = useCallback(() => {
    if (origin && trips.length) void mapPlaces(trips, origin)
  }, [origin, trips, mapPlaces])

  const isCalculating = trips.some((trip) => trip.status === 'loading')

  return {
    setHome,
    addTrip,
    addDiscoveryTrip,
    invalidateTrip,
    recalculateRoutes,
    isCalculating,
    routeRequestRef,
    routeRequestIdRef
  }
}
