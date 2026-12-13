import { access, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { CLIP_KEYS } from '../src/engine/types.ts'
import { createStoredGames } from '../src/server/stored.ts'
import { PREPARED, storedClip, VARIANTS } from '../src/video/scenes.ts'

async function play(...moves: string[]) {
  const games = createStoredGames()
  const { id } = games.start()
  const clips: string[] = []
  for (const [index, move] of moves.entries()) {
    await games.preview(id, move)
    games.commit(id)
    clips.push((await games.clip(id, index + 1)).path)
  }
  return { games, id, clips }
}

describe('the web edition', () => {
  it('has a file and a poster for every stored clip', async () => {
    await Promise.all([...CLIP_KEYS, ...VARIANTS, ...PREPARED].map((name) => Promise.all([access(`public/clips/${name}.mp4`), access(`public/posters/${name}.jpg`)])))
  })
  it('stays in the room the player is in', async () => {
    expect((await play('take the stairs', 'crawl', 'wait')).clips).toEqual(['/clips/fire-door.mp4', '/clips/crawl_low-hallway.mp4', '/clips/wait-hallway.mp4'])
    expect(storedClip('wait', 'bedroom', true)).toBe('wait-bedroom_open')
    expect(storedClip('wait', 'bedroom', false)).toBe('wait')
  })
  it('plays to the end and writes the report without a server', async () => {
    const { games, id } = await play('smash the window', 'climb to the balcony', 'shout for help', 'wait')
    expect(() => games.finish(id)).toThrow('over')
    expect(await games.still(id, 1)).toMatch(/three-fast\.mp4$/)
  })
  it('loads no Node modules in the browser', async () => {
    for (const file of ['server/stored', 'server/game', 'video/scenes', 'engine/state', 'engine/parser', 'report/fire', 'engine/complications'])
      expect(await readFile(`src/${file}.ts`, 'utf8')).not.toContain("from 'node:")
  })
})
