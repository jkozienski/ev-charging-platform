import { usePreferences } from '../../app/Preferences';
import type { Message } from '../../locales/messages';
import { errorMessage } from '../../services/errorMessage';
import { Button } from './Button';

export function LoadingPanel() {
  const { t } = usePreferences();
  return (
    <div className="panel data-state" role="status" aria-busy="true">
      <span className="sr-only">{t('Loading…')}</span>
      <span className="skeleton-row" aria-hidden="true" />
      <span className="skeleton-row" aria-hidden="true" />
      <span className="skeleton-row" aria-hidden="true" />
    </div>
  );
}

export function DataError({
  error,
  fallback,
  retry,
}: {
  error: Error;
  fallback: Message;
  retry: () => void;
}) {
  const { t } = usePreferences();
  return (
    <div className="panel data-state">
      <p role="alert">{t(errorMessage(error, fallback))}</p>
      <Button onClick={retry}>{t('Try again')}</Button>
    </div>
  );
}
