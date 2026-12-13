import type { z } from 'zod'

/** Sends one question to Claude and returns an answer checked against the schema. */
export type Ask = <Schema extends z.ZodType>(question: {
  readonly schema: Schema
  readonly model: string
  readonly system: string
  readonly text: string
}) => Promise<z.infer<Schema>>
