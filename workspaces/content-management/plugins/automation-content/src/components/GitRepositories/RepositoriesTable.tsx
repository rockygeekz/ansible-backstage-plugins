import {
  Cell,
  Column,
  Combobox,
  SearchField,
  type ColumnConfig,
} from '@backstage/ui';
import {
  BuiCatalogFilterLayout,
  BuiCatalogUserFilter,
} from '../CatalogList/BuiCatalogFilterLayout';
import { BuiCatalogResults } from '../CatalogList/BuiCatalogResults';
import { useBuiCatalogUserFilter } from '../CatalogList/useBuiCatalogUserFilter';
import { useEffect, useState, useMemo } from 'react';
import {
  Box,
  IconButton,
  Link,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from '@material-ui/core';
import MoreVertIcon from '@material-ui/icons/MoreVert';
import OpenInNewIcon from '@material-ui/icons/OpenInNew';
import Star from '@material-ui/icons/Star';
import StarBorder from '@material-ui/icons/StarBorder';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  EntityKindFilter,
  EntityListProvider,
  EntityTypeFilter,
  catalogApiRef,
  useEntityList,
  useStarredEntities,
} from '@backstage/plugin-catalog-react';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import { Progress } from '@backstage/core-components';

import HelpOutlineIcon from '@material-ui/icons/HelpOutline';
import GitHubIcon from '@material-ui/icons/GitHub';
import { getSourceUrl, formatTimeAgo } from '../CollectionsCatalog/utils';
import { EntityLinkButton, GitLabIcon, SyncStatusMap } from '../common';
import { useCollectionsStyles } from '../CollectionsCatalog/styles';
import {
  COLUMN_SOURCE_TOOLTIP,
  COLUMN_CONTAINS_TOOLTIP,
  COLUMN_LAST_ACTIVITY_TOOLTIP,
  COLUMN_LAST_SYNC_TOOLTIP,
  PAGE_SIZE,
} from './constants';
import { gitRepositoriesRouteRef } from '../../routes';
import { useLatestCIActivity } from './useLatestCIActivity';
import { usePaginatedGitRepos } from './usePaginatedGitRepos';
import { CONTENT_TYPES } from '@ansible/portal-extension-api';
import {
  NativeCatalogItemActions,
  useNativeCatalogColumns,
} from '@ansible/portal-extension-host/alpha';

const StarredIcon = () => <Star style={{ color: '#ffb74d' }} />;

const GitRepositoriesTypeFilter = () => {
  const { filters, updateFilters } = useEntityList();
  useEffect(() => {
    if (!filters.kind || !filters.type) {
      updateFilters(prev => ({
        ...prev,
        kind: new EntityKindFilter('Component', 'Component'),
        type: new EntityTypeFilter('git-repository'),
      }));
    }
  }, [filters.kind, filters.type, updateFilters]);
  return null;
};

const ColumnHeaderWithTooltip = ({
  label,
  tooltip,
}: {
  label: string;
  tooltip: string;
}) => (
  <Box display="inline-flex" alignItems="center" component="span">
    <span>{label}</span>
    <Tooltip title={tooltip} arrow placement="top">
      <HelpOutlineIcon
        style={{ fontSize: 14, marginLeft: 4, verticalAlign: 'middle' }}
      />
    </Tooltip>
  </Box>
);

interface RepositoriesTableProps {
  syncStatusMap: SyncStatusMap;
  onSourcesStatusChange?: (hasSources: boolean | null) => void;
}

const RepositoriesTableInner = ({
  syncStatusMap,
  onSourcesStatusChange,
}: RepositoriesTableProps) => {
  const classes = useCollectionsStyles();
  const catalogApi = useApi(catalogApiRef);
  const repositoriesPath = useRouteRef(gitRepositoriesRouteRef)();
  const { isStarredEntity, toggleStarredEntity } = useStarredEntities();
  const [search, setSearch] = useState('');
  const [sortDirection, setSortDirection] = useState<
    'ascending' | 'descending'
  >();
  const buiUser = useBuiCatalogUserFilter();
  const nativeColumns = useNativeCatalogColumns(
    CONTENT_TYPES.PLAYBOOK_REPOSITORY,
  );

  const starredFilter = useMemo(() => {
    if (!buiUser.isStarred) return undefined;
    return (entity: Entity) => isStarredEntity(entity);
  }, [buiUser.isStarred, isStarredEntity]);

  const {
    entities: paginatedEntities,
    loadedEntityCount,
    totalCount,
    initialLoading,
    loadingMore,
    error,
    currentPage,
    totalPages,
    hasNextPage,
    hasPrevPage,
    nextPage,
    prevPage,
    allSources,
    sourceFilter,
    setSourceFilter,
    refresh,
  } = usePaginatedGitRepos({
    catalogApi,
    onSourcesStatusChange,
    entityFilter: starredFilter,
  });

  const [menuAnchor, setMenuAnchor] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<Entity | null>(null);

  const { lastActivityMap, loading: lastActivityLoading } =
    useLatestCIActivity(paginatedEntities);

  const handleKebabOpen = (
    event: React.MouseEvent<HTMLElement>,
    entity: Entity,
  ) => {
    event.stopPropagation();
    setMenuAnchor({ left: event.clientX, top: event.clientY });
    setSelectedEntity(entity);
  };

  const handleKebabClose = () => {
    setMenuAnchor(null);
    setSelectedEntity(null);
  };

  const handleViewInSource = () => {
    if (selectedEntity) {
      const url = getSourceUrl(selectedEntity);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    }
    handleKebabClose();
  };

  const getSourceProviderName = (entity: Entity): string => {
    const provider = (
      entity.metadata?.annotations?.['ansible.io/scm-provider'] ?? ''
    ).toLowerCase();
    if (provider === 'gitlab') return 'GitLab';
    if (provider === 'github') return 'GitHub';
    if (provider === 'pah') return 'Private Automation Hub';
    if (provider) return provider.charAt(0).toUpperCase() + provider.slice(1);
    return '—';
  };

  const getSourceIcon = (entity: Entity) => {
    const provider = (
      entity.metadata?.annotations?.['ansible.io/scm-provider'] ?? ''
    ).toLowerCase();
    if (provider === 'gitlab') {
      return (
        <GitLabIcon
          style={{ fontSize: 20, marginRight: 8, color: '#FC6D26' }}
        />
      );
    }
    if (provider === 'github') {
      return <GitHubIcon style={{ fontSize: 20, marginRight: 8 }} />;
    }
    return null;
  };

  const getLastSyncForEntity = (entity: Entity): string => {
    const sourceId =
      entity.metadata?.annotations?.['ansible.io/discovery-source-id'];
    if (!sourceId) return '—';
    const status = syncStatusMap[sourceId];
    if (!status?.lastSyncTime) return 'Never synced';
    return formatTimeAgo(status.lastSyncTime);
  };

  const renderers = [
    {
      title: 'Git Repository',
      id: 'name',
      render: (entity: Entity) => {
        const repoName = entity.metadata?.title ?? entity.metadata?.name ?? '—';
        const linkPath = `${repositoriesPath}/${entity.metadata?.name ?? ''}`;
        return (
          <EntityLinkButton linkPath={linkPath} className={classes.entityLink}>
            {repoName}
          </EntityLinkButton>
        );
      },
    },
    {
      title: (
        <ColumnHeaderWithTooltip
          label="Source"
          tooltip={COLUMN_SOURCE_TOOLTIP}
        />
      ),
      id: 'source',
      render: (entity: Entity) => {
        const url = getSourceUrl(entity);
        const providerName = getSourceProviderName(entity);
        return (
          <Box display="flex" alignItems="center">
            {getSourceIcon(entity)}
            {url ? (
              <Link
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                color="primary"
                underline="hover"
                style={{ marginLeft: 8 }}
              >
                {providerName}
              </Link>
            ) : (
              <Typography
                variant="body2"
                component="span"
                style={{ marginLeft: 8 }}
              >
                {providerName}
              </Typography>
            )}
          </Box>
        );
      },
    },
    {
      title: (
        <ColumnHeaderWithTooltip
          label="Contains"
          tooltip={COLUMN_CONTAINS_TOOLTIP}
        />
      ),
      id: 'contains',
      render: (entity: Entity) => {
        const spec = entity.spec as
          | {
              repository_collection_count?: number;
              repository_ee_count?: number;
            }
          | undefined;
        const collectionCount = spec?.repository_collection_count ?? 0;
        const eeCount = spec?.repository_ee_count ?? 0;
        const parts: string[] = [];
        if (collectionCount > 0)
          parts.push(
            `${collectionCount} collection${collectionCount === 1 ? '' : 's'}`,
          );
        if (eeCount > 0) parts.push(`${eeCount} EE${eeCount === 1 ? '' : 's'}`);
        return (
          <Typography variant="body2" color="textSecondary">
            {parts.length > 0 ? parts.join(', ') : '—'}
          </Typography>
        );
      },
    },
    {
      title: (
        <ColumnHeaderWithTooltip
          label="Last Activity"
          tooltip={COLUMN_LAST_ACTIVITY_TOOLTIP}
        />
      ),
      id: 'lastActivity',
      render: (entity: Entity) => {
        const entry = lastActivityMap[stringifyEntityRef(entity)];
        const text = lastActivityLoading ? '—' : entry?.text ?? 'N/A';
        const url = entry?.url;
        return (
          <Typography variant="body2" color="textSecondary" component="span">
            {url ? (
              <Link
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                color="primary"
                underline="hover"
              >
                {text}
              </Link>
            ) : (
              text
            )}
          </Typography>
        );
      },
    },
    {
      title: (
        <ColumnHeaderWithTooltip
          label="Last Sync"
          tooltip={COLUMN_LAST_SYNC_TOOLTIP}
        />
      ),
      id: 'lastSync',
      render: (entity: Entity) => (
        <Typography variant="body2">{getLastSyncForEntity(entity)}</Typography>
      ),
    },
    ...nativeColumns,
    {
      title: 'Actions',
      id: 'actions',
      render: (entity: Entity) => {
        const isStarred = isStarredEntity(entity);
        const starredTitle = isStarred
          ? 'Remove from favorites'
          : 'Add to favorites';
        return (
          <div
            className={classes.flex}
            style={{ position: 'relative', zIndex: 1 }}
          >
            <Tooltip title={starredTitle}>
              <IconButton
                size="small"
                onClick={(e: React.MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleStarredEntity(entity);
                }}
                onMouseDown={(e: React.MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className={classes.actionButton}
                aria-label={starredTitle}
              >
                {isStarred ? <StarredIcon /> : <StarBorder />}
              </IconButton>
            </Tooltip>
            <IconButton
              size="small"
              onClick={(e: React.MouseEvent<HTMLElement>) =>
                handleKebabOpen(e, entity)
              }
              className={classes.actionButton}
              aria-label="Actions"
            >
              <MoreVertIcon />
            </IconButton>
          </div>
        );
      },
    },
  ];

  if (initialLoading) {
    return <Progress />;
  }

  if (error) {
    return <div>Error: {error}</div>;
  }

  if (loadedEntityCount === 0) {
    return (
      <Box className={classes.emptyState}>
        <Typography className={classes.emptyStateTitle}>
          No Git repositories found
        </Typography>
        <Typography className={classes.emptyStateDescription}>
          Sync your Ansible content sources to discover repositories that
          contain collections.
        </Typography>
      </Box>
    );
  }

  // The existing toolbar searches metadata.name on the current catalog page.
  const term = search.trim().toUpperCase();
  const matches = paginatedEntities.filter(entity =>
    entity.metadata.name.toUpperCase().includes(term),
  );
  if (sortDirection) {
    matches.sort(
      (left, right) =>
        (sortDirection === 'ascending' ? 1 : -1) *
        left.metadata.name.localeCompare(right.metadata.name),
    );
  }
  const rows = matches.map(entity => ({
    id: stringifyEntityRef(entity),
    entity,
  }));
  const columns: ColumnConfig<(typeof rows)[number]>[] = renderers.map(
    column => ({
      id: column.id,
      label: typeof column.title === 'string' ? column.title : column.id,
      header:
        typeof column.title === 'string'
          ? undefined
          : () => <Column id={column.id}>{column.title}</Column>,
      isRowHeader: column.id === 'name',
      isSortable: column.id === 'name',
      cell: ({ entity }) => <Cell>{column.render(entity)}</Cell>,
    }),
  );

  return (
    <>
      <BuiCatalogFilterLayout
        label="Git repository filters"
        filters={
          <>
            <BuiCatalogUserFilter {...buiUser} />
            <Combobox
              label="Source"
              options={allSources.map(({ value, label }) => ({
                id: value,
                label,
              }))}
              selectedKey={sourceFilter}
              onSelectionChange={key => setSourceFilter(String(key ?? 'All'))}
            />
          </>
        }
      >
        <SearchField
          aria-label="Search repositories"
          placeholder="Search"
          value={search}
          onChange={setSearch}
        />
        <BuiCatalogResults
          columnConfig={columns}
          data={rows}
          isStale={loadingMore}
          summary={`Git Repositories (${totalCount})`}
          emptyMessage="No records to display"
          sort={{
            descriptor: sortDirection
              ? { column: 'name', direction: sortDirection }
              : null,
            onSortChange: descriptor => setSortDirection(descriptor.direction),
          }}
          pagination={
            totalPages > 1
              ? {
                  type: 'page',
                  pageSize: PAGE_SIZE,
                  offset: (currentPage - 1) * PAGE_SIZE,
                  totalCount,
                  hasNextPage,
                  hasPreviousPage: hasPrevPage,
                  onNextPage: nextPage,
                  onPreviousPage: prevPage,
                  showPageSizeOptions: false,
                }
              : { type: 'none' }
          }
        />
      </BuiCatalogFilterLayout>
      <Menu
        anchorReference="anchorPosition"
        anchorPosition={
          menuAnchor
            ? { top: menuAnchor.top, left: menuAnchor.left }
            : undefined
        }
        open={Boolean(menuAnchor)}
        onClose={handleKebabClose}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem
          onClick={handleViewInSource}
          disabled={!selectedEntity || !getSourceUrl(selectedEntity)}
        >
          <OpenInNewIcon fontSize="small" style={{ marginRight: 8 }} />
          View in source
        </MenuItem>
        {selectedEntity && (
          <NativeCatalogItemActions
            entity={selectedEntity}
            contentType={CONTENT_TYPES.PLAYBOOK_REPOSITORY}
            onSubjectRemoved={() => {
              handleKebabClose();
              refresh();
            }}
          />
        )}
      </Menu>
    </>
  );
};

export const RepositoriesTable = (props: RepositoriesTableProps) => (
  <EntityListProvider>
    <GitRepositoriesTypeFilter />
    <RepositoriesTableInner {...props} />
  </EntityListProvider>
);
