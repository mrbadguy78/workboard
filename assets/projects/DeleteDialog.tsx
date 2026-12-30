import { useLayoutEffect, useRef, type RefObject } from 'react';

type Props = {
  ref: RefObject<HTMLDialogElement | null>;
  name: string;
  /** Why the last attempt did not delete; empty when there is nothing to say. */
  error: string;
  isPending: () => boolean;
  onConfirm: () => void;
  /** The dialog closed with no delete under way: Cancel or Escape. */
  onCancelled: () => void;
};

/** The modal confirmation of a delete. Mounting it opens it. */
export function DeleteDialog({ ref, name, error, isPending, onConfirm, onCancelled }: Props) {
  const cancel = useRef<HTMLButtonElement>(null);

  function open() {
    if (ref.current && !ref.current.open) ref.current.showModal();
    cancel.current?.focus();
  }

  useLayoutEffect(open, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="delete-question"
      style={{ overflowWrap: 'anywhere' }}
      // Escape: the browser sends cancel, then close.
      onCancel={(event) => {
        if (isPending()) event.preventDefault();
      }}
      onClose={() => {
        // A browser may close on a repeated Escape although cancel was
        // prevented: the pending delete still needs its dialog.
        if (isPending()) open();
        else onCancelled();
      }}
    >
      <p id="delete-question">{`Delete project "${name}"? This cannot be undone.`}</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={onConfirm}>
        Delete
      </button>{' '}
      <button
        type="button"
        ref={cancel}
        onClick={() => {
          if (!isPending()) ref.current?.close();
        }}
      >
        Cancel
      </button>
    </dialog>
  );
}
