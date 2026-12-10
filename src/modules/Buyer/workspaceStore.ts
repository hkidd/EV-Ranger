/**
 * Zustand store for workspace state management.
 * This is a gradual migration - components can use either useState or the store.
 */
import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import type {
  Place,
  LifeTrip,
  Scenario,
  TerrainInputs,
  RoadRoute,
  ElevationProfile
} from './types'
import {
  readWorkspace,
  saveWorkspace,
  type WorkspaceSnapshot
} from './workspaceStorage'

export interface WorkspaceState {
  // Core workspace data (matches WorkspaceSnapshot)
  origin: Place | null
  trips: LifeTrip[]
  configurations: Record<string, string>
  terrainInputs: Record<string, TerrainInputs>
  shortlist: string[]
  activeVehicle: string // variant ID
  activeTripId: string
  scenario: Scenario

  // Routing state (not persisted)
  routing: boolean

  // Actions
  setOrigin: (place: Place | null) => void
  setTrips: (trips: LifeTrip[] | ((prev: LifeTrip[]) => LifeTrip[])) => void
  setConfigurations: (configs: Record<string, string>) => void
  setTerrainInputs: (
    inputs:
      | Record<string, TerrainInputs>
      | ((prev: Record<string, TerrainInputs>) => Record<string, TerrainInputs>)
  ) => void
  setShortlist: (shortlist: string[]) => void
  setActiveVehicle: (variantId: string) => void
  setActiveTripId: (id: string) => void
  setScenario: (scenario: Scenario | ((prev: Scenario) => Scenario)) => void

  // Trip actions
  addTrip: (trip: LifeTrip) => void
  updateTrip: (id: string, updates: Partial<LifeTrip>) => void
  removeTrip: (id: string) => void
  setTripRoute: (id: string, route: RoadRoute | null) => void
  setTripElevation: (id: string, elevation: ElevationProfile) => void
  setTripError: (id: string, error: string) => void
  setTripLoading: (id: string) => void
  clearTripErrors: () => void

  // Routing state
  setRouting: (routing: boolean) => void

  // Get snapshot for saving
  getSnapshot: () => WorkspaceSnapshot
}

const initialData = readWorkspace()
const initialSnapshot = initialData.snapshot

export const useWorkspaceStore = create<WorkspaceState>()(
  subscribeWithSelector((set, get) => ({
    // Initial state from storage
    origin: initialSnapshot.origin,
    trips: initialSnapshot.trips,
    configurations: initialSnapshot.configurations,
    terrainInputs: initialSnapshot.terrainInputs,
    shortlist: initialSnapshot.shortlist,
    activeVehicle: initialSnapshot.activeVehicle,
    activeTripId: initialSnapshot.activeTripId,
    scenario: initialSnapshot.scenario,

    routing: false,

    // Basic setters
    setOrigin: (origin) => set({ origin }),

    setTrips: (trips) =>
      set((state) => ({
        trips: typeof trips === 'function' ? trips(state.trips) : trips
      })),

    setConfigurations: (configurations) => set({ configurations }),

    setTerrainInputs: (inputs) =>
      set((state) => ({
        terrainInputs:
          typeof inputs === 'function' ? inputs(state.terrainInputs) : inputs
      })),

    setShortlist: (shortlist) => set({ shortlist }),

    setActiveVehicle: (activeVehicle) => set({ activeVehicle }),

    setActiveTripId: (activeTripId) => set({ activeTripId }),

    setScenario: (scenario) =>
      set((state) => ({
        scenario:
          typeof scenario === 'function' ? scenario(state.scenario) : scenario
      })),

    // Trip actions
    addTrip: (trip) =>
      set((state) => ({
        trips: [...state.trips, trip]
      })),

    updateTrip: (id, updates) =>
      set((state) => ({
        trips: state.trips.map((trip) =>
          trip.id === id ? { ...trip, ...updates } : trip
        )
      })),

    removeTrip: (id) =>
      set((state) => ({
        trips: state.trips.filter((trip) => trip.id !== id)
      })),

    setTripRoute: (id, route) =>
      set((state) => ({
        trips: state.trips.map((trip) =>
          trip.id === id
            ? {
                ...trip,
                route,
                status: route ? ('ready' as const) : ('idle' as const),
                error: undefined
              }
            : trip
        )
      })),

    setTripElevation: (id, elevation) =>
      set((state) => ({
        trips: state.trips.map((trip) =>
          trip.id === id && trip.route
            ? { ...trip, route: { ...trip.route, elevation } }
            : trip
        )
      })),

    setTripError: (id, error) =>
      set((state) => ({
        trips: state.trips.map((trip) =>
          trip.id === id ? { ...trip, status: 'error' as const, error } : trip
        )
      })),

    setTripLoading: (id) =>
      set((state) => ({
        trips: state.trips.map((trip) =>
          trip.id === id
            ? { ...trip, status: 'loading' as const, error: undefined }
            : trip
        )
      })),

    clearTripErrors: () =>
      set((state) => ({
        trips: state.trips.map((trip) =>
          trip.status === 'error'
            ? { ...trip, status: 'idle' as const, error: undefined }
            : trip
        )
      })),

    // Routing state
    setRouting: (routing) => set({ routing }),

    // Get snapshot for saving
    getSnapshot: (): WorkspaceSnapshot => {
      const state = get()
      return {
        version: 1,
        origin: state.origin,
        trips: state.trips,
        configurations: state.configurations,
        terrainInputs: state.terrainInputs,
        shortlist: state.shortlist,
        activeVehicle: state.activeVehicle,
        activeTripId: state.activeTripId,
        scenario: state.scenario
      }
    }
  }))
)

// Auto-save to localStorage when persisted state changes
let saveTimeout: ReturnType<typeof setTimeout> | null = null

useWorkspaceStore.subscribe(
  (state) => ({
    origin: state.origin,
    trips: state.trips,
    configurations: state.configurations,
    terrainInputs: state.terrainInputs,
    shortlist: state.shortlist,
    activeVehicle: state.activeVehicle,
    activeTripId: state.activeTripId,
    scenario: state.scenario
  }),
  () => {
    // Debounce saves to avoid excessive writes
    if (saveTimeout) clearTimeout(saveTimeout)
    saveTimeout = setTimeout(() => {
      saveWorkspace(useWorkspaceStore.getState().getSnapshot())
    }, 100)
  },
  { equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) }
)

// Convenience hooks for common state slices
export const useOrigin = () => useWorkspaceStore((s) => s.origin)
export const useTrips = () => useWorkspaceStore((s) => s.trips)
export const useShortlist = () => useWorkspaceStore((s) => s.shortlist)
export const useActiveVehicle = () => useWorkspaceStore((s) => s.activeVehicle)
export const useScenario = () => useWorkspaceStore((s) => s.scenario)
export const useRouting = () => useWorkspaceStore((s) => s.routing)

// Ready trips selector
export const useReadyTrips = () =>
  useWorkspaceStore((s) => s.trips.filter((t) => t.status === 'ready'))
