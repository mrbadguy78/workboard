import { Fragment, useEffect, useState } from 'react';
import { CheckIcon } from './icons';

/** One success to confirm. A new `id` starts its time again, also with the same text. */
export type ToastMessage = { id: number; text: string };

const SHOWN_MS = 3000;
// The exit fade of app.css.
const LEAVE_MS = 160;

/**
 * The success confirmation above the dock. The status region and its text element are always on
 * the page and only the text inside changes, so that each success is announced. It takes no focus
 * and no pointer.
 */
export function Toast({ message }: { message: ToastMessage | null }) {
  // The toast whose time ran out last, and whether its exit is over.
  const [ended, setEnded] = useState({ id: 0, gone: false });

  useEffect(() => {
    if (!message) return;
    const { id } = message;
    const leave = setTimeout(() => setEnded({ id, gone: false }), SHOWN_MS);
    const remove = setTimeout(() => setEnded({ id, gone: true }), SHOWN_MS + LEAVE_MS);
    return () => {
      clearTimeout(leave);
      clearTimeout(remove);
    };
  }, [message]);

  const over = message !== null && message.id === ended.id;
  const shown = over && ended.gone ? null : message;

  return (
    <div className="toast" role="status" data-state={shown ? (over ? 'leaving' : 'shown') : undefined}>
      {shown && <CheckIcon />}
      <span className="toast-text">{shown && <Fragment key={shown.id}>{shown.text}</Fragment>}</span>
    </div>
  );
}
