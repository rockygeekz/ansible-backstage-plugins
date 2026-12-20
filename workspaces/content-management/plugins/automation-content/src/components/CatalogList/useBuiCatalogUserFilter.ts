import { useEffect, useMemo } from 'react';
import useAsync from 'react-use/lib/useAsync';
import { useApi } from '@backstage/core-plugin-api';
import {
  catalogApiRef,
  EntityUserFilter,
  useEntityList,
  useStarredEntities,
} from '@backstage/plugin-catalog-react';

export function useBuiCatalogUserFilter(enabled = true) {
  const catalog = useApi(catalogApiRef);
  const { filters, updateFilters, queryParameters } = useEntityList();
  const { starredEntities } = useStarredEntities();
  const { kind, type, owners, tags } = filters;
  const filter = useMemo(
    () => ({
      ...kind?.getCatalogFilters(),
      ...type?.getCatalogFilters(),
      ...owners?.getCatalogFilters(),
      ...tags?.getCatalogFilters(),
    }),
    [kind, type, owners, tags],
  );
  const refs = useMemo(() => Array.from(starredEntities), [starredEntities]);
  const { value: counts } = useAsync(async () => {
    if (!enabled || !kind || !type) return undefined;
    const [all, starred] = await Promise.all([
      catalog.queryEntities({ filter, limit: 0 }),
      refs.length
        ? catalog.getEntitiesByRefs({ entityRefs: refs, filter })
        : undefined,
    ]);
    return {
      all: all.totalItems,
      starred: starred?.items.filter(Boolean).length ?? 0,
    };
  }, [enabled, kind, type, catalog, filter, refs]);

  const requested = [queryParameters?.user].flat()[0] ?? 'all';
  const selected = filters.user?.value ?? requested;

  useEffect(() => {
    if (!enabled || !counts) return;
    if (selected === 'starred' && counts.starred === 0) {
      updateFilters({ user: EntityUserFilter.all() });
    } else if (!filters.user && selected === 'starred') {
      updateFilters({ user: EntityUserFilter.starred(refs) });
    }
  }, [enabled, counts, filters.user, selected, refs, updateFilters]);

  return {
    isStarred: selected === 'starred',
    starredCount: counts?.starred,
    allCount: counts?.all,
    onSelect: (value: 'all' | 'starred') =>
      updateFilters({
        user:
          value === 'starred'
            ? EntityUserFilter.starred(refs)
            : EntityUserFilter.all(),
      }),
    disableEmpty: true,
  };
}
