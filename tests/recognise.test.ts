import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { recognise } from '../src/level/examples.ts'
import { kitchen } from '../src/level/stories/kitchen.ts'
import { yessf } from '../src/level/stories/yessf.ts'
import { runTool } from '../src/video/ffmpeg.ts'

const stored = async (name: string, numbers: readonly number[]) => Promise.all(numbers.map((n) => readFile(`public/places/${name}/${n}.jpg`)))
const encodedAgain = (photo: Uint8Array) => runTool('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-q:v', '9', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], photo)

describe('photos the game already has a level for', () => {
  it('are known in any order and after the browser has encoded them again', async () => {
    const photos = await Promise.all((await stored('yessf', [3, 1, 4, 2])).map(encodedAgain))
    expect((await recognise(photos))?.story).toBe(yessf)
    expect((await recognise(await stored('kitchen', [2, 1])))?.story).toBe(kitchen)
  })
  it('are not mixed up with other photos', async () => {
    expect(await recognise(await stored('yessf', [1, 2, 3]))).toBeNull()
    expect(await recognise(await stored('yessf', [1, 2, 3, 3]))).toBeNull()
    expect(await recognise(await stored('yessf', [1, 2]))).toBeNull()
    expect(await recognise([Buffer.from('x'), Buffer.from('y')])).toBeNull()
  })
})
