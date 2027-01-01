import { useLayoutEffect, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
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
  /** Cancel, the close button and Escape. */
  onClose: () => void;
  /** True while a create is pending: closing then does nothing. */
  isPending: () => boolean;
  message: string;
  rejected: boolean;
};

/** The create form, drawn as the page's active sheet: heading and close button, a labelled serif field, the message, Cancel and the orange button. */
export function CreateSheet(props: Props) {
  const { heading, fieldLabel, submitLabel, fieldId, messageId, fieldRef, value, message, rejected } = props;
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

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Escape') close();
  }

  return (
    <form className="sheet editor" aria-labelledby={headingId} onSubmit={submit} onKeyDown={onKeyDown} noValidate>
      <div className="kind">
        <h3 id={headingId}>{heading}</h3>
        <button type="button" className="ic" aria-label="Close" onClick={close}>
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
        onChange={(event) => props.onChange(event.target.value)}
        aria-describedby={messageId}
        aria-invalid={rejected ? 'true' : undefined}
      />
      <p id={messageId} role="status" className="msg err" data-rejected={rejected ? 'true' : undefined}>
        {message}
      </p>
      <div className="foot">
        <div className="end">
          <button type="button" className="quiet" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="go">
            {submitLabel}
            <EnterIcon />
          </button>
        </div>
      </div>
    </form>
  );
}
