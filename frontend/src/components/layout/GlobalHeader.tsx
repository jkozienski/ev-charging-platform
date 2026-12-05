import { Moon, PanelLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { appName, overviewPath } from '../../app/routes';
import { Button, IconButton } from '../ui/Button';
import { BrandMark } from './BrandMark';
import { Breadcrumbs } from './Breadcrumbs';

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
  return (
    <header className="global-header">
      <div className="global-header__start">
        <IconButton
          icon={PanelLeft}
          label="Toggle sidebar"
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
        <div className="energy-api" title="Forecasts and reservations use demo data">
          <span className="energy-api__dot" aria-hidden="true" />
          <span>Energy API</span>
          <span className="energy-api__state">Demo data</span>
        </div>
        <Button variant="primary" onClick={onCreateReservation} aria-haspopup="dialog">
          <span aria-hidden="true">+</span> Create reservation
        </Button>
        <IconButton icon={Moon} label="Dark mode (coming later)" disabled />
        <Button
          className="language-control"
          aria-label="English / Polish (coming later)"
          title="Language selection will be available later"
          disabled
        >
          EN / PL
        </Button>
      </div>
    </header>
  );
}
