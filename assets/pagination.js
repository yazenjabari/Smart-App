export function paginator(container, label, render) {
  let page = 0;
  const size = document.createElement("select");
  for (const count of [10, 25, 50]) size.add(new Option(String(count), String(count)));
  const sizeLabel = document.createElement("label");
  sizeLabel.append("Per page", size);

  const summary = document.createElement("output");
  summary.setAttribute("aria-live", "polite");
  const controls = document.createElement("div");
  controls.className = "page-controls";
  function button(label, move) {
    const control = document.createElement("button");
    control.type = "button";
    control.className = "secondary";
    control.textContent = label;
    control.addEventListener("click", () => {
      page += move;
      render();
      // Keep keyboard focus available when the pressed button becomes disabled.
      if (control.disabled) (move < 0 ? next : previous).focus();
    });
    return control;
  }
  const previous = button("Previous", -1);
  const next = button("Next", 1);
  controls.append(previous, next);
  container.className = "pagination";
  container.setAttribute("role", "group");
  container.setAttribute("aria-label", label + " pagination");
  container.append(sizeLabel, summary, controls);
  size.addEventListener("change", () => { page = 0; render(); });

  return {
    reset() { page = 0; },
    slice(items) {
      const count = Number(size.value);
      page = Math.min(page, Math.max(0, Math.ceil(items.length / count) - 1));
      const start = page * count;
      container.hidden = !items.length;
      summary.textContent = items.length ? (start + 1) + "–" + Math.min(start + count, items.length) + " of " + items.length + " matching" : "";
      previous.disabled = page === 0;
      next.disabled = start + count >= items.length;
      return items.slice(start, start + count);
    }
  };
}
