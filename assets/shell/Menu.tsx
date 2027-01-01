import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon } from './icons';

export type MenuItem = {
  label: string;
  /** "radio" items are the choices of a setting and show which one is checked. */
  kind?: 'item' | 'radio';
  checked?: boolean;
  danger?: boolean;
  /** Drawn before the label; decoration only. */
  icon?: ReactNode;
  onSelect: () => void;
};

type Props = {
  /** The id of the button, for code that returns the focus to it. */
  buttonId?: string;
  buttonClassName: string;
  /** The name of the button and of the menu. */
  label: string;
  heading?: string;
  items: MenuItem[];
  /** The id of the element that says what is chosen, for a button named after its setting. */
  describedBy?: string;
  /** The menu does not open for now. */
  inactive?: boolean;
  /** Shown to be unavailable. It keeps the focus. */
  disabled?: boolean;
  /** Which edges of the menu and its button line up. */
  align?: 'start' | 'end';
  children: ReactNode;
};

/**
 * A button with its menu: the theme menu, the project menu and the type picker. Arrow keys, Home
 * and End move; Escape, Tab and a choice return the focus to the button; a click
 * outside closes. The menu is drawn above the dock and scrolled into view.
 */
export function MenuButton({
  buttonId,
  buttonClassName,
  label,
  heading,
  items,
  describedBy,
  inactive,
  disabled,
  align = 'end',
  children,
}: Props) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  function close(refocus: boolean) {
    setOpen(false);
    setPlace(null);
    if (refocus) button.current?.focus({ preventScroll: true });
  }

  // Below the button and aligned with one of its edges, inside the window, in page coordinates.
  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const anchor = button.current.getBoundingClientRect();
    const width = menu.current.offsetWidth;
    const from = align === 'start' ? Math.min(anchor.left, window.innerWidth - width - 12) : anchor.right - width;
    const left = Math.max(12, from) + window.scrollX;
    setPlace({ top: anchor.bottom + window.scrollY + 6, left });
  }, [open]);

  useLayoutEffect(() => {
    if (!place || !menu.current) return;
    const items = [...menu.current.querySelectorAll<HTMLElement>('[role^=menuitem]')];
    (items.find((item) => item.getAttribute('aria-checked') === 'true') ?? items[0])?.focus({ preventScroll: true });
    // Missing in some environments, such as jsdom.
    menu.current.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    // Once per opening: the place is set once.
  }, [place !== null]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    const resize = () => close(false);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[role^=menuitem]')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      all.at(to % all.length)?.focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  }

  function choose(item: MenuItem) {
    close(true);
    item.onSelect();
  }

  return (
    <>
      <button
        ref={button}
        id={buttonId}
        type="button"
        className={buttonClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-describedby={describedBy}
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (inactive) return;
          if (open) close(true);
          else setOpen(true);
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={label}
            className="menu"
            style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? 'visible' : 'hidden' }}
            onKeyDown={onKeyDown}
          >
            {heading && (
              <div className="menu-head" aria-hidden="true">
                {heading}
              </div>
            )}
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role={item.kind === 'radio' ? 'menuitemradio' : 'menuitem'}
                aria-checked={item.kind === 'radio' ? Boolean(item.checked) : undefined}
                tabIndex={-1}
                className={item.danger ? 'bad' : undefined}
                onClick={() => choose(item)}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.kind === 'radio' && (
                  <span className="tick">
                    <CheckIcon />
                  </span>
                )}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
