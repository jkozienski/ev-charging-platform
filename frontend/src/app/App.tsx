import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { PageHeader } from '../components/ui/PageHeader';
import { overviewPath, workspacePages } from './routes';

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to={overviewPath} replace />} />
        {workspacePages.map(({ path, label, title = label }) => (
          <Route
            key={path}
            path={path}
            element={
              <>
                <PageHeader title={title} />
                <p className="page-placeholder">This page is under development.</p>
              </>
            }
          />
        ))}
        <Route
          path="*"
          element={
            <>
              <PageHeader title="Page not found" />
              <p>
                <Link to={overviewPath}>Return to Overview</Link>
              </p>
            </>
          }
        />
      </Route>
    </Routes>
  );
}
