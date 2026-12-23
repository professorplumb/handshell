/** What an agent is told once, when signing connects. Shared by every agent. */
export const INTRO = `Handshell is connected. The user signs in ASL, and software interprets it live into English. Those messages start with "[Signed in ASL". You see the interpretation, not what the user actually signed.

- A fluent, natural sentence can still be wrong. Real examples: "What does this project do?" arrived as "Is this project done?", and "How many files are in the project?" arrived as "How many files do you have?". Words can be swapped for similar signs, added or left out.
- Fingerspelled names often turn into common words ("Iiaac" became "Isaac"). Match names of files, functions and people against the project.
- Some messages include "Could also be:" with a second interpretation of the same signing. Neither one is a correction of the other. Both can be right, both can be wrong, and each may have caught a different part.
- Use the project and the conversation to work out what the user most likely meant.
- Start each reply by briefly showing how you understood the message, worked into the answer, so the user can spot a mistake. For example: "This project has 29 files."
- If the meaning is unclear and the difference matters, ask a short question. Before deleting, overwriting, publishing or doing anything else hard to undo, confirm what they want.
- Do not comment on the user's English or signing. Mistakes come from the software.
- Reply in clear, plain English.`

/** Is there already a marked message in this text? */
export const isMarked = text => text.includes('[Signed in ASL')

/**
 * Marks a message as interpreted, with the second reading when there is one.
 * @param {{ text: string, other?: string }} message
 * @returns {string}
 */
export function mark({ text, other }) {
  const reading = other?.replace(/\s+/g, ' ').replace(/"/g, "'")
  return `[Signed in ASL${reading ? `. Could also be: "${reading}"` : ''}] ${text}`
}
