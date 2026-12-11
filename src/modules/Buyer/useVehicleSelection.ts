/**
 * Hook for managing vehicle shortlist selection and configuration.
 */
import { useCallback } from 'react'
import type { CarVariant } from '../../types'
import type { VehicleOption, Scenario } from './types'
import { estimateFit, fullRange } from './estimates'
import type { RoadRoute } from './types'

interface UseVehicleSelectionProps {
  shortlist: string[]
  setShortlist: React.Dispatch<React.SetStateAction<string[]>>
  setConfigurations: React.Dispatch<
    React.SetStateAction<Record<string, string>>
  >
  activeVehicle: string
  setActiveVehicle: (id: string) => void
  setNotice: (notice: string) => void
}

interface UseVehicleSelectionResult {
  toggleCar: (option: VehicleOption) => void
  configureCar: (option: VehicleOption, variant: CarVariant) => void
  suggestCars: (
    options: VehicleOption[],
    filtered: VehicleOption[],
    readyTrips: { route: RoadRoute }[],
    scenario: Scenario
  ) => void
}

export function useVehicleSelection({
  shortlist,
  setShortlist,
  setConfigurations,
  activeVehicle,
  setActiveVehicle,
  setNotice
}: UseVehicleSelectionProps): UseVehicleSelectionResult {
  const toggleCar = useCallback(
    (option: VehicleOption) => {
      const id = option.variant.id
      if (shortlist.includes(id)) {
        setShortlist((previous) => previous.filter((value) => value !== id))
        return
      }
      if (shortlist.length >= 3) {
        setNotice(
          'You can compare three cars at a time. Remove one to add another.'
        )
        return
      }
      setShortlist((previous) => [...previous, id])
      setActiveVehicle(id)
      setNotice('')
    },
    [shortlist, setShortlist, setActiveVehicle, setNotice]
  )

  const configureCar = useCallback(
    (option: VehicleOption, variant: CarVariant) => {
      setConfigurations((previous) => ({
        ...previous,
        [option.car.id]: variant.id
      }))
      setShortlist((previous) =>
        previous.map((id) =>
          option.car.variants.some((candidate) => candidate.id === id)
            ? variant.id
            : id
        )
      )
      // Check if the current active car is being reconfigured
      const isActiveCarBeingConfigured = option.car.variants.some(
        (v) => v.id === activeVehicle
      )
      if (isActiveCarBeingConfigured) {
        setActiveVehicle(variant.id)
      }
    },
    [activeVehicle, setConfigurations, setShortlist, setActiveVehicle]
  )

  const suggestCars = useCallback(
    (
      options: VehicleOption[],
      filtered: VehicleOption[],
      readyTrips: { route: RoadRoute }[],
      scenario: Scenario
    ) => {
      const visibleCars = new Set(filtered.map((option) => option.car.id))
      const candidates = options
        .filter((option) => visibleCars.has(option.car.id))
        .sort((a, b) => {
          if (!readyTrips.length)
            return fullRange(b, scenario).range - fullRange(a, scenario).range
          const score = (option: VehicleOption) =>
            readyTrips.map((trip) => estimateFit(option, trip.route, scenario))
          const af = score(a)
          const bf = score(b)
          return (
            bf.filter((fit) => fit.status === 'reserve-met').length -
              af.filter((fit) => fit.status === 'reserve-met').length ||
            Math.min(...bf.map((fit) => fit.margin)) -
              Math.min(...af.map((fit) => fit.margin))
          )
        })
      const brands = new Set<string>()
      const picks: string[] = []
      for (const option of candidates) {
        if (brands.has(option.car.brand)) continue
        brands.add(option.car.brand)
        picks.push(option.variant.id)
        if (picks.length === 3) break
      }
      setShortlist(picks)
      setActiveVehicle(picks[0] ?? '')
      setNotice(
        'Suggestions prioritize estimated range margin, with one configuration per make. Price, retail availability, charging, and ownership costs are not ranked.'
      )
    },
    [setShortlist, setActiveVehicle, setNotice]
  )

  return {
    toggleCar,
    configureCar,
    suggestCars
  }
}
