import { useEffect } from 'react';
import { stringifyEntityRef, type Entity } from '@backstage/catalog-model';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
  useRouteRef,
} from '@backstage/core-plugin-api';
import {
  catalogApiRef,
  EntityListProvider,
  EntityKindFilter,
  EntityTypeFilter,
  useEntityList,
  useStarredEntities,
} from '@backstage/plugin-catalog-react';
import {
  ButtonIcon,
  Cell,
  CellText,
  Checkbox,
  Combobox,
  Flex,
  Link,
  SearchField,
  type ColumnConfig,
} from '@backstage/ui';
import { RiStarFill, RiStarLine } from '@remixicon/react';
import { CollectionsEmptyState } from '../common';
import type { CollectionsEmptyStateProps } from '../common/CollectionsEmptyState';
import { collectionsRouteRef } from '../../routes';
import {
  BuiCatalogFilterLayout,
  BuiCatalogUserFilter,
  buiFilterOptions,
} from '../CatalogList/BuiCatalogFilterLayout';
import { BuiCatalogResults } from '../CatalogList/BuiCatalogResults';
import { useBuiCatalogUserFilter } from '../CatalogList/useBuiCatalogUserFilter';
import { RepositoryBadge } from './RepositoryBadge';
import { PAGE_SIZE } from './constants';
import { usePaginatedCollections } from './usePaginatedCollections';
import {
  buildSourceString,
  formatTimeAgo,
  getSourceUrl,
  sortEntities,
} from './utils';

const CollectionsTypeFilter = () => {
  const { filters, updateFilters } = useEntityList();
  useEffect(() => {
    if (!filters.kind || !filters.type) {
      updateFilters(prev => ({
        ...prev,
        kind: new EntityKindFilter('Component', 'Component'),
        type: new EntityTypeFilter('ansible-collection'),
      }));
    }
  }, [filters.kind, filters.type, updateFilters]);
  return null;
};

export type CollectionsContentProps = Pick<
  CollectionsEmptyStateProps,
  | 'onSyncClick'
  | 'syncDisabled'
  | 'syncDisabledReason'
  | 'syncInProgress'
  | 'syncProgress'
> & {
  onSourcesStatusChange?: (value: boolean | null) => void;
  filterByRepositoryEntity?: Entity;
};

export function CollectionsContent(props: CollectionsContentProps) {
  return (
    <EntityListProvider>
      <CollectionsTypeFilter />
      <CollectionsTable {...props} />
    </EntityListProvider>
  );
}

function CollectionsTable({
  onSourcesStatusChange,
  filterByRepositoryEntity,
  ...emptyStateProps
}: CollectionsContentProps) {
  const catalogApi = useApi(catalogApiRef);
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const collectionsPath = useRouteRef(collectionsRouteRef)();
  const { isStarredEntity, toggleStarredEntity } = useStarredEntities();
  const isRepositoryList = Boolean(filterByRepositoryEntity);
  const userFilter = useBuiCatalogUserFilter(!isRepositoryList);
  const {
    entities,
    loadedEntityCount,
    totalCount,
    initialLoading,
    pageLoading,
    error,
    currentPage,
    totalPages,
    hasNextPage,
    hasPrevPage,
    nextPage,
    prevPage,
    allSources,
    allTags,
    sourceFilter,
    setSourceFilter,
    tagFilter,
    setTagFilter,
    searchQuery,
    setSearchQuery,
    showLatestOnly,
    setShowLatestOnly,
    hasConfiguredSources,
    syncStatusMap,
  } = usePaginatedCollections({
    catalogApi,
    discoveryApi,
    fetchApi,
    filterByRepositoryEntity,
  });

  useEffect(() => {
    onSourcesStatusChange?.(hasConfiguredSources);
  }, [hasConfiguredSources, onSourcesStatusChange]);

  const isEmpty = isRepositoryList ? totalCount === 0 : loadedEntityCount === 0;
  if (!error && !initialLoading && isEmpty) {
    return (
      <CollectionsEmptyState
        {...emptyStateProps}
        repositoryFilter={isRepositoryList}
        hasConfiguredSources={hasConfiguredSources}
      />
    );
  }

  const isStarred = !isRepositoryList && userFilter.isStarred;
  const visible = isStarred
    ? sortEntities(entities.filter(isStarredEntity))
    : entities;
  const rows = visible.map(entity => ({
    id: stringifyEntityRef(entity),
    entity,
  }));
  type Row = { id: string; entity: Entity };
  const columns: ColumnConfig<Row>[] = [
    {
      id: 'name',
      label: 'Collection',
      isRowHeader: true,
      cell: ({ entity }) => {
        const spec = entity.spec ?? {};
        const title = String(
          spec.collection_full_name ||
            `${spec.collection_namespace ?? ''}.${spec.collection_name ?? ''}`,
        );
        return (
          <Cell>
            <Flex align="center" gap="2">
              <Link
                href={`${collectionsPath}/${encodeURIComponent(
                  entity.metadata.name,
                )}`}
              >
                {title}
              </Link>
              <RepositoryBadge entity={entity} />
            </Flex>
          </Cell>
        );
      },
    },
    {
      id: 'source',
      label: 'Source',
      cell: ({ entity }) => {
        const source = buildSourceString(entity);
        const url = getSourceUrl(entity);
        return url ? (
          <Cell>
            <Link href={url} target="_blank" rel="noopener noreferrer">
              {source}
            </Link>
          </Cell>
        ) : (
          <CellText title={source} />
        );
      },
    },
    {
      id: 'version',
      label: 'Version',
      cell: ({ entity }) => {
        const version = entity.spec?.collection_version;
        return (
          <CellText
            title={
              typeof version === 'string' && version !== 'N/A'
                ? `v${version}`
                : 'N/A'
            }
          />
        );
      },
    },
    {
      id: 'lastSync',
      label: 'Last Sync',
      cell: ({ entity }) => {
        const id =
          entity.metadata.annotations?.['ansible.io/discovery-source-id'];
        const status = id ? syncStatusMap[id] : undefined;
        const text = status?.lastSyncTime
          ? formatTimeAgo(status.lastSyncTime)
          : status?.lastFailedSyncTime
          ? 'Not Available'
          : 'Never Synced';
        return <CellText title={text} />;
      },
    },
    {
      id: 'actions',
      label: 'Actions',
      cell: ({ entity }) => {
        const starred = isStarredEntity(entity);
        return (
          <Cell>
            <ButtonIcon
              variant="tertiary"
              icon={starred ? <RiStarFill /> : <RiStarLine />}
              aria-label={
                starred ? 'Remove from favorites' : 'Add to favorites'
              }
              aria-pressed={starred}
              onPress={() => void toggleStarredEntity(entity)}
            />
          </Cell>
        );
      },
    },
  ];

  let count = `${totalCount}`;
  if (isStarred) count = `${rows.length} starred`;
  else if (
    !isRepositoryList &&
    loadedEntityCount !== null &&
    totalCount !== loadedEntityCount
  ) {
    count = `${totalCount} of ${loadedEntityCount}`;
  }

  const table = (
    <BuiCatalogResults
      columnConfig={columns}
      data={isRepositoryList && initialLoading ? undefined : rows}
      isPending={initialLoading}
      isStale={pageLoading}
      summary={<>Ansible Collections ({count})</>}
      errorTitle={
        error === null
          ? undefined
          : isRepositoryList
          ? `Error: ${error}`
          : error
      }
      emptyMessage={
        isStarred
          ? 'No starred collections on this page. Browse other pages to find your starred collections.'
          : 'No collections match your search or filters.'
      }
      pagination={
        totalPages > 1
          ? {
              type: 'page',
              pageSize: PAGE_SIZE,
              offset: (currentPage - 1) * PAGE_SIZE,
              totalCount,
              hasNextPage: !pageLoading && hasNextPage,
              hasPreviousPage: !pageLoading && hasPrevPage,
              onNextPage: nextPage,
              onPreviousPage: prevPage,
              showPageSizeOptions: false,
            }
          : { type: 'none' }
      }
    />
  );

  if (isRepositoryList) return table;

  return (
    <BuiCatalogFilterLayout
      label="Collection filters"
      filters={
        <>
          <SearchField
            aria-label="Search collections"
            placeholder="Search"
            isDisabled={initialLoading}
            value={searchQuery}
            onChange={setSearchQuery}
          />
          <BuiCatalogUserFilter {...userFilter} />
          <Combobox
            label="Source Type"
            options={buiFilterOptions(allSources)}
            isDisabled={initialLoading}
            selectedKey={sourceFilter}
            onSelectionChange={key => setSourceFilter(String(key ?? 'All'))}
          />
          <Combobox
            label="Tags"
            options={buiFilterOptions(allTags)}
            isDisabled={initialLoading}
            selectedKey={tagFilter}
            onSelectionChange={key => setTagFilter(String(key ?? 'All'))}
          />
          <Checkbox
            isSelected={showLatestOnly}
            onChange={setShowLatestOnly}
            isDisabled={initialLoading}
          >
            Show latest version only
          </Checkbox>
        </>
      }
    >
      {table}
    </BuiCatalogFilterLayout>
  );
}
