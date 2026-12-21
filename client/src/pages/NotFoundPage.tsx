import { Link } from 'react-router-dom';
import { PATHS } from '../routes/paths';
import { panelClass, primaryButtonClass } from '../components/ui';

export function NotFoundPage() {
  return (
    <div className={`p-10 text-center ${panelClass}`}>
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="mt-1.5 text-sm text-muted">The page you are looking for does not exist or has moved.</p>
      <Link to={PATHS.home} className={`mt-5 ${primaryButtonClass}`}>
        Back to tasks
      </Link>
    </div>
  );
}
