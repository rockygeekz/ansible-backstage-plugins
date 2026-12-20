import { useLocation } from 'react-router-dom';
import {
  EEAnyTagFilter,
  normalizeDefinitionFilterValues,
  normalizeDefinitionOwnerValues,
} from './definitionFilters';
import { EEDefinitionsEmptyState } from './EEDefinitionsEmptyState';
import { Cell, SearchField, Select, type ColumnConfig } from '@backstage/ui';
import {
  BuiCatalogFilterLayout,
  BuiCatalogUserFilter,
  buiFilterOptions,
} from '../../CatalogList/BuiCatalogFilterLayout';
import { BuiCatalogResults } from '../../CatalogList/BuiCatalogResults';
import { useBuiCatalogUserFilter } from '../../CatalogList/useBuiCatalogUserFilter';
import { focusFirstAction, handleActionMenuKeyDown } from './actionMenuFocus';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { eeDefinitionsRouteRef } from '../../../routes';
import { CONTENT_TYPES } from '@ansible/portal-extension-api';
import { NativeCatalogItemActions } from '@ansible/portal-extension-host/alpha';
import {
  ANNOTATION_EDIT_URL,
  Entity,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { Progress } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import {
  catalogApiRef,
  EntityKindFilter,
  EntityListProvider,
  EntityOwnerFilter,
  EntityTypeFilter,
  EntityUserFilter,
  FavoriteEntity,
  useEntityList,
  useStarredEntities,
} from '@backstage/plugin-catalog-react';
import {
  Box,
  Chip,
  IconButton,
  Menu,
  MenuItem,
  Tooltip,
  Typography,
} from '@material-ui/core';
import { makeStyles } from '@material-ui/core/styles';
import MoreVert from '@material-ui/icons/MoreVert';
import OpenInNew from '@material-ui/icons/OpenInNew';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EntityLinkButton } from '@ansible/portal-plugin-sdk';
import { PAGE_SIZE } from './constants';
import { notificationStore } from '../../notifications/notificationStore';
import { downloadEntityAsTarArchive, safeEEDefinitionUrl } from './helpers';

const notifyDownloadFailed = () => {
  notificationStore.showNotification({
    title: 'Download failed',
    description: 'Could not load the execution environment. Please try again.',
    severity: 'error',
  });
};

const DESCRIPTION_TRUNCATE_LENGTH = 30;

const useStyles = makeStyles(theme => ({
  flex: {
    display: 'flex',
  },
  tagsContainer: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(1),
    alignItems: 'center',
  },
  actionButton: {
    cursor: 'pointer',
    padding: theme.spacing(0.5),
    position: 'relative',
    zIndex: 10,
    '&:hover': {
      opacity: 0.7,
    },
    '&:focus': {
      outline: 'none',
    },
  },
  entityLink: {
    cursor: 'pointer',
    color: theme.palette.primary.main,
    textDecoration: 'none',
    background: 'none',
    border: 'none',
    padding: 0,
    font: 'inherit',
    fontWeight: 'normal',
    textAlign: 'left',
    position: 'relative',
    zIndex: 10,
    '&:hover': {
      textDecoration: 'underline',
    },
  },
  description: {
    color: theme.palette.text.secondary,
    fontSize: 16,
    lineHeight: 1.6,
    padding: '16px 0',
    width: '100%',
    marginBottom: '16px',
  },
  descriptionCell: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    maxWidth: 240,
    minWidth: 0,
  },
  descriptionCellText: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    minWidth: 0,
    flex: 1,
  },
  descriptionCellTextFull: {
    minWidth: 0,
    flex: 1,
  },
  actionsMenuPaper: {
    padding: theme.spacing(1, 0),
    minWidth: 180,
  },
}));

const ExecutionEnvironmentTypeFilter = () => {
  const { filters, updateFilters } = useEntityList();
  const { type } = filters;

  useEffect(() => {
    if (!type) {
      updateFilters(prev => ({
        ...prev,
        kind: new EntityKindFilter('Component', 'Component'),
        type: new EntityTypeFilter(['execution-environment']),
      }));
    }
  }, [type, updateFilters]);

  return null;
};

export const EEListPage = () => {
  const definitionsRoute = useRouteRef(eeDefinitionsRouteRef);
  const classes = useStyles();
  const catalogApi = useApi(catalogApiRef);
  const {
    filters,
    queryParameters,
    entities: rawEntities,
    loading: catalogLoading,
    error,
    totalItems,
    limit,
    offset,
    setLimit,
    setOffset,
    updateFilters,
  } = useEntityList();
  const buiUser = useBuiCatalogUserFilter();
  const entities = useMemo(() => rawEntities ?? [], [rawEntities]);
  const { starredEntities = new Set<string>() } = useStarredEntities();
  const prevStarredSizeRef = useRef(starredEntities.size);
  const hasEverHadEntitiesRef = useRef(false);

  useEffect(() => {
    if (filters.user?.value === 'starred') {
      if (starredEntities.size > 0) {
        updateFilters({
          user: EntityUserFilter.starred(Array.from(starredEntities)),
        });
      } else if (prevStarredSizeRef.current > 0) {
        updateFilters({ user: EntityUserFilter.all() });
      }
    }
    prevStarredSizeRef.current = starredEntities.size;
  }, [starredEntities, filters.user?.value, updateFilters]);

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{
    column: string | number;
    direction: 'ascending' | 'descending';
  } | null>(null);
  const { key: navigationKey } = useLocation();
  const ownerQuery = JSON.stringify(
    normalizeDefinitionOwnerValues(queryParameters.owners),
  );
  const tagQuery = JSON.stringify(
    normalizeDefinitionFilterValues(queryParameters.tags),
  );
  const [ownerFilter, setOwnerFilter] = useState<string[]>(() =>
    normalizeDefinitionOwnerValues(
      queryParameters.owners ?? filters.owners?.values,
    ),
  );
  const [tagFilter, setTagFilter] = useState<string[]>(() =>
    normalizeDefinitionFilterValues(
      queryParameters.tags ?? filters.tags?.values,
    ),
  );
  const previousBookmark = useRef({ navigationKey, ownerQuery, tagQuery });
  useEffect(() => {
    const previous = previousBookmark.current;
    const navigated = previous.navigationKey !== navigationKey;
    if (navigated || previous.ownerQuery !== ownerQuery) {
      setOwnerFilter(normalizeDefinitionOwnerValues(JSON.parse(ownerQuery)));
    }
    if (navigated || previous.tagQuery !== tagQuery) {
      setTagFilter(normalizeDefinitionFilterValues(JSON.parse(tagQuery)));
    }
    previousBookmark.current = { navigationKey, ownerQuery, tagQuery };
  }, [navigationKey, ownerQuery, tagQuery]);
  useEffect(() => {
    updateFilters({
      owners: ownerFilter.length
        ? new EntityOwnerFilter(ownerFilter)
        : undefined,
      tags: tagFilter.length ? new EEAnyTagFilter(tagFilter) : undefined,
    });
  }, [ownerFilter, tagFilter, updateFilters]);
  const [allOwners, setAllOwners] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<string[]>(['All']);
  const [ownerNames, setOwnerNames] = useState<Map<string, string>>(new Map());
  const ownerNamesRef = useRef(ownerNames);
  ownerNamesRef.current = ownerNames;
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Fetch facets for filter dropdowns
  useEffect(() => {
    catalogApi
      .getEntityFacets({
        filter: { kind: 'Component', 'spec.type': 'execution-environment' },
        facets: ['spec.owner', 'metadata.tags'],
      })
      .then(
        (response: { facets: Record<string, Array<{ value: string }>> }) => {
          const owners = normalizeDefinitionOwnerValues(
            (response.facets['spec.owner'] ?? []).map(f => f.value),
          );
          const tags = (response.facets['metadata.tags'] ?? []).map(
            f => f.value,
          );
          owners.sort((a, b) => a.localeCompare(b));
          tags.sort((a, b) => a.localeCompare(b));
          setAllOwners(owners);
          setAllTags(['All', ...tags]);
        },
      )
      .catch(() => {
        setAllOwners([]);
        setAllTags(['All']);
      });
  }, [catalogApi]);

  // Resolve owner display names for current page entities
  useEffect(() => {
    if (entities.length === 0) return;

    const allOwnerRefs = Array.from(
      new Set(
        entities
          .map(e => e.spec?.owner)
          .filter((owner): owner is string => Boolean(owner)),
      ),
    );
    const unresolvedRefs = allOwnerRefs.filter(
      ref => !ownerNamesRef.current.has(ref),
    );
    if (unresolvedRefs.length === 0) return;

    const resolveOwners = async () => {
      try {
        const response = await catalogApi.getEntitiesByRefs({
          entityRefs: unresolvedRefs,
        });
        if (!isMountedRef.current) return;
        const nameMap = new Map<string, string>();
        for (const [index, ref] of unresolvedRefs.entries()) {
          const entity = response.items[index];
          const displayName =
            entity?.metadata?.title ?? entity?.metadata?.name ?? ref;
          nameMap.set(ref, displayName);
        }
        setOwnerNames(prev => new Map([...prev, ...nameMap]));
      } catch {
        if (!isMountedRef.current) return;
        const fallback = new Map(
          unresolvedRefs.map(ref => [ref, ref] as const),
        );
        setOwnerNames(prev => new Map([...prev, ...fallback]));
      }
    };
    void resolveOwners();
  }, [entities, catalogApi]);

  const initialLoading = catalogLoading;
  const totalCount = totalItems ?? 0;

  const [actionsMenuAnchor, setActionsMenuAnchor] =
    useState<null | HTMLElement>(null);
  const [menuAnchorPosition, setMenuAnchorPosition] = useState<
    { top: number; left: number } | undefined
  >(undefined);
  const actionButtons = useRef(new Map<string, HTMLButtonElement>());
  const lastMenuEntity = useRef<string>();
  const [actionsMenuEntity, setActionsMenuEntity] = useState<Entity | null>(
    null,
  );
  const actionsMenuSourceUrl = useMemo(() => {
    if (!actionsMenuEntity) return null;
    const annotations = actionsMenuEntity.metadata.annotations;
    const rawUrl =
      annotations?.['backstage.io/view-url'] ||
      annotations?.['backstage.io/source-location'] ||
      annotations?.[ANNOTATION_EDIT_URL] ||
      '';
    return safeEEDefinitionUrl(rawUrl, actionsMenuEntity.metadata.name);
  }, [actionsMenuEntity]);

  const handleActionsMenuOpen = (
    event: React.SyntheticEvent<HTMLElement>,
    entity: Entity,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    lastMenuEntity.current = stringifyEntityRef(entity);
    if (target) {
      const rect = target.getBoundingClientRect();
      setMenuAnchorPosition({ left: rect.left, top: rect.bottom });
    }
    setActionsMenuAnchor(target);
    setActionsMenuEntity(entity);
  };

  const handleActionsMenuClose = () => {
    setActionsMenuAnchor(null);
    setMenuAnchorPosition(undefined);
    setActionsMenuEntity(null);
  };

  if (initialLoading && !hasEverHadEntitiesRef.current) return <Progress />;
  if (error) return <div>Error: {error.toString()}</div>;

  // Preserve toolbar search and sorting over the current server page.
  const fields: Record<string, (entity: Entity) => unknown> = {
    name: entity => entity.metadata.name,
    owner: entity => entity.spec?.owner,
    description: entity => entity.metadata.description,
    tags: entity => entity.metadata.tags,
  };
  const term = search.trim().toUpperCase();
  const visibleEntities = entities.filter(entity =>
    Object.values(fields).some(read =>
      String(read(entity) ?? '')
        .toUpperCase()
        .includes(term),
    ),
  );
  const sortField = sort ? fields[String(sort.column)] : undefined;
  if (sort && sortField) {
    const direction = sort.direction === 'ascending' ? 1 : -1;
    visibleEntities.sort(
      (a, b) =>
        direction *
        String(sortField(a) ?? '').localeCompare(String(sortField(b) ?? '')),
    );
  }
  const rows = visibleEntities.map(entity => ({
    id: stringifyEntityRef(entity),
    entity,
  }));

  const renderers = [
    {
      title: 'Name',
      id: 'name',
      render: (entity: Entity) => {
        const entityName = entity.metadata.name;
        const namespace = entity.metadata.namespace ?? 'default';
        const linkPath = `${definitionsRoute?.() ?? ''}/${encodeURIComponent(
          namespace,
        )}/${encodeURIComponent(entityName)}`;
        return definitionsRoute ? (
          <EntityLinkButton linkPath={linkPath} className={classes.entityLink}>
            {entityName}
          </EntityLinkButton>
        ) : (
          entityName
        );
      },
    },
    {
      title: 'Owner',
      id: 'owner',
      render: (entity: Entity) => {
        const ownerRef = entity.spec?.owner as string | undefined;
        const ownerName = ownerRef
          ? ownerNames.get(ownerRef) || ownerRef
          : 'Unknown';
        return <div>{ownerName}</div>;
      },
    },
    {
      title: 'Description',
      id: 'description',
      render: (entity: Entity) => {
        const desc = entity?.metadata?.description ?? '';
        const displayText = desc || '—';
        const isLong = desc.length > DESCRIPTION_TRUNCATE_LENGTH;
        const cell = (
          <Tooltip
            title={isLong ? desc : ''}
            placement="bottom-start"
            leaveDelay={0}
            enterDelay={300}
          >
            <Box className={classes.descriptionCell}>
              <Typography
                className={
                  isLong
                    ? classes.descriptionCellText
                    : classes.descriptionCellTextFull
                }
                variant="body2"
              >
                {displayText}
              </Typography>
            </Box>
          </Tooltip>
        );
        return cell;
      },
    },
    {
      title: 'Tags',
      id: 'tags',
      render: (entity: Entity) => (
        <div className={classes.tagsContainer}>
          {(entity.metadata.tags ?? []).slice(0, 3).map((t: string) => (
            <Chip key={t} label={t} size="small" />
          ))}
          {(entity.metadata.tags?.length ?? 0) > 3 && (
            <Chip
              label={`+${(entity.metadata.tags?.length ?? 0) - 3}`}
              size="small"
            />
          )}
        </div>
      ),
    },
    {
      title: 'Actions',
      id: 'actions',
      render: (entity: Entity) => {
        const entityName = entity.metadata?.name;
        const ref = stringifyEntityRef(entity);
        return (
          <div
            className={classes.flex}
            style={{ position: 'relative', zIndex: 1 }}
          >
            <FavoriteEntity entity={entity} style={{ padding: 0 }} />
            <Tooltip title="Actions">
              <IconButton
                ref={button => {
                  if (button) actionButtons.current.set(ref, button);
                  else actionButtons.current.delete(ref);
                }}
                size="small"
                onClick={(e: React.MouseEvent<HTMLElement>) =>
                  handleActionsMenuOpen(e, entity)
                }
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    handleActionsMenuOpen(event, entity);
                  }
                }}
                onMouseDown={(e: React.MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                className={classes.actionButton}
                aria-label="Actions"
                aria-haspopup="true"
                aria-controls={
                  actionsMenuEntity?.metadata?.name === entityName
                    ? 'ee-actions-menu'
                    : undefined
                }
              >
                <MoreVert fontSize="small" />
              </IconButton>
            </Tooltip>
          </div>
        );
      },
    },
  ];

  if (totalCount > 0 || entities.length > 0) {
    hasEverHadEntitiesRef.current = true;
  }
  // Keep filters available when a bookmarked search has no matches on first load.
  const hasActiveFilters = Object.entries(filters).some(
    ([name, filter]) =>
      name !== 'kind' &&
      name !== 'type' &&
      filter !== undefined &&
      !(name === 'user' && filters.user?.value === 'all'),
  );
  const hasEntities =
    hasEverHadEntitiesRef.current ||
    hasActiveFilters ||
    ownerFilter.length > 0 ||
    tagFilter.length > 0;

  const columns: ColumnConfig<(typeof rows)[number]>[] = renderers.map(
    column => ({
      id: column.id,
      label: column.title,
      isRowHeader: column.id === 'name',
      isSortable: column.id in fields,
      cell: ({ entity }) => <Cell>{column.render(entity)}</Cell>,
    }),
  );
  const pageSize = limit ?? PAGE_SIZE;
  const pageOffset = offset ?? 0;
  const actionsMenu = (
    <Menu
      id="ee-actions-menu"
      anchorEl={actionsMenuAnchor}
      anchorReference="anchorPosition"
      anchorPosition={
        menuAnchorPosition
          ? {
              top: menuAnchorPosition.top,
              left: menuAnchorPosition.left,
            }
          : undefined
      }
      keepMounted
      disableAutoFocusItem
      disableRestoreFocus
      TransitionProps={{
        onEntered: focusFirstAction,
        onExited: () => {
          const ref = lastMenuEntity.current;
          if (ref)
            requestAnimationFrame(() =>
              actionButtons.current.get(ref)?.focus(),
            );
        },
      }}
      MenuListProps={{ onKeyDownCapture: handleActionMenuKeyDown }}
      open={Boolean(actionsMenuAnchor)}
      onClose={handleActionsMenuClose}
      anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      onClick={(e: React.MouseEvent) => e.stopPropagation()}
      PaperProps={{ className: classes.actionsMenuPaper }}
    >
      {actionsMenuEntity && [
        <NativeCatalogItemActions
          key="contributions"
          entity={actionsMenuEntity}
          contentType={CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION}
        />,
        actionsMenuEntity.metadata.annotations?.[
          'ansible.io/download-experience'
        ]
          ?.toString()
          .toLowerCase()
          .trim() === 'true' && (
          <MenuItem
            key="download"
            onClick={() => {
              const entityRef = `${actionsMenuEntity.kind}:${
                actionsMenuEntity.metadata.namespace || 'default'
              }/${actionsMenuEntity.metadata.name}`;
              handleActionsMenuClose();
              catalogApi
                .getEntityByRef(entityRef)
                .then((entity: Entity | undefined) => {
                  if (!entity) {
                    notifyDownloadFailed();
                    return;
                  }
                  if (!downloadEntityAsTarArchive(entity)) {
                    notifyDownloadFailed();
                  }
                })
                .catch(() => notifyDownloadFailed());
            }}
          >
            Download
          </MenuItem>
        ),
        actionsMenuSourceUrl && (
          <MenuItem
            key="source"
            onClick={() => {
              window.open(
                actionsMenuSourceUrl,
                '_blank',
                'noopener,noreferrer',
              );
              handleActionsMenuClose();
            }}
          >
            <Box display="flex" alignItems="center" style={{ gap: 8 }}>
              <span>View in source</span>
              <OpenInNew fontSize="small" />
            </Box>
          </MenuItem>
        ),
      ]}
    </Menu>
  );

  if (!hasEntities) {
    return <EEDefinitionsEmptyState />;
  }

  return (
    <>
      <Typography variant="body1" className={classes.description}>
        Browse saved Execution Environment definitions from the catalog.
      </Typography>
      <BuiCatalogFilterLayout
        label="EE definition filters"
        filters={
          <>
            <BuiCatalogUserFilter {...buiUser} />
            <Select
              label="Owner"
              placeholder="All"
              selectionMode="multiple"
              options={buiFilterOptions(['All', ...allOwners, ...ownerFilter])}
              value={ownerFilter}
              onChange={keys =>
                setOwnerFilter(
                  keys.includes('All')
                    ? []
                    : normalizeDefinitionOwnerValues(keys),
                )
              }
            />
            <Select
              label="Tags"
              placeholder="All"
              selectionMode="multiple"
              options={buiFilterOptions([...allTags, ...tagFilter])}
              value={tagFilter}
              onChange={keys =>
                setTagFilter(
                  keys.includes('All')
                    ? []
                    : normalizeDefinitionFilterValues(keys),
                )
              }
            />
          </>
        }
      >
        <SearchField
          aria-label="Search EE definitions"
          placeholder="Search"
          value={search}
          onChange={setSearch}
        />
        <BuiCatalogResults
          columnConfig={columns}
          data={rows}
          isStale={initialLoading}
          summary={`Execution Environments definition files (${totalCount})`}
          emptyMessage="No records to display"
          sort={{ descriptor: sort, onSortChange: setSort }}
          pagination={{
            type: 'page',
            pageSize,
            offset: pageOffset,
            totalCount,
            pageSizeOptions: [...new Set([10, 20, 50, 100, pageSize])].sort(
              (a, b) => a - b,
            ),
            hasNextPage: !initialLoading && pageOffset + pageSize < totalCount,
            hasPreviousPage: !initialLoading && pageOffset > 0,
            onNextPage: () => setOffset?.(pageOffset + pageSize),
            onPreviousPage: () =>
              setOffset?.(Math.max(0, pageOffset - pageSize)),
            onPageSizeChange: size => {
              setOffset?.(0);
              setLimit?.(size);
            },
          }}
        />
      </BuiCatalogFilterLayout>
      {actionsMenu}
    </>
  );
};

export const EntityCatalogContent = () => (
  <EntityListProvider pagination={{ mode: 'offset', limit: PAGE_SIZE }}>
    <ExecutionEnvironmentTypeFilter />
    <EEListPage />
  </EntityListProvider>
);
