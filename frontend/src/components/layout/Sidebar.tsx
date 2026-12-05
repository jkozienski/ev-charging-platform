import { Link, useMatch } from 'react-router-dom';
import { usePreferences } from '../../app/Preferences';
import { appName, navigationGroups, settingsPage } from '../../app/routes';
import { BrandMark } from './BrandMark';

type SidebarLinkProps = Pick<typeof settingsPage, 'path' | 'label' | 'icon'>;

function SidebarLink({
  path,
  label,
  icon: Icon,
  onNavigate,
}: SidebarLinkProps & { onNavigate: () => void }) {
  const { t } = usePreferences();
  const active = useMatch(path);

  return (
    <Link
      className="sidebar__link"
      to={path}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
    >
      <Icon aria-hidden="true" size={20} strokeWidth={1.85} />
      {t(label)}
    </Link>
  );
}

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const { t } = usePreferences();
  return (
    <aside className="sidebar" id="app-sidebar" hidden={!open}>
      <div className="sidebar__identity">
        <BrandMark />
        <div>
          <p className="sidebar__name">{appName}</p>
          <p className="sidebar__description">{t('Energy management')}</p>
        </div>
      </div>
      <nav className="sidebar__nav" aria-label={t('Sidebar navigation')}>
        {navigationGroups.map(({ label, pages }) => (
          <div key={label}>
            <p className="sidebar__section-label">{t(label)}</p>
            <ul>
              {pages.map((page) => (
                <li key={page.path}>
                  <SidebarLink {...page} onNavigate={onNavigate} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="sidebar__settings">
          <SidebarLink {...settingsPage} onNavigate={onNavigate} />
        </div>
      </nav>
    </aside>
  );
}
