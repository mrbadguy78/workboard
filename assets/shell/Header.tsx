import { RouteLink, type Navigate } from '../projects/routing';
import { Logo, ThemeIcon } from './icons';
import { MenuButton } from './Menu';
import { useTheme, type ThemeChoice } from './theme';

const CHOICES: [ThemeChoice, string][] = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'System'],
];

/** The header of every page: the logo and name that open the overview, and the theme menu. */
export function Header({ navigate, disabled }: { navigate: Navigate; disabled: boolean }) {
  const { choice, choose } = useTheme();

  return (
    <header className="top">
      <h1 className="brand-heading">
        <RouteLink className="brand" to="/" navigate={navigate} disabled={disabled}>
          <Logo />
          <span>Workboard</span>
        </RouteLink>
      </h1>
      <span className="sp" />
      <MenuButton
        buttonClassName="me"
        label="Theme"
        heading="Theme"
        items={CHOICES.map(([value, label]) => ({
          label,
          kind: 'radio',
          checked: choice === value,
          onSelect: () => choose(value),
        }))}
      >
        <ThemeIcon />
      </MenuButton>
    </header>
  );
}
