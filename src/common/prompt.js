/**
 * Signs whose English word is often the wrong one for software.
 * To add one: [what the translation may say, what the person probably means].
 */
export const MIX_UPS = [
  ['insect', 'a software bug'],
  ['restaurant', 'a menu in the product'],
  ['proposal', 'a prompt'],
  ['stimulate', 'to prompt'],
  ['station', 'a system'],
]

const OPENING = 'Handshell ASL is ready to translate ASL signing into English text.'

// Written for a model, so it is short. The examples are real mistakes from testing.
const RULES = `${OPENING} Messages marked "[Signed in ASL]" are machine translations of signing. They often read as fluent English and are still wrong, so work out the intent from the conversation and project before taking the words literally.

The person signs in ASL, a full language with its own grammar. Treat them as a fully capable communicator: odd or brief wording comes from the translation, not from them. Read each message as a whole, because a phrase may stand for one idea: "machines work with no people" may mean automation.

"[Edit]" is a correction that the person added to the message before it. Where they differ, follow the edit: "Where is the service menu? [Edit] Settings, not service" asks about the settings menu.

Common errors, as meant -> received:
- Requests and questions become statements or trail off: "Start the AI test" -> "The AI test begins". "Please tell me how to say 'What's your name?' in French" -> "Please tell me, I'm French, and your name is..."
- Roles and objects swap: "Please explain the last change to me" -> "One last change, please, let me explain". "Add a search box to the homepage" -> "Home pages are added to the search screen".
- One word is wrong but believable: "settings page" -> "editing page". "Undo that" -> "Let go of that".
- Opposites swap: "upload" -> "download".
- Words drop out: "where this function is used" -> "where functions are used".
- Fingerspelled names become common words.
- When the topic is software, an everyday sense replaces the technical one: ${MIX_UPS.map(([says, means]) => `"${says}" may mean ${means}`).join(', ')}.

How to respond:
- Work your interpretation into the start of the reply, so a mistake is easy to spot, such as "This project has 29 files."
- Match unclear words and names to the closest thing in the conversation or project.
- If two readings would lead to different answers, ask one short question. Confirm before doing anything hard to undo.
- Do not comment on the person's English or signing. Reply in clear English, without oversimplifying technical ideas.`

/** For Claude Code, whose messages can carry a second translation. */
export const INTRO = `${RULES}
- "[Signed in ASL. Could also be: ...]" adds a second translation of the same signing. Either, both or neither may be right.`

/** When an introduction is sent by itself. */
export const INTRO_ONLY = 'For now, just say that you are ready.'

const NOTE_TITLE = 'A note about my messages, from Handshell ASL:'

/**
 * For chat websites, where the person sees it too. So it is short, comes after
 * their first message, and speaks for them.
 */
export const INTRO_NOTE = `${NOTE_TITLE}

"[Signed in ASL]" marks a machine translation of my signing. It can read as fluent English and still be wrong, so work out what I mean from our conversation.

Common mistakes: questions turn into statements, opposites swap ("upload" becomes "download"), spelled-out names become common words, and software terms get an everyday meaning ("insect" for a bug).

"[Edit]" marks my correction. Follow it over the text before it.

Show how you understood me as you start your reply. If two readings would lead to different answers, ask me one short question. Please don't comment on my English or signing.`

const squash = text => text.replace(/\s+/g, ' ')
/** Also finds the longer one that earlier versions sent. */
export const hasIntro = text => [OPENING, NOTE_TITLE].some(start => squash(text).includes(start))

/** Is there already a marked message in this text? The introduction doesn't count. */
export const isMarked = text => squash(text).replace(squash(INTRO_NOTE), '').includes('[Signed in ASL')

/**
 * Marks a message as interpreted, with the second reading when there is one.
 * @param {{ text: string, other?: string }} message
 * @returns {string}
 */
export function mark({ text, other }) {
  const reading = other?.replace(/\s+/g, ' ').replace(/"/g, "'")
  return `[Signed in ASL${reading ? `. Could also be: "${reading}"` : ''}] ${text}`
}
