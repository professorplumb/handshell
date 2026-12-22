import { save } from './log.js'

const $ = id => document.getElementById(id)

/** Practice mode's list: every phrase is kept until the person clears it. */
export class Phrases {
  #items = JSON.parse(localStorage.getItem('results') ?? '[]')

  constructor() {
    for (const item of this.#items) this.#addRow(item)
    $('export').onclick = () => save('handshell-results.txt', this.#items.map(describe).join('\n') + '\n')
    $('clear').onclick = () => {
      if (!confirm('Delete all phrases on this computer?')) return
      this.#items = []
      $('list').replaceChildren()
      this.#changed()
    }
    this.#changed()
  }

  /** `live` is the last text shown while signing, which can beat the final one. */
  add(translation, live = '') {
    const item = { translation, live: isSame(translation, live) ? '' : live, isLiveRight: false, isRight: null, meant: '', at: new Date().toISOString() }
    this.#items.push(item)
    this.#addRow(item)
    this.#changed()
  }

  #changed() {
    localStorage.setItem('results', JSON.stringify(this.#items))
    const right = this.#items.filter(item => item.isRight).length
    const marked = this.#items.filter(item => item.isRight !== null).length
    $('phrases').hidden = !this.#items.length
    $('score').textContent = marked ? `(${right} of ${marked} right)` : ''
  }

  // Only adds a row, so a new phrase never disturbs what someone is typing.
  #addRow(item) {
    const row = $('phrase-row').content.firstElementChild.cloneNode(true)
    const [right, wrong, liveRight] = row.querySelectorAll('button')
    const meant = row.querySelector('label')
    const input = row.querySelector('input')
    const draw = () => {
      right.setAttribute('aria-pressed', item.isRight === true)
      wrong.setAttribute('aria-pressed', item.isRight === false && !item.isLiveRight)
      liveRight.setAttribute('aria-pressed', !!item.isLiveRight)
      meant.hidden = item.isRight !== false || !!item.isLiveRight
    }
    const mark = (isRight, isLiveRight = false) => {
      Object.assign(item, { isRight, isLiveRight })
      draw()
      this.#changed()
    }
    row.querySelector('p').textContent = item.translation
    row.querySelector('.live').textContent = `Live version: ${item.live}`
    row.querySelector('.live').hidden = liveRight.hidden = !item.live
    input.value = item.meant
    input.oninput = () => { item.meant = input.value; this.#changed() }
    right.onclick = () => mark(true)
    wrong.onclick = () => { mark(false); input.focus() }
    liveRight.onclick = () => mark(false, true)
    draw()
    $('list').prepend(row)
  }
}

const plain = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const isSame = (a, b) => !plain(b) || plain(a) === plain(b)

function describe({ at, translation, live, isRight, isLiveRight, meant }) {
  const verdict = isRight === null ? 'NOT MARKED' : isRight ? 'RIGHT' : 'WRONG'
  const notes = [
    isRight === false && !isLiveRight && meant && `signed: ${meant}`,
    live && `live version${isLiveRight ? ', RIGHT' : ''}: ${live}`,
  ].filter(Boolean)
  return `${at}  ${verdict}: ${translation}${notes.map(note => ` (${note})`).join('')}`
}
