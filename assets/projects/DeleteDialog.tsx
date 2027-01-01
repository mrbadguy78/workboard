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
      className="confirm"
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
      <p id="delete-question" className="confirm-question">{`Delete project "${name}"? This cannot be undone.`}</p>
      {error && (
        <p role="alert" className="msg err" data-rejected="true">
          {error}
        </p>
      )}
      <div className="confirm-actions">
        <button
          type="button"
          className="quiet"
          ref={cancel}
          onClick={() => {
            if (!isPending()) ref.current?.close();
          }}
        >
          Cancel
        </button>
        <button type="button" className="quiet bad" onClick={onConfirm}>
          Delete
        </button>
      </div>
    </dialog>
  );
}
