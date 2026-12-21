import { useEffect, useMemo, useState } from 'react';
import {
  Cell,
  Combobox,
  Flex,
  Link,
  SearchField,
  Text,
  type ColumnConfig,
} from '@backstage/ui';
import { useTheme } from '@material-ui/core/styles';
import CheckCircleOutline from '@material-ui/icons/CheckCircleOutline';
import CancelOutlined from '@material-ui/icons/CancelOutlined';
import NotInterestedOutlined from '@material-ui/icons/NotInterestedOutlined';
import SyncOutlined from '@material-ui/icons/SyncOutlined';
import ScheduleOutlined from '@material-ui/icons/ScheduleOutlined';
import BlockOutlined from '@material-ui/icons/BlockOutlined';
import HelpOutline from '@material-ui/icons/HelpOutline';
import {
  useApi,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import { Progress } from '@backstage/core-components';
import { Box, Typography } from '@material-ui/core';
import {
  BuiCatalogFilterLayout,
  buiFilterOptions,
} from '../CatalogList/BuiCatalogFilterLayout';
import { BuiCatalogResults } from '../CatalogList/BuiCatalogResults';
import { useCollectionsStyles } from '../CollectionsCatalog/styles';
import { formatTimeAgo } from '../CollectionsCatalog/utils';
import { CIActivityRow, STATUS_LABELS } from './ciActivityUtils';
import { ciActivityCache, CIActivityCacheState } from './ciActivityCache';

export type { CIActivityRow };

const PAGE_SIZE = 10;

export interface RepositoriesCIActivityTabProps {
  filterByEntity?: Entity | null;
  cachedEntities?: Entity[];
}

function statusLabel(status: string): string {
  if (status === 'All') return 'All';
  return status.replaceAll('_', ' ');
}

export const RepositoriesCIActivityTab = ({
  filterByEntity,
  cachedEntities,
}: RepositoriesCIActivityTabProps = {}) => {
  const theme = useTheme();
  const classes = useCollectionsStyles();
  const catalogApi = useApi(catalogApiRef);
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);

  const [cacheState, setCacheState] = useState<CIActivityCacheState | null>(
    () => ciActivityCache.getState(),
  );
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [triggerFilter, setTriggerFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [pageOffset, setPageOffset] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = ciActivityCache.subscribe(setCacheState);

    if (filterByEntity) {
      void ciActivityCache.startLoading(
        [filterByEntity],
        discoveryApi,
        fetchApi,
      );
    } else if (cachedEntities && cachedEntities.length > 0) {
      void ciActivityCache.startLoading(cachedEntities, discoveryApi, fetchApi);
    } else {
      catalogApi
        .getEntities({
          filter: [{ kind: 'Component', 'spec.type': 'git-repository' }],
        })
        .then(response => {
          if (cancelled) return undefined;
          const items = Array.isArray(response)
            ? response
            : (response?.items ?? []);
          return ciActivityCache.startLoading(items, discoveryApi, fetchApi);
        })
        .catch(e => {
          if (cancelled) return;
          ciActivityCache.setError(
            e instanceof Error ? e.message : 'Failed to load entities',
          );
        });
    }

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [discoveryApi, fetchApi, catalogApi, filterByEntity, cachedEntities]);

  const rows = useMemo(() => cacheState?.rows ?? [], [cacheState?.rows]);
  const loading = cacheState?.loading ?? !cacheState;
  const fetchingMore = cacheState?.fetchingMore ?? false;
  const error = cacheState?.error ?? null;

  const statusOptions = useMemo(() => {
    const statuses = Array.from(new Set(rows.map(r => r.status))).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
    return ['All', ...statuses];
  }, [rows]);

  const triggerOptions = useMemo(() => {
    const triggers = Array.from(new Set(rows.map(r => r.trigger))).sort(
      (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
    return ['All', ...triggers];
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(row => {
      if (statusFilter !== 'All' && row.status !== statusFilter) return false;
      if (triggerFilter !== 'All' && row.trigger !== triggerFilter)
        return false;
      if (!q) return true;
      return [
        row.project,
        row.eventDisplay,
        row.trigger,
        STATUS_LABELS[row.status],
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, statusFilter, triggerFilter, search]);

  useEffect(() => {
    setPageOffset(0);
  }, [statusFilter, triggerFilter, search]);

  const totalCount = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safeOffset = Math.min(pageOffset, (totalPages - 1) * PAGE_SIZE);
  const pageRows = filteredRows.slice(safeOffset, safeOffset + PAGE_SIZE);

  const getStatusIcon = (status: CIActivityRow['status']) => {
    const iconProps = { style: { fontSize: 20 }, 'aria-hidden': true as const };
    const grey = theme.palette.grey[600];
    switch (status) {
      case 'success':
        return (
          <CheckCircleOutline
            {...iconProps}
            style={{ ...iconProps.style, color: theme.palette.success.main }}
          />
        );
      case 'failure':
        return (
          <CancelOutlined
            {...iconProps}
            style={{ ...iconProps.style, color: theme.palette.error.main }}
          />
        );
      case 'cancelled':
        return (
          <NotInterestedOutlined
            {...iconProps}
            style={{ ...iconProps.style, color: grey }}
          />
        );
      case 'in_progress':
        return (
          <SyncOutlined
            {...iconProps}
            style={{ ...iconProps.style, color: theme.palette.info.main }}
          />
        );
      case 'queued':
        return (
          <ScheduleOutlined
            {...iconProps}
            style={{ ...iconProps.style, color: theme.palette.warning.main }}
          />
        );
      case 'skipped':
        return (
          <BlockOutlined
            {...iconProps}
            style={{ ...iconProps.style, color: grey }}
          />
        );
      default:
        return (
          <HelpOutline
            {...iconProps}
            style={{ ...iconProps.style, color: grey }}
          />
        );
    }
  };

  const columns: ColumnConfig<CIActivityRow>[] = [
    {
      id: 'status',
      label: 'Status',
      cell: row => (
        <Cell>
          <Flex align="center" gap="2">
            {getStatusIcon(row.status)}
            <Text>{STATUS_LABELS[row.status]}</Text>
          </Flex>
        </Cell>
      ),
    },
    {
      id: 'project',
      label: 'Project',
      isRowHeader: true,
      cell: row => (
        <Cell>
          {row.projectUrl ? (
            <Link
              href={row.projectUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {row.project}
            </Link>
          ) : (
            row.project
          )}
        </Cell>
      ),
    },
    {
      id: 'event',
      label: 'Event',
      cell: row => (
        <Cell>
          {row.runUrl ? (
            <Link href={row.runUrl} target="_blank" rel="noopener noreferrer">
              {row.eventDisplay}
            </Link>
          ) : (
            row.eventDisplay
          )}
        </Cell>
      ),
    },
    {
      id: 'trigger',
      label: 'Trigger',
      cell: row => <Cell>{row.trigger}</Cell>,
    },
    {
      id: 'time',
      label: 'Time',
      cell: row => <Cell>{row.time ? formatTimeAgo(row.time) : '—'}</Cell>,
    },
  ];

  if (loading) {
    return <Progress />;
  }

  if (error) {
    return (
      <Box className={classes.emptyStateContainer}>
        <Box className={classes.emptyState}>
          <Typography
            variant="h4"
            className={classes.emptyStateTitle}
            style={{ fontSize: '1.75rem' }}
          >
            Unable to load CI activity
          </Typography>
          <Typography
            variant="body1"
            className={classes.emptyStateDescription}
            style={{ fontSize: '1.125rem' }}
          >
            {error}
          </Typography>
        </Box>
      </Box>
    );
  }

  if (rows.length === 0 && !fetchingMore) {
    return (
      <Box className={classes.emptyStateContainer}>
        <Box className={classes.emptyState}>
          <Typography
            variant="h4"
            className={classes.emptyStateTitle}
            style={{ fontSize: '1.75rem' }}
          >
            No CI activity yet
          </Typography>
          <Typography
            variant="body1"
            className={classes.emptyStateDescription}
            style={{ fontSize: '1.125rem' }}
          >
            {filterByEntity
              ? 'CI activity for this repository will appear here after workflow or pipeline runs.'
              : 'CI activity from your GitHub and GitLab repositories will appear here after workflow or pipeline runs. Configure GitHub OAuth and GitLab integration in Backstage to see data.'}
          </Typography>
        </Box>
      </Box>
    );
  }

  return (
    <BuiCatalogFilterLayout
      label="CI activity filters"
      filters={
        <>
          <Combobox
            label="Status"
            options={statusOptions.map(value => ({
              id: value,
              label: statusLabel(value),
            }))}
            selectedKey={statusFilter}
            onSelectionChange={key => setStatusFilter(String(key ?? 'All'))}
          />
          <Combobox
            label="Trigger"
            options={buiFilterOptions(triggerOptions)}
            selectedKey={triggerFilter}
            onSelectionChange={key => setTriggerFilter(String(key ?? 'All'))}
          />
        </>
      }
    >
      <SearchField
        aria-label="Search CI activity"
        placeholder="Search"
        value={search}
        onChange={setSearch}
      />
      <BuiCatalogResults
        columnConfig={columns}
        data={pageRows}
        isStale={fetchingMore}
        summary={
          <span data-testid="table-title">{`CI Activity (${totalCount})`}</span>
        }
        emptyMessage="No CI activity matches your search or filters."
        pagination={
          totalPages > 1
            ? {
                type: 'page',
                pageSize: PAGE_SIZE,
                offset: safeOffset,
                totalCount,
                hasNextPage: safeOffset + PAGE_SIZE < totalCount,
                hasPreviousPage: safeOffset > 0,
                onNextPage: () => setPageOffset(o => o + PAGE_SIZE),
                onPreviousPage: () =>
                  setPageOffset(o => Math.max(0, o - PAGE_SIZE)),
                showPageSizeOptions: false,
              }
            : { type: 'none' }
        }
      />
    </BuiCatalogFilterLayout>
  );
};
