import { API } from './session-config.js'

/** One Sign-Speak real-time session: camera in, translation events out. */
export class SignSpeak {
  #pc = null
  #events = null
  #callUrl = null
  #secret = null
  #candidates = []
  #trickling = Promise.resolve()
  #isClosed = false

  constructor({ stream, onEvent, onClose, log = () => {} }) {
    Object.assign(this, { stream, onEvent, onClose, log })
  }

  async open({ client_secret, ice_servers }) {
    this.#secret = client_secret.value
    const pc = (this.#pc = new RTCPeerConnection({ iceServers: ice_servers ?? [] }))
    this.#events = pc.createDataChannel('sign-speak-events')
    this.#events.onmessage = e => this.#receive(e.data)
    this.#events.onclose = () => this.close('connection_lost')
    pc.onconnectionstatechange = () => {
      this.log({ type: 'connection', state: pc.connectionState })
      if (pc.connectionState === 'failed') this.close('connection_lost')
    }
    pc.onicecandidate = ({ candidate }) => {
      this.#candidates.push(candidate)
      this.#trickle()
    }

    // Sign-Speak reads the first section as audio, even with no microphone.
    pc.addTransceiver('audio')
    pc.addTrack(this.stream.getVideoTracks()[0], this.stream)
    await pc.setLocalDescription(await pc.createOffer())

    const response = await fetch(`${API}/realtime/calls`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.#secret}`, 'Content-Type': 'application/sdp' },
      body: pc.localDescription.sdp,
    })
    this.log({ type: 'call', status: response.status })
    if (response.status !== 201) {
      const { error } = await response.json().catch(() => ({}))
      throw new Error(error?.code ?? `call_failed_${response.status}`)
    }
    this.#callUrl = new URL(response.headers.get('Location'), API)
    const answer = await response.text()
    if (this.#isClosed) return this.#hangUp()
    await pc.setRemoteDescription({ type: 'answer', sdp: answer })
    this.#trickle()
  }

  #receive(data) {
    const event = JSON.parse(data)
    this.onEvent(event)
    if (event.type === 'error' && event.fatal) this.close(event.error?.code ?? 'session_ended')
    if (event.type === 'session.ended') this.close(event.reason)
  }

  // Sends new network candidates as an SDP fragment (RFC 8840).
  #trickle() {
    if (!this.#callUrl || !this.#candidates.length) return
    const byMid = new Map()
    let isLast = false
    for (const c of this.#candidates.splice(0)) {
      if (!c?.candidate) isLast = true
      else byMid.set(c.sdpMid, [...(byMid.get(c.sdpMid) ?? []), `a=${c.candidate}`])
    }
    const lines = []
    for (const [mid, candidates] of byMid) {
      const kind = this.#pc.getTransceivers().find(t => t.mid === mid)?.receiver.track.kind ?? 'audio'
      lines.push(`m=${kind} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${mid}`, ...candidates)
    }
    if (isLast) lines.push('a=end-of-candidates')
    // One at a time: "end of candidates" must not overtake the candidates.
    const body = lines.join('\r\n') + '\r\n'
    this.#trickling = this.#trickling.then(() => this.#sendCandidates(body))
  }

  async #sendCandidates(body, isRetry = false) {
    if (this.#isClosed) return
    const response = await fetch(this.#callUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${this.#secret}`,
        'Content-Type': 'application/trickle-ice-sdpfrag',
      },
      body,
      signal: AbortSignal.timeout(5000),
    }).catch(() => null)
    if (response?.ok || this.#isClosed) return
    this.log({ type: 'candidates_refused', status: response?.status ?? 0 })
    if (!isRetry) await this.#sendCandidates(body, true)
  }

  /** How many video frames have gone out, or null if that isn't known. */
  async framesSent() {
    const stats = await this.#pc?.getStats?.().catch(() => null)
    for (const item of stats?.values() ?? []) {
      if (item.type === 'outbound-rtp' && item.kind === 'video') return item.framesSent ?? null
    }
    return null
  }

  send(type, fields = {}) {
    if (this.#events?.readyState !== 'open') return
    this.#events.send(JSON.stringify({ ...fields, type, event_id: crypto.randomUUID() }))
  }

  #hangUp() {
    if (!this.#callUrl) return
    fetch(this.#callUrl, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.#secret}` },
      keepalive: true,
    }).catch(() => {})
  }

  close(reason = 'closed') {
    if (this.#isClosed) return
    this.#isClosed = true
    this.#hangUp()
    this.#pc?.close()
    this.onClose(reason)
  }
}
