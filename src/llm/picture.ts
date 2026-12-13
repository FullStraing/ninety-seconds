export const pictureBlock = (jpeg: Uint8Array) => ({
  type: 'image' as const,
  source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: Buffer.from(jpeg).toString('base64') },
})
