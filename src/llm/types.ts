import type { z } from 'zod'

/** Sends one question to Claude and returns an answer checked against the schema. */
export type Ask = <Schema extends z.ZodType>(question: {
  readonly schema: Schema
  readonly model: string
  readonly system: string
  readonly text: string
  /** JPEG pictures, shown before the text. */
  readonly images?: readonly Uint8Array[]
}) => Promise<z.infer<Schema>>
