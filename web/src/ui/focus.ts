import { useRef } from 'react';

/** For a dialog: when it closes, the keyboard goes back to where it was. If that is gone, to the page. */
export function useReturnFocus() {
  const opener = useRef<Element>(null);
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      const back = opener.current;
      const to =
        back?.isConnected && back !== document.body ? back : document.querySelector('main');
      if (to instanceof HTMLElement) to.focus();
    },
    /** The dialog opened another page: start there. */
    forget: () => {
      opener.current = null;
    },
  };
}
