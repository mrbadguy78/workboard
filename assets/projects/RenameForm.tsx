import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';

type Props = {
  id: number;
  name: string;
  error: string;
  onSave: (value: string) => void;
  onCancel: () => void;
};

export const renameFieldId = (id: number) => `rename-field-${id}`;

/** The rename field that replaces a project's name in its row. */
export function RenameForm({ id, name, error, onSave, onCancel }: Props) {
  const [value, setValue] = useState(name);
  const field = useRef<HTMLInputElement>(null);
  const fieldId = renameFieldId(id);
  const errorId = `rename-error-${id}`;

  useLayoutEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(value);
  }

  return (
    <form onSubmit={submit}>
      <label htmlFor={fieldId}>New name for {name}</label>{' '}
      <input
        id={fieldId}
        ref={field}
        type="text"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
        }}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? 'true' : undefined}
      />{' '}
      <button type="submit">Save</button>{' '}
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
      {error && (
        <p id={errorId} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
