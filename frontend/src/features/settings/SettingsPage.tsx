import { usePreferences } from '../../app/Preferences';
import { SegmentedControl } from '../../components/ui/Controls';
import { PageHeader } from '../../components/ui/PageHeader';
import { demoMode } from '../../services/workspace';

export function SettingsPage() {
  const { t, language, setLanguage, theme, setTheme } = usePreferences();
  return (
    <>
      <PageHeader title={t('Settings')} />
      <div className="panel data-state settings-panel">
        <div className="section-heading">
          <span>{t('Theme')}</span>
          <SegmentedControl
            label={t('Theme')}
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: t('Light') },
              { value: 'dark', label: t('Dark') },
            ]}
          />
        </div>
        <div className="section-heading">
          <span>{t('Language')}</span>
          <SegmentedControl
            label={t('Language')}
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'en', label: t('English') },
              { value: 'pl', label: t('Polish') },
            ]}
          />
        </div>
        <div className="section-heading">
          <span>{t('Data mode')}</span>
          <strong>{t(demoMode ? 'Demo data' : 'REST API')}</strong>
        </div>
      </div>
    </>
  );
}
