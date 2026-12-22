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

  add(translation) {
    const item = { translation, isRight: null, meant: '', at: new Date().toISOString() }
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
    const [right, wrong] = row.querySelectorAll('button')
    const meant = row.querySelector('label')
    const input = row.querySelector('input')
    const draw = () => {
      right.setAttribute('aria-pressed', item.isRight === true)
      wrong.setAttribute('aria-pressed', item.isRight === false)
      meant.hidden = item.isRight !== false
    }
    const mark = isRight => {
      item.isRight = isRight
      draw()
      this.#changed()
    }
    row.querySelector('p').textContent = item.translation
    input.value = item.meant
    input.oninput = () => { item.meant = input.value; this.#changed() }
    right.onclick = () => mark(true)
    wrong.onclick = () => { mark(false); input.focus() }
    draw()
    $('list').prepend(row)
  }
}

function describe({ at, translation, isRight, meant }) {
  const verdict = isRight === null ? 'NOT MARKED' : isRight ? 'RIGHT' : 'WRONG'
  return `${at}  ${verdict}: ${translation}${isRight === false && meant ? ` (signed: ${meant})` : ''}`
}
