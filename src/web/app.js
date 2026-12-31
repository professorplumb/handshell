import { access, agent, api, isPractice, mint } from './access.js'
import { Phrases } from './phrases.js'
import { explain } from '../common/reasons.js'
import { startReviewBox } from '../common/review-box.js'
import { isSigningOn } from '../common/state.js'
import { startSetup, startStudio } from '../common/studio.js'

const $ = id => document.getElementById(id)

const { app, hands, say, turnOff } = startStudio({ mint, usesKey: access.usesKey, onAccessProblem: reason => setup.reset(explain(reason)) })
const setup = startSetup({ ...access, turnOff })
setup.show(access.has())

if (isPractice) practice()
else sendToAgent()

/** The box keeps the last phrase until new words arrive. The list keeps them all. */
function practice() {
  const phrases = new Phrases()
  let last = ''
  $('text').readOnly = true
  app.subscribe(({ state, event }) => {
    if (state === 'reviewing') app.dispatch('reviewed') // Nothing is sent, so there's no countdown.
    if (['phrase', 'translated'].includes(event.type) && event.text.trim()) {
      last = event.text.trim()
      phrases.add(last, event.live)
    }
    if (state === 'reading' && event.text) $('text').value = event.text
    else if (state !== 'reading') $('text').value = last
  })
}

function sendToAgent() {
  startReviewBox({
    app,
    hands,
    say,
    action: () => 'Sending',
    describeOther: other => `${agent.model} will also see the live version: ${other}`,
    send,
  })

  async function send(text, other) {
    try {
      const { id } = await api('/api/messages', { method: 'POST', body: JSON.stringify({ text, other }) })
      say(`Sent: ${text}`)
      void follow(id, text)
      return 'Sent'
    } catch (error) {
      throw new Error(error.message === 'not_connected'
        ? `${agent.name} is not connected. Type ${agent.command} in ${agent.name}.`
        : 'The message was not sent. Try again.')
    }
  }

  const PROGRESS = {
    started: text => `${agent.model} is working on: ${text}`,
    blocked: () => `${agent.name} is stopped. Type anything there, and your message will follow.`,
    failed: () => `${agent.name} did not accept the message. Try sending it again.`,
  }
  let following = 0

  async function follow(id, text) {
    following = id
    let shown = 'sent'
    for (let i = 0; i < 300 && following === id; i++) {
      await new Promise(resolve => setTimeout(resolve, 1000))
      const status = await api(`/api/status?id=${id}`).catch(() => null)
      if (!status?.state || status.state === shown || following !== id) continue
      shown = status.state
      say(PROGRESS[shown]?.(text) ?? '')
      if (shown === 'started' || shown === 'failed') return
    }
  }

  // The agent says when it ends. If that gets lost, being gone this long means the same.
  const GONE_MS = 60_000
  const GONE_CHECKS = 5 // So a computer that just woke up has time to connect again.
  let gone = null // Since when it has been gone, and for how many checks.
  let wasOnline = false

  async function checkLink() {
    const status = await api('/api/status').catch(() => null)
    if (isOver) return
    if (status?.online) {
      wasOnline = true
      gone = null
    } else if (status && wasOnline) {
      gone ??= { since: Date.now(), checks: 0 }
      if (++gone.checks >= GONE_CHECKS && Date.now() - gone.since > GONE_MS) return end()
    }
    $('link').textContent = status?.online ? `Connected to ${agent.name}` : `Waiting for ${agent.name}`
    $('link').className = `link ${status?.online ? 'on' : 'off'}`
  }

  /** Chrome slows down timers in a covered window, but not an answer from the server. */
  async function waitForEnd() {
    while (!isOver) {
      const answer = await api('/api/ended').catch(() => null)
      if (answer?.ended) return end()
      if (!answer) await new Promise(resolve => setTimeout(resolve, 3000))
    }
  }

  let isOver = false
  /** The agent's session is over, so nothing signed here could arrive. */
  function end() {
    if (isOver) return
    isOver = true
    clearInterval(checking)
    following = 0
    turnOff()
    window.close()
    // Chrome may refuse to close a window that a person opened as a tab.
    $('setup').hidden = $('studio').hidden = true
    $('ended').hidden = false
    $('link').textContent = 'Disconnected'
    $('link').className = 'link off'
  }
  $('ended').textContent = `${agent.name} is no longer connected. You can close this window. To sign again, type ${agent.command} in ${agent.name}.`
  const checking = setInterval(checkLink, 3000)
  void checkLink()
  void waitForEnd()
}
