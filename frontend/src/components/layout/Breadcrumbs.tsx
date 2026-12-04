interface BreadcrumbsProps {
  group?: string;
  page: string;
}

export function Breadcrumbs({ group, page }: BreadcrumbsProps) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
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
