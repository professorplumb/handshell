// src/chrome-extension/permission.js
var again = document.getElementById("again");
async function ask() {
  again.hidden = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((track) => track.stop());
    window.close();
  } catch (error) {
    document.getElementById("message").textContent = error.name === "NotFoundError" ? "No camera was found. Connect one, then ask again." : "The camera is not allowed yet. If Chrome no longer asks, click the icon at the left of the address bar to change it.";
    again.hidden = false;
  }
}
again.onclick = ask;
void ask();
