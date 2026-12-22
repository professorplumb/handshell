// src/common/prompt.js
function mark({ text, other }) {
  const reading = other?.replace(/\s+/g, " ").replace(/"/g, "'");
  return `[Signed in ASL${reading ? `. Could also be: "${reading}"` : ""}] ${text}`;
}

// src/chrome-extension/panel.js
document.getElementById("example").textContent = mark({ text: "What can you help me with?" });
