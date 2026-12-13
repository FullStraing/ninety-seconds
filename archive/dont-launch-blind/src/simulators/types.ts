import type { Plan } from '../domain/schemas.ts'

export interface StartImage {
  readonly bytes: Uint8Array
  readonly mime: 'image/png' | 'image/jpeg' | 'image/webp'
}

export interface SimulationRequest {
  readonly plan: Plan
  readonly prompt: string
  readonly seconds: number
  readonly seed: number
  readonly image: StartImage | null
}

export interface Simulator {
  readonly name: string
  simulate(request: SimulationRequest): Promise<Uint8Array>
}
