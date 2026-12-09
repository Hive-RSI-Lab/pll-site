// deck.html: one slide at a time. Keys: ← → PageUp PageDown space Home End, f full screen, n notes, a all slides.
// The URL hash (#s3) is the slide. Slides whose content runs past the footer get class "over" and a console warning.
document.addEventListener("DOMContentLoaded", () => {
  const sws = [...document.querySelectorAll(".deck .sw")];
  const bar = document.querySelector(".dbar");
  if (!sws.length || !bar) return;
  const B = document.body, pos = bar.querySelector(".pos");
  const btn = k => bar.querySelector(`[data-k="${k}"]`);
  let i = 0;
  B.classList.add("deckjs");

  function checkOverflow() {
    const was = B.classList.contains("all");
    B.classList.add("all");
    sws.forEach((sw, j) => {
      const sl = sw.querySelector(".slide"), foot = sl.querySelector(".sf").getBoundingClientRect().top;
      const over = [...sl.querySelectorAll(".col, .sh")].some(c => c.getBoundingClientRect().bottom > foot + 1 || c.scrollWidth > c.clientWidth + 2);
      sl.classList.toggle("over", over);
      if (over) console.warn("deck: slide", j + 1, "overflows");
    });
    B.classList.toggle("all", was);
  }
  const fromHash = () => { const m = /^#s(\d+)$/.exec(location.hash); return m ? +m[1] - 1 : 0; };
  function show(n) {
    i = Math.min(Math.max(n, 0), sws.length - 1);
    sws.forEach((s, j) => s.classList.toggle("on", j === i));
    pos.textContent = `${i + 1} / ${sws.length}`;
    if (location.hash !== "#s" + (i + 1)) history.replaceState(null, "", "#s" + (i + 1));
  }
  function mode(cls, on) {
    const v = B.classList.toggle(cls, on);
    const k = { shownotes: "notes", all: "all", full: "full" }[cls];
    if (k) btn(k).setAttribute("aria-pressed", v);
    return v;
  }
  function notes() { localStorage.setItem("deck-notes", mode("shownotes") ? "1" : ""); }
  function all() { mode("all") ? sws[i].scrollIntoView() : scrollTo(0, 0); }
  function full() {
    if (document.fullscreenElement) return document.exitFullscreen();
    const r = document.documentElement.requestFullscreen?.();
    if (r) r.catch(() => mode("full")); else mode("full");
  }
  document.addEventListener("fullscreenchange", () => mode("full", !!document.fullscreenElement));
  bar.addEventListener("click", ev => {
    const k = ev.target.closest("button")?.dataset.k;
    ({ prev: () => show(i - 1), next: () => show(i + 1), notes, all, full })[k]?.();
  });
  addEventListener("keydown", ev => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const k = ev.key, single = !B.classList.contains("all");
    let act = null;
    if (single && ["ArrowRight", "ArrowDown", "PageDown", " "].includes(k)) act = () => show(i + 1);
    else if (single && ["ArrowLeft", "ArrowUp", "PageUp"].includes(k)) act = () => show(i - 1);
    else if (single && k === "Home") act = () => show(0);
    else if (single && k === "End") act = () => show(sws.length - 1);
    else if (k === "f") act = full;
    else if (k === "n") act = notes;
    else if (k === "a") act = all;
    else if (k === "Escape" && B.classList.contains("full") && !document.fullscreenElement) act = () => mode("full", false);
    if (act) { ev.preventDefault(); act(); }
  });
  addEventListener("hashchange", () => show(fromHash()));
  if (localStorage.getItem("deck-notes")) mode("shownotes", true);
  show(fromHash());
  if (document.readyState === "complete") checkOverflow(); else addEventListener("load", checkOverflow);
});
