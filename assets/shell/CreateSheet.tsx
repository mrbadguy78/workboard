import { useLayoutEffect, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { CloseIcon, EnterIcon } from './icons';

type Props = {
  /** "New project" or "New issue": the heading, and the name of the form. */
  heading: string;
  fieldLabel: string;
  submitLabel: string;
  fieldId: string;
  messageId: string;
  fieldRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** The close button and Escape; Cancel too, unless `onCancel` says otherwise. */
  onClose: () => void;
  onCancel?: () => void;
  /** True while a create is pending: closing then does nothing. */
  isPending: () => boolean;
  message: string;
  rejected: boolean;
  /** Whether the title is what was refused; by default every rejection is about it. */
  invalid?: boolean;
  /** The message says that a save is under way: the three buttons are shown to do nothing. */
  saving?: boolean;
  readOnly?: boolean;
  /** Further fields, between the message and the foot. */
  children?: ReactNode;
  /** What stands at the left of the foot. */
  footStart?: ReactNode;
};

/**
 * The form drawn as the page's active sheet, to create a project or an issue and to edit an issue:
 * heading and close button, a labelled title field, the message, Cancel and the orange button.
 */
export function CreateSheet(props: Props) {
  const { heading, fieldLabel, submitLabel, fieldId, messageId, fieldRef, value, message, rejected } = props;
  const { invalid = rejected, saving, readOnly } = props;
  const headingId = `${fieldId}-heading`;

  useLayoutEffect(() => {
    fieldRef.current?.focus();
  }, [fieldRef]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    props.onSubmit();
  }

  function close() {
    if (!props.isPending()) props.onClose();
  }

  function cancel() {
    if (!props.isPending()) (props.onCancel ?? props.onClose)();
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Escape') return;
    // Used up here: it must not also close a dialog that this opens, or collapse an issue behind the form.
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  return (
    <form className="sheet editor" aria-labelledby={headingId} onSubmit={submit} onKeyDown={onKeyDown} noValidate>
      <div className="kind">
        <h3 id={headingId}>{heading}</h3>
        <button type="button" className="ic" aria-label="Close" aria-disabled={saving || undefined} onClick={close}>
          <CloseIcon />
        </button>
      </div>
      <label className="field-label" htmlFor={fieldId}>
        {fieldLabel}
      </label>
      <input
        id={fieldId}
        ref={fieldRef}
        className="field title"
        type="text"
        autoComplete="off"
        value={value}
        readOnly={readOnly}
        onChange={(event) => props.onChange(event.target.value)}
        aria-describedby={messageId}
        aria-invalid={invalid ? 'true' : undefined}
      />
      <p id={messageId} role="status" className={saving ? 'msg saving' : 'msg err'} data-rejected={rejected ? 'true' : undefined}>
        {message}
      </p>
      {props.children}
      <div className="foot">
        {props.footStart}
        <div className="end">
          <button type="button" className="quiet" aria-disabled={saving || undefined} onClick={cancel}>
            Cancel
          </button>
          <button type="submit" className="go" aria-disabled={saving || undefined}>
            {submitLabel}
            <EnterIcon />
          </button>
        </div>
      </div>
    </form>
  );
}
