/** Builds elements with text nodes only, so model output can never inject HTML. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter((child) => child !== null && child !== undefined))
  return node
}

export async function api(path, options) {
  const response = await fetch(path, options)
  const body = await response.json().catch(() => ({ success: false, error: 'The server sent an unreadable answer' }))
  if (!body.success) throw new Error(body.error)
  return body.data
}
