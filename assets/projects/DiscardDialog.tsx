import { useLayoutEffect, useRef } from 'react';

type Props = {
  /** "Keep editing" or Escape. */
  onKeep: () => void;
  onDiscard: () => void;
};

/** The modal question before unsaved text is thrown away. Mounting it opens it. */
export function DiscardDialog({ onKeep, onDiscard }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    keep.current?.focus();
  }, []);

  return (
    // Escape: the browser closes the dialog, which keeps the text.
    <dialog ref={dialog} className="confirm" aria-labelledby="discard-question" onClose={onKeep}>
      <p id="discard-question" className="confirm-question">
        Discard your unsaved text?
      </p>
      <div className="confirm-actions">
        <button type="button" className="quiet" ref={keep} onClick={() => dialog.current?.close()}>
          Keep editing
        </button>
        <button type="button" className="quiet bad" onClick={onDiscard}>
          Discard
        </button>
      </div>
    </dialog>
  );
}
