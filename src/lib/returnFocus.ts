/**
 * Radix hands focus back to a panel's trigger when the panel closes. Most panels in this app are opened from code
 * instead (a button that sets state, a menu item, Ctrl+K, another panel), so they have no trigger and keyboard focus
 * used to fall to the page. The dialog, sheet and alert-dialog components use these handlers to note what had focus
 * as a panel opened and, once it has closed with focus left nowhere, to put focus back there.
 */
type AutoFocusHandlers = {
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
};

// What to return focus to, for each open panel's element.
const openers = new WeakMap<EventTarget, HTMLElement>();

export function returnFocusOnClose({ onOpenAutoFocus, onCloseAutoFocus }: AutoFocusHandlers): Required<AutoFocusHandlers> {
  return {
    onOpenAutoFocus: (event) => {
      const opener = openerFor(document.activeElement);
      if (opener && event.target) openers.set(event.target, opener);
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event) => {
      onCloseAutoFocus?.(event);
      const opener = event.target ? openers.get(event.target) : undefined;
      if (!opener || event.defaultPrevented) return;
      // After Radix has had its turn, so a panel that has a trigger still goes back to it.
      queueMicrotask(() => {
        const active = document.activeElement;
        if ((!active || active === document.body) && opener.isConnected) opener.focus();
      });
    },
  };
}

/** What to return focus to, for a panel opened while `active` had focus. */
function openerFor(active: Element | null): HTMLElement | null {
  if (!(active instanceof HTMLElement) || active === document.body) return null;
  // A menu item: the menu closes as the panel opens, so go back to the button that opened the menu.
  const menu = active.closest('[role="menu"]');
  if (menu) return document.getElementById(menu.getAttribute('aria-labelledby') ?? '');
  // A panel that is closing as this one opens (search, then "Add a new patient"): go back to what opened that one.
  const closing = active.closest('[role="dialog"][data-state="closed"], [role="alertdialog"][data-state="closed"]');
  if (closing) return openers.get(closing) ?? null;
  return active;
}
