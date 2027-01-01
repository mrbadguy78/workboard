import type { ReactNode } from 'react';
import type { IssueType } from '../projects/api';

// Line icons in the prototype's style: 24 units, round caps and joins, currentColor.
function Line({ children, width = 1.7, className = '', ...rest }: { children: ReactNode; width?: number; className?: string; 'data-icon'?: number; 'data-type'?: IssueType }) {
  return (
    <svg
      className={`i ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** The folded W. Its colour is the page's orange. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 50 28" aria-hidden="true">
      <g fill="var(--orange)" stroke="var(--orange)" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M1.4 1.4h9.4l9.6 25.2h-8.2z" />
        <path d="M48.6 1.4h-9.4l-9.6 25.2h8.2z" />
        <path d="M14 26.6h6.4L25 14.8l4.6 11.8H36L28 6.6h-6z" />
      </g>
      <path d="M17.2 15.2 21.6 6.2l3.4 7.6-4.1 11.6z" fill="#d94f00" opacity=".55" />
    </svg>
  );
}

// A small set of plain geometric icons. A project's icon comes from its id alone,
// so two projects can share one; it carries no meaning.
const PROJECT_ICONS: ReactNode[] = [
  <path key="hexagon" d="M12 2.8 20.2 7.4v9.2L12 21.2l-8.2-4.6V7.4z" />,
  <path key="triangle" d="M12 3.6 21 19.4H3z" />,
  <g key="target">
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4" />
  </g>,
  <g key="grid">
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
  </g>,
  <path key="diamond" d="M12 2.8 21.2 12 12 21.2 2.8 12z" />,
  <g key="stack">
    <rect x="3.5" y="3.8" width="17" height="4.6" rx="1.7" />
    <rect x="3.5" y="9.7" width="17" height="4.6" rx="1.7" />
    <rect x="3.5" y="15.6" width="17" height="4.6" rx="1.7" />
  </g>,
  <path key="arch" d="M3.5 19.5V15a8.5 8.5 0 0 1 17 0v4.5z" />,
  <path key="asterisk" d="M12 3.4v17.2M4.6 7.7l14.8 8.6M19.4 7.7 4.6 16.3" />,
];

export function ProjectIcon({ id, className }: { id: number; className?: string }) {
  const index = id % PROJECT_ICONS.length;
  return (
    <Line className={className} data-icon={index}>
      {PROJECT_ICONS[index]}
    </Line>
  );
}

export const PlusIcon = () => (
  <Line width={2.1}>
    <path d="M12 3.5v17M3.5 12h17" />
  </Line>
);

export const DotsIcon = () => (
  <Line>
    <g fill="currentColor" stroke="none">
      <circle cx="3.6" cy="12" r="2.5" />
      <circle cx="12" cy="12" r="2.5" />
      <circle cx="20.4" cy="12" r="2.5" />
    </g>
  </Line>
);

export const CloseIcon = () => (
  <Line>
    <path d="m4 4 16 16M20 4 4 20" />
  </Line>
);

export const EnterIcon = () => (
  <Line width={2.2}>
    <path d="M21 5v7.2H4" />
    <path d="m8.6 7.4-4.8 4.8 4.8 4.8" />
  </Line>
);

export const CheckIcon = () => (
  <Line width={2.4}>
    <path d="m4 12.6 5.2 5.2L20 6.6" />
  </Line>
);

/** A plain half-filled circle: light and dark. */
export const ThemeIcon = () => (
  <Line width={1.9}>
    <circle cx="12" cy="12" r="8.2" />
    <path d="M12 3.8a8.2 8.2 0 0 1 0 16.4z" fill="currentColor" />
  </Line>
);

// One shape per issue type, so that colour is never the only difference.
const TYPE_ICONS: Record<IssueType, ReactNode> = {
  // A lightning bolt.
  epic: <path d="M13.4 2.6 4.8 13.6h5.9l-1.1 7.8 8.6-11h-5.9z" />,
  // A bookmark.
  story: <path d="M6 20.8V4.9c0-.9.7-1.6 1.6-1.6h8.8c.9 0 1.6.7 1.6 1.6v15.9l-6-4.2z" />,
  // A document.
  task: (
    <>
      <path d="M13.6 3H7a1.8 1.8 0 0 0-1.8 1.8v14.4A1.8 1.8 0 0 0 7 21h10a1.8 1.8 0 0 0 1.8-1.8V8.2z" />
      <path d="M13.4 3.2v5.2h5.2M8.8 13h6.4M8.8 16.8h6.4" />
    </>
  ),
  // A beetle.
  bug: (
    <>
      <path d="M12 7.6c3 0 4.9 2.2 4.9 6.4s-1.9 6.8-4.9 6.8-4.9-2.6-4.9-6.8 1.9-6.4 4.9-6.4z" />
      <path d="M9.2 8.5a2.8 3 0 0 1 5.6 0M9.9 5.9 8.2 3.4M14.1 5.9l1.7-2.5M7.4 11.2 3.8 9.4M7.1 14.6H3.2M7.9 17.9l-3.4 2.3M16.6 11.2l3.6-1.8M16.9 14.6h3.9M16.1 17.9l3.4 2.3M12 11v9.6" />
    </>
  ),
};

export function TypeIcon({ type }: { type: IssueType }) {
  return (
    <Line className={`type type-${type}`} width={1.8} data-type={type}>
      {TYPE_ICONS[type]}
    </Line>
  );
}

export const ChevronUpIcon = () => (
  <Line width={2.4}>
    <path d="m4 15.5 8-8 8 8" />
  </Line>
);

export const ChevronDownIcon = () => (
  <Line width={2.3}>
    <path d="m4 8.5 8 8 8-8" />
  </Line>
);
