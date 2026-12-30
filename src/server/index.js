import { createApp } from './app.js'

const { PORT = 3000, SIGN_SPEAK_API_KEY, INVITE_CODE } = process.env
const server = createApp({ apiKey: SIGN_SPEAK_API_KEY, inviteCode: INVITE_CODE })

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Handshell ASL is listening on port ${PORT}`)
  if (!SIGN_SPEAK_API_KEY || !INVITE_CODE) {
    console.log('Invite codes are off: set SIGN_SPEAK_API_KEY and INVITE_CODE to turn them on.')
  }
})

process.on('SIGTERM', () => {
  server.close(() => process.exit(0))
  server.closeAllConnections()
})
