import { z } from 'zod'
import { MAX_FUTURES } from './game.ts'

/** One action as { text }, or up to 3 to compare side by side as { texts }. Empty extra fields are dropped. */
export const OptionsSchema = z.object({
  text: z.string().optional(),
  texts: z.array(z.string()).max(10).optional(),
})
  .transform(({ text, texts }) => (texts ?? [text ?? '']).map((option) => option.trim()).filter((option) => option.length > 0))
  .pipe(z.array(z.string().max(200, 'Keep it under 200 characters')).min(1, 'Type what you do').max(MAX_FUTURES, `Propose up to ${MAX_FUTURES} actions`))
/** Which future DO IT takes. Without one, the only future there is. */
export const ChoiceSchema = z.object({ number: z.number().int().min(1).max(1000).optional() })
