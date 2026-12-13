/** Real advice, each with the fire service or agency that gives it. Checked on their pages in December 2026. */
export const ADVICE = {
  low: { kind: 'do', text: 'Crawl under the smoke', source: 'Ready.gov', url: 'https://www.ready.gov/home-fires' },
  hot_door: { kind: 'dont', text: 'Door hot? Leave it shut', source: 'Ready.gov', url: 'https://www.ready.gov/home-fires' },
  seal: { kind: 'do', text: 'Trapped? Seal the door with towels or tape', source: 'NFPA', url: 'https://www.nfpa.org/education-and-research/home-fire-safety/escape-planning' },
  close: { kind: 'do', text: 'Close doors behind you. It slows the fire', source: 'NFPA', url: 'https://www.nfpa.org/education-and-research/home-fire-safety/escape-planning' },
  call: { kind: 'do', text: 'Call and say exactly where you are', source: 'NFPA', url: 'https://www.nfpa.org/education-and-research/home-fire-safety/escape-planning' },
  signal: { kind: 'do', text: 'Wave a light or a bright cloth at the window', source: 'NFPA', url: 'https://www.nfpa.org/education-and-research/home-fire-safety/escape-planning' },
  lift: { kind: 'dont', text: 'Take the stairs, not the elevator', source: 'U.S. Fire Administration', url: 'https://www.usfa.fema.gov/prevention/home-fires/prepare-for-fire/home-fire-escape-plans/' },
  two_ways: { kind: 'do', text: 'Know two ways out of every room', source: 'NFPA', url: 'https://www.nfpa.org/education-and-research/home-fire-safety/escape-planning' },
  stay_out: { kind: 'dont', text: 'Get out and stay out. Leave your things', source: 'Cheshire Fire', url: 'https://cheshirefire.gov.uk/your-safety/home-safety/electrical-fire-safety' },
  no_water: { kind: 'dont', text: 'No water on an electrical fire', source: 'Cheshire Fire', url: 'https://cheshirefire.gov.uk/your-safety/home-safety/electrical-fire-safety' },
  power: { kind: 'do', text: 'Pull the plug, only if it is safe', source: 'Cheshire Fire', url: 'https://cheshirefire.gov.uk/your-safety/home-safety/electrical-fire-safety' },
} as const
export type AdviceId = keyof typeof ADVICE

/** What a move is about. The first pattern that fits decides. */
const TOPICS: readonly (readonly [RegExp, AdviceId])[] = [
  [/elevator|\blift\b/i, 'lift'],
  [/\bwater\b|pour/i, 'no_water'],
  [/plug|power|fuse|breaker|switch off/i, 'power'],
  [/laptop|your things|belongings|\bbag\b|go back for|kitchen fire|fight the fire/i, 'stay_out'],
  [/crawl|\blow\b|floor plan|under the smoke/i, 'low'],
  [/\bcall\b|911|112|phone on speaker|alarm/i, 'call'],
  [/signal|wave|flash|light at/i, 'signal'],
  [/seal|block|towel|blanket|gap/i, 'seal'],
  [/\brun\b|stand up|through the smoke|ram/i, 'low'],
  [/front door|force|kick/i, 'hot_door'],
  [/close/i, 'close'],
]
const BY_FLOOR_PLAN = /floor plan|exit sign|map/i

export const topicOf = (input: string): AdviceId | null =>
  BY_FLOOR_PLAN.test(input) ? 'two_ways' : TOPICS.find(([pattern]) => pattern.test(input))?.[1] ?? null
