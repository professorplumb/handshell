/**
 * Runs in the background while one conversation is connected. Collects signed
 * messages from our server and queues them in Codex.
 */
import { Bridge } from './bridge-loop.js'
import { Runs } from './runs.js'

const link = JSON.parse(process.env.HANDSHELL_LINK)
delete process.env.HANDSHELL_LINK

await new Bridge({ ...link, runs: new Runs(process.env.PLUGIN_DATA) }).run()
process.exit()
