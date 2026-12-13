/** The size FastPAN2 films in, so a photo is cut to it once and looks the same in every clip. */
const WIDTH = 1248
const HEIGHT = 704
const QUALITY = 0.88

export interface Photo {
  readonly id: string
  readonly preview: string
  readonly base64: string
}

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch {
    // Chrome cannot open HEIC photos from an iPhone. The local server converts them.
    const answer = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file })
    if (!answer.ok) throw new Error(`${file.name} is not a photo the game can open. Use JPEG, PNG or HEIC.`)
    return createImageBitmap(await answer.blob())
  }
}

/** Cuts the middle out of a photo. Drawing it again also drops its location and other hidden data. */
export async function preparePhoto(file: File): Promise<Photo> {
  const bitmap = await decode(file)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const scale = Math.max(WIDTH / bitmap.width, HEIGHT / bitmap.height)
  const [width, height] = [bitmap.width * scale, bitmap.height * scale]
  canvas.getContext('2d')?.drawImage(bitmap, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height)
  bitmap.close()
  const preview = canvas.toDataURL('image/jpeg', QUALITY)
  return { id: crypto.randomUUID(), preview, base64: preview.slice(preview.indexOf(',') + 1) }
}
