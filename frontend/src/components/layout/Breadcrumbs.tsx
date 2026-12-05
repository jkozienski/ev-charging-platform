import { usePreferences } from '../../app/Preferences';

interface BreadcrumbsProps {
  group?: string;
  page: string;
}

export function Breadcrumbs({ group, page }: BreadcrumbsProps) {
  const { t } = usePreferences();
  return (
    <nav className="breadcrumbs" aria-label={t('Breadcrumb')}>
      <ol>
        {group && (
          <li>
            {group} <span aria-hidden="true">/</span>
          </li>
        )}
        <li aria-current="page">{page}</li>
      </ol>
    </nav>
  );
}
