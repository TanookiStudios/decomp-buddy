// Keyboard and screen readers: the Installed Games panels (Send / Receive, Build, Mods, More and friends, Saves), the
// How Did It Run card and the seasonal look card are dialogs, and so is every pop-up (.modal). Each has a name; focus moves into it when it opens
// (except a card that came up by itself) and back to where it was when it closes; Tab and Shift+Tab stay inside
// while you're in it; Escape presses its own Close (the button marked data-pad-back, the same one B uses).
// Shares app.js / pad.js globals ($, FOCUSABLE).
const PANEL_DIALOGS = ["txPanel", "buildPanel", "modsPanel", "gamePanel", "savesPanel", "ranAsk", "seasonCard"];
const dlgOpen = [], dlgBack = new Map();
const DLG_SEL = `${PANEL_DIALOGS.map((id) => `#${id}`).join(", ")}, .modal[role="dialog"]`;
// Where the focus was before a dialog opened: the last thing focused outside every dialog (its opener may already have
// moved the focus inside by the time the dialog is seen opening).
let dlgLastOutside = null;
document.addEventListener("focusin", (e) => { if (!e.target.closest?.(DLG_SEL)) dlgLastOutside = e.target; });
const dlgFocusables = (el) => [...el.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length && !x.closest("[hidden],[inert]"));
function dlgOpened(el) {
  if (!dlgOpen.includes(el)) dlgOpen.push(el);
  const a = document.activeElement;
  dlgBack.set(el, a && a !== document.body && !a.closest(DLG_SEL) ? a : dlgLastOutside);
  // These two come up by themselves after playing: never take the focus away from what you're doing.
  if (["ranAsk", "seasonCard"].includes(el.id)) return;
  setTimeout(() => { if (!el.hidden && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); }, 0);
}
function dlgClosed(el) {
  dlgOpen.splice(dlgOpen.indexOf(el) >>> 0, 1);
  const back = dlgBack.get(el); dlgBack.delete(el);
  if ((document.activeElement === document.body || el.contains(document.activeElement)) && back?.isConnected && back.getClientRects().length) back.focus({ preventScroll: true });
}
const dlgWatch = new MutationObserver((recs) => { for (const { target: el } of recs) (el.hidden ? dlgClosed : dlgOpened)(el); });
// The pop-ups move the focus themselves; Tab staying inside is added for the ones that didn't keep it (Uninstall, the
// file browser, What Should I Play?). Their own Escape and Tab handlers run first and win.
for (const el of [...PANEL_DIALOGS.map((id) => $(id)), ...document.querySelectorAll('.modal[role="dialog"]')]) if (el) dlgWatch.observe(el, { attributes: true, attributeFilter: ["hidden"] });

// The open dialog the focus is in (newest first), or null.
const dlgCurrent = () => [...dlgOpen].reverse().find((d) => !d.hidden && d.contains(document.activeElement)) || null;
document.addEventListener("keydown", (e) => {
  if ((e.key !== "Tab" && e.key !== "Escape") || e.defaultPrevented) return;
  const el = dlgCurrent(); if (!el) return;
  if (e.key === "Escape") {
    e.preventDefault();
    const close = [...el.querySelectorAll("[data-pad-back]")].find((x) => x.getClientRects().length && !x.disabled);
    if (close) close.click(); else el.hidden = true;
    return;
  }
  const f = dlgFocusables(el); if (!f.length) { e.preventDefault(); return; }
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey ? i <= 0 : i === -1 || i === f.length - 1) { e.preventDefault(); (e.shiftKey ? f.at(-1) : f[0]).focus(); }
});
