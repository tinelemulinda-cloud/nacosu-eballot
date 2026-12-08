// Motion graphics shared by the voter pages.
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const BOX = `<rect x="62" y="112" width="196" height="12" rx="6" fill="#F7F7F4"/><rect x="52" y="130" width="216" height="76" rx="14" fill="#3E9B3A"/>`;
const PAPER = `<rect x="122" y="40" width="76" height="92" rx="6" fill="#fff"/><path d="M134 60h34M134 76h46M134 92h28" stroke="#C9C9C2" stroke-width="5" stroke-linecap="round"/><path d="M172 104l7 7 12-14" fill="none" stroke="#E58A2B" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
// The ballot drops into the box. Call this only once the vote is safely recorded.
export function playDrop(words = "Your vote is in") {
  if (document.activeElement) document.activeElement.blur();
  if (calm()) return Promise.resolve();
  return new Promise((done) => {
    const o = document.createElement("div"); o.className = "mg-over"; o.setAttribute("role", "status");
    o.innerHTML = `<svg viewBox="0 0 320 220" aria-hidden="true"><clipPath id="mg-c2"><path d="M-100-400h520v512h-520z"/></clipPath><g clip-path="url(#mg-c2)"><g transform="translate(0 80)"><g class="mg-fall">${PAPER}</g></g></g><circle class="mg-ring" cx="160" cy="160" r="70" fill="none" stroke="#E58A2B" stroke-width="5"/><g class="mg-box">${BOX}<path class="mg-draw mg-d8" pathLength="100" d="M140 168l15 15 28-30" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></g></svg><p></p>`;
    o.querySelector("p").textContent = words;
    for (let k = 0; k < 36; k++) {
      const b = document.createElement("span"), a = Math.random() * 6.28, d = 110 + Math.random() * 190; b.className = "mg-bit";
      b.style.background = ["#B8262C", "#3E9B3A", "#E58A2B", "#F7F7F4"][k % 4];
      b.style.setProperty("--x", Math.cos(a) * d + "px"); b.style.setProperty("--y", Math.sin(a) * d + 60 + "px"); b.style.setProperty("--r", Math.random() * 700 - 350 + "deg"); o.append(b);
    }
    document.body.append(o);
    const end = () => { clearTimeout(t); if (o.isConnected) { o.remove(); done(); } }, t = setTimeout(end, 3500);
    o.addEventListener("click", end);
  });
}
