import type { KeyboardEvent, RefObject } from 'react';
import { CreateSheet } from '../shell/CreateSheet';
import { ChevronDownIcon, TypeIcon } from '../shell/icons';
import { MenuButton } from '../shell/Menu';
import { ISSUE_TYPES, type IssueValues } from './api';
import { TYPE_NAMES } from './issueTypes';

type Props = {
  /** "New issue" or "Edit FR-2". */
  heading: string;
  submitLabel: string;
  values: IssueValues;
  onChange: (values: IssueValues) => void;
  onSubmit: () => void;
  /** The close button and Escape. */
  onClose: () => void;
  onCancel: () => void;
  /** True while a request runs: nothing can be typed, chosen or closed. */
  isPending: () => boolean;
  busy: boolean;
  saving: boolean;
  message: string;
  /** The field the message is about, when a value was refused or not saved. */
  refused: 'title' | 'description' | undefined;
  titleRef: RefObject<HTMLInputElement | null>;
  descriptionRef: RefObject<HTMLTextAreaElement | null>;
};

const MESSAGE_ID = 'issue-feedback';

/** The form of an issue, to create and to edit one: title, description and type. */
export function IssueForm(props: Props) {
  const { values, busy, saving, refused } = props;

  // Enter adds a line in the description; with Ctrl or Cmd it submits.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <CreateSheet
      heading={props.heading}
      fieldLabel="Issue title"
      submitLabel={props.submitLabel}
      fieldId="issue-title"
      messageId={MESSAGE_ID}
      fieldRef={props.titleRef}
      value={values.title}
      onChange={(title) => props.onChange({ ...values, title })}
      onSubmit={props.onSubmit}
      onClose={props.onClose}
      onCancel={props.onCancel}
      isPending={props.isPending}
      message={props.message}
      rejected={refused !== undefined}
      invalid={refused === 'title'}
      saving={saving}
      readOnly={busy}
      footStart={
        <MenuButton
          buttonClassName="pick"
          label="Type"
          describedBy="issue-type-value"
          align="start"
          inactive={busy}
          disabled={saving}
          items={ISSUE_TYPES.map((type) => ({
            label: TYPE_NAMES[type],
            kind: 'radio',
            checked: values.type === type,
            icon: <TypeIcon type={type} />,
            onSelect: () => props.onChange({ ...values, type }),
          }))}
        >
          <TypeIcon type={values.type} />
          <span id="issue-type-value">{TYPE_NAMES[values.type]}</span>
          <ChevronDownIcon />
        </MenuButton>
      }
    >
      <label className="field-label" htmlFor="issue-description">
        Description (optional)
      </label>
      <textarea
        id="issue-description"
        ref={props.descriptionRef}
        className="field"
        rows={2}
        value={values.description}
        readOnly={busy}
        onChange={(event) => props.onChange({ ...values, description: event.target.value })}
        onKeyDown={onKeyDown}
        aria-describedby={refused === 'description' ? MESSAGE_ID : undefined}
        aria-invalid={refused === 'description' ? 'true' : undefined}
      />
    </CreateSheet>
  );
}
