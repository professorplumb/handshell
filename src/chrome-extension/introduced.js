/**
 * Which chats need no introduction: it was sent there, or the person closed it.
 * Sites don't always keep a whole chat on the page, so looking there isn't enough.
 * Only chat addresses are kept, on this computer.
 */
const NAME = 'introduced'
const MAX_CHATS = 300

/** A chat's own address, or null, as on a "new chat" page, which has no id yet. */
export function chatId(url) {
  if (!URL.canParse(url)) return null // A tab we have no access to.
  const { origin, pathname } = new URL(url)
  return /\/[0-9a-f-]{12,}\/?$/i.test(pathname) ? origin + pathname.replace(/\/$/, '') : null
}

export class Introduced {
  #storage
  #chats
  #last = null
  #isNewChatDone = false

  constructor(storage = localStorage) {
    this.#storage = storage
    this.#chats = new Set(JSON.parse(storage.getItem(NAME) ?? '[]'))
  }

  /** Call when the tab's address may have changed. */
  follow(url) {
    if (url === this.#last) return
    const isFromNewChat = this.#last && !chatId(this.#last)
    this.#last = url
    // A new chat gets its address after the first message.
    if (isFromNewChat && this.#isNewChatDone && chatId(url)) this.add()
    this.#isNewChatDone = false
  }

  has() {
    return chatId(this.#last) ? this.#chats.has(chatId(this.#last)) : this.#isNewChatDone
  }

  add() {
    const id = chatId(this.#last)
    if (!id) {
      this.#isNewChatDone = true
      return
    }
    this.#chats.delete(id)
    this.#chats.add(id)
    this.#storage.setItem(NAME, JSON.stringify([...this.#chats].slice(-MAX_CHATS)))
  }
}
