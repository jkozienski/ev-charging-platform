import { Link, useMatch } from 'react-router-dom';
import { appName, navigationGroups, settingsPage } from '../../app/routes';
import { BrandMark } from './BrandMark';

type SidebarLinkProps = Pick<typeof settingsPage, 'path' | 'label' | 'icon'>;

function SidebarLink({ path, label, icon: Icon }: SidebarLinkProps) {
  const active = useMatch(path);

  return (
    <Link className="sidebar__link" to={path} aria-current={active ? 'page' : undefined}>
      <Icon aria-hidden="true" size={20} strokeWidth={1.85} />
      {label}
    </Link>
  );
}

export function Sidebar({ open }: { open: boolean }) {
  return (
    <aside className="sidebar" id="app-sidebar" hidden={!open}>
      <div className="sidebar__identity">
        <BrandMark />
        <div>
          <p className="sidebar__name">{appName}</p>
          <p className="sidebar__description">Energy management</p>
        </div>
      </div>
      <nav className="sidebar__nav" aria-label="Sidebar navigation">
        {navigationGroups.map(({ label, pages }) => (
          <div key={label}>
            <p className="sidebar__section-label">{label}</p>
            <ul>
              {pages.map((page) => (
                <li key={page.path}>
                  <SidebarLink {...page} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="sidebar__settings">
          <SidebarLink {...settingsPage} />
        </div>
      </nav>
    </aside>
  );
}
