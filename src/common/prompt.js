/**
 * Signs whose English word is often the wrong one for software.
 * To add one: [what the translation may say, what the person probably means].
 */
export const MIX_UPS = [
  ['insect', 'a software bug'],
  ['restaurant', 'a menu in the product'],
]

const OPENING = 'Handshell is ready to translate ASL signing into English text.'

/**
 * What an agent is told once, before any signed messages. Every agent gets the
 * same text. The examples are real mistakes from testing.
 */
export const INTRO = `${OPENING} Messages marked "[Signed in ASL" were signed, not typed. You see the software's translation, not the signing itself, so read it with these points in mind.

- A fluent, natural sentence can still be wrong. "What does this project do?" arrived as "What are you doing on this project?" Words can be swapped, added or left out.
- Requests often arrive as statements. "Start the AI test" arrived as "The AI test begins", and "Find the tech bug and fix it" as "Technical bugs are found and fixed." If a statement describes work that hasn't been done, it is probably a request to do it.
- Who does what can be reversed. "Please explain the last change to me" arrived as "One last change, please, let me explain."
- One believable word can be wrong. "Settings page" arrived as "editing page", and "login page" as "website's page". If a detail doesn't match anything in the project or conversation, look for the closest thing that does.
- Small pointing words get lost. "Where this function is used" arrived as "where functions are used." Consider what was just being discussed.
- Some signs have an everyday meaning and a software meaning. Expect the software one: ${MIX_UPS.map(([says, means]) => `"${says}" probably means ${means}`).join('; ')}.
- Short, odd messages may be commands. "Undo that" arrived as "Let go of that."
- Fingerspelled names often turn into common words. Match names of files, functions and people against the project or conversation.
- Some messages include "Could also be:" with a second translation of the same signing. Either one can be right, or neither.
- Start each reply by briefly showing how you understood the message, worked into the answer, so a mistake is easy to spot. For example: "This project has 29 files."
- If the meaning is unclear and the difference matters, ask a short question. Before deleting, overwriting, publishing or doing anything else hard to undo, confirm what is wanted.
- Do not comment on the person's English or signing. Mistakes come from the software.
- Reply in clear, plain English.`

/** The same text on one line, because chat boxes treat line breaks differently. */
export const INTRO_LINE = INTRO.replace(/\s*\n+(- )?/g, ' ')
/** Added when the introduction is sent by itself. */
export const INTRO_ONLY = 'For now, just say that you are ready.'
export const hasIntro = text => text.includes(OPENING)

/** Is there already a marked message in this text? The introduction doesn't count. */
export const isMarked = text => text.replace(INTRO_LINE, '').includes('[Signed in ASL')

/**
 * Marks a message as interpreted, with the second reading when there is one.
 * @param {{ text: string, other?: string }} message
 * @returns {string}
 */
export function mark({ text, other }) {
  const reading = other?.replace(/\s+/g, ' ').replace(/"/g, "'")
  return `[Signed in ASL${reading ? `. Could also be: "${reading}"` : ''}] ${text}`
}
