import { Moon, PanelLeft, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { appName, overviewPath } from '../../app/routes';
import { usePreferences } from '../../app/Preferences';
import { Button, IconButton } from '../ui/Button';
import { BrandMark } from './BrandMark';
import { Breadcrumbs } from './Breadcrumbs';
import { EnergyStatus } from './EnergyStatus';

interface GlobalHeaderProps {
  group?: string;
  page: string;
  sidebarOpen: boolean;
  onSidebarToggle: () => void;
  onCreateReservation: () => void;
}

export function GlobalHeader({
  group,
  page,
  sidebarOpen,
  onSidebarToggle,
  onCreateReservation,
}: GlobalHeaderProps) {
  const { language, setLanguage, theme, setTheme, t } = usePreferences();
  return (
    <header className="global-header">
      <div className="global-header__start">
        <IconButton
          icon={PanelLeft}
          label={t('Toggle sidebar')}
          className="sidebar-toggle"
          aria-expanded={sidebarOpen}
          aria-controls="app-sidebar"
          onClick={onSidebarToggle}
        />
        <Link className="global-header__brand" to={overviewPath} aria-label={appName}>
          <BrandMark />
          <span>{appName}</span>
        </Link>
        <Breadcrumbs group={group} page={page} />
      </div>
      <div className="global-header__actions">
        <EnergyStatus />
        <Button
          variant="primary"
          className="global-create"
          aria-label={t('Create reservation')}
          onClick={onCreateReservation}
          aria-haspopup="dialog"
        >
          <span aria-hidden="true">+</span>{' '}
          <span className="global-create__full">{t('Create reservation')}</span>
          <span aria-hidden="true" className="global-create__short">
            {t('Reserve')}
          </span>
        </Button>
        <IconButton
          icon={theme === 'light' ? Moon : Sun}
          label={t(theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode')}
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
        />
        <Button
          className="language-control"
          aria-label={t(language === 'en' ? 'Switch to Polish' : 'Switch to English')}
          title={t(language === 'en' ? 'Switch to Polish' : 'Switch to English')}
          onClick={() => setLanguage(language === 'en' ? 'pl' : 'en')}
        >
          EN / PL
        </Button>
      </div>
    </header>
  );
}
