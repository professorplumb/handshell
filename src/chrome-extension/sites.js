/**
 * The chat sites we support. The manifest lists the same addresses.
 * `inputs` finds the chat box, most specific first: sites change their pages.
 * ChatGPT has two: a rich text editor and a plain <textarea>.
 */
const ANY_TEXTBOX = '[contenteditable="true"][role="textbox"]'

export const SITES = [
  { name: 'Claude', origin: 'https://claude.ai', inputs: ['.ProseMirror[contenteditable="true"]', ANY_TEXTBOX] },
  { name: 'ChatGPT', origin: 'https://chatgpt.com', inputs: ['#prompt-textarea', '#mobile-composer-prompt', '.ProseMirror[contenteditable="true"]', ANY_TEXTBOX, 'textarea[name="prompt"]'] },
  { name: 'Gemini', origin: 'https://gemini.google.com', inputs: ['rich-textarea .ql-editor[contenteditable="true"]', ANY_TEXTBOX] },
]

/** Tabs we have no access to have no `url`, so they count as unsupported. */
export function siteFor(url) {
  const origin = URL.canParse(url) ? new URL(url).origin : ''
  return SITES.find(site => site.origin === origin) ?? null
}
