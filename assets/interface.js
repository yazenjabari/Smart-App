const iconFile = new URL("./icons.svg", import.meta.url);
export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", iconFile.href + "#" + name);
  svg.append(use);
  return svg;
}

function installTheme() {
  const button = document.getElementById("theme");
  let preference;
  try { preference = localStorage.getItem("healthbridge-theme"); } catch {}
  const system = matchMedia("(prefers-color-scheme: dark)");
  function update(dark) {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const label = dark ? "Switch to light theme" : "Switch to dark theme";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.replaceChildren(icon(dark ? "sun" : "moon"));
  }
  update(preference ? preference === "dark" : system.matches);
  button.addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme !== "dark";
    preference = dark ? "dark" : "light";
    update(dark);
    try { localStorage.setItem("healthbridge-theme", preference); } catch {}
  });
  system.addEventListener("change", event => { if (!preference) update(event.matches); });
}

installTheme();
document.querySelectorAll("[data-icon]").forEach(element => element.prepend(icon(element.dataset.icon)));
