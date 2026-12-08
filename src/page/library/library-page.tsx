import type { Space } from '@contract/api';
import { ListMusic, Music, Plus, SearchX } from 'lucide-react';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useScoreList } from '@/entity/score/score-api';
import { useSetlistList } from '@/entity/setlist/setlist-api';
import { useDeclareActiveSpace } from '@/entity/space/active-space';
import { UserAvatarLink } from '@/feature/auth/user-card';
import { ScoreListItem } from '@/feature/library-item/score-list-item';
import { SetlistListItem } from '@/feature/library-item/setlist-list-item';
import { SortMenu } from '@/feature/library-search/sort-menu';
import { useLibrarySortStore, type LibraryCollection, type SortState } from '@/feature/library-search/sort-store';
import { useImportDialogStore } from '@/feature/score-import/import-dialog-store';
import { useCreateSetlistDialogStore } from '@/feature/setlist-edit/create-setlist-dialog';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { useText } from '@/shared/i18n/text';
import { useSearchQuery } from '@/shared/lib/use-search-query';
import { CardGrid, CardGridSkeleton } from '@/shared/ui/card-grid';
import { EmptyState } from '@/shared/ui/empty-state';
import { FloatingActionButton } from '@/shared/ui/floating-action-button';
import { PageGutter } from '@/shared/ui/page-gutter';
import { ArrivalFadeIn, FadeSwap, ResultSwap, TextFadeSwap } from '@/shared/ui/page-arrival';
import { PageHeader } from '@/shared/ui/page-header';
import { EdgeFadeScrollContent } from '@/shared/ui/scroll-edge-fade';
import { SearchField } from '@/shared/ui/search-field';
import { TabSwitch } from '@/shared/ui/tab-switch';
import { useLastCollectionStore } from './last-collection-store';
import { LIBRARY_TEXT } from './library-text';
import { TeamAddButton } from './team-add-button';

const COLLECTION_SKELETON_COUNT = 6;

function parseCollection(tab: string | null): LibraryCollection | undefined {
  return tab === 'score' || tab === 'setlist' ? tab : undefined;
}

/** An explicit `?tab=` wins (deep links, back buttons); a bare library URL reopens the last tab left on. */
function useLibraryCollection(space: Space) {
  const [searchParams, setSearchParams] = useSearchParams();
  const remembered = useLastCollectionStore(state => state.bySpace[space]);
  const remember = useLastCollectionStore(state => state.remember);
  const collection = parseCollection(searchParams.get('tab')) ?? remembered;
  useEffect(() => remember(space, collection), [remember, space, collection]);
  const selectCollection = (next: LibraryCollection) => setSearchParams({ tab: next }, { replace: true });
  return { collection, selectCollection };
}

function listRequestKey(query: string, { sort, order }: SortState) {
  return `${sort}:${order}:${query}`;
}

interface CollectionProps {
  space: Space;
  query: string;
}

function ScoreCollection({ space, query }: CollectionProps) {
  const text = useText(LIBRARY_TEXT);
  const sortState = useLibrarySortStore(state => state.score);
  const { data, isPending, isPlaceholderData } = useScoreList({ space, query: query || undefined, ...sortState });
  const emptyState = query
    ? <EmptyState icon={<SearchX />} title={text.noMatchingScores} />
    : <EmptyState icon={<Music />} title={text.noScoresTitle} description={text.noScoresDescription[space]} />;
  return (
    <ResultSwap requestKey={listRequestKey(query, sortState)} isPlaceholderData={isPlaceholderData}>
      {isPending
        ? <CardGridSkeleton count={COLLECTION_SKELETON_COUNT} />
        : data?.length
          ? <CardGrid isStale={isPlaceholderData}>{data.map(score => <ScoreListItem key={score.id} score={score} />)}</CardGrid>
          : emptyState}
    </ResultSwap>
  );
}

function SetlistCollection({ space, query }: CollectionProps) {
  const text = useText(LIBRARY_TEXT);
  const sortState = useLibrarySortStore(state => state.setlist);
  const { data, isPending, isPlaceholderData } = useSetlistList({ space, query: query || undefined, ...sortState });
  const emptyState = query
    ? <EmptyState icon={<SearchX />} title={text.noMatchingSetlists} />
    : <EmptyState icon={<ListMusic />} title={text.noSetlistsTitle} description={text.noSetlistsDescription} />;
  return (
    <ResultSwap requestKey={listRequestKey(query, sortState)} isPlaceholderData={isPlaceholderData}>
      {isPending
        ? <CardGridSkeleton count={COLLECTION_SKELETON_COUNT} />
        : data?.length
          ? <CardGrid isStale={isPlaceholderData}>{data.map(setlist => <SetlistListItem key={setlist.id} setlist={setlist} />)}</CardGrid>
          : emptyState}
    </ResultSwap>
  );
}

/** The unfiltered lists a library tab opens on, in the sort its collections show. */
export function useLibraryOpeningLists(space: Space) {
  const sortState = useLibrarySortStore(state => state);
  useScoreList({ space, ...sortState.score });
  useSetlistList({ space, ...sortState.setlist });
}

function LibraryCounts({ space }: { space: Space }) {
  const text = useText(LIBRARY_TEXT);
  const scores = useScoreList({ space, sort: 'created', order: 'desc' });
  const setlists = useSetlistList({ space, sort: 'created', order: 'desc' });
  // A blank line holds the subtitle's height, so the counts arriving never push the tabs and the list down.
  if (!scores.data || !setlists.data) return ' ';
  return <ArrivalFadeIn>{text.counts(setlists.data.length, scores.data.length)}</ArrivalFadeIn>;
}

/** One page for both libraries: `/library` (personal) and `/team` (shared). */
export function LibraryPage({ space }: { space: Space }) {
  const text = useText(LIBRARY_TEXT);
  const commonText = useText(COMMON_TEXT);
  const { collection, selectCollection } = useLibraryCollection(space);
  const { query, setQuery, settledQuery } = useSearchQuery();
  const sortState = useLibrarySortStore(state => state[collection]);
  const selectSort = useLibrarySortStore(state => state.select);
  const openImport = useImportDialogStore(state => state.open);
  const openCreateSetlist = useCreateSetlistDialogStore(state => state.open);
  useDeclareActiveSpace(space);

  return (
    <div className="flex h-full flex-col">
      {/* Title, tabs and search stay outside the scroller so the wheel only moves the collection. Same 8px gutter as the scroller keeps both columns aligned. */}
      <div className="thin-scroll shrink-0 overflow-hidden">
        <PageGutter>
          <PageHeader
            title={<TextFadeSwap swapKey={space}>{text.title[space]}</TextFadeSwap>}
            subtitle={<TextFadeSwap swapKey={space}><LibraryCounts space={space} /></TextFadeSwap>}
            actions={<UserAvatarLink to="/setting" className="desktop:hidden" />}
            className="mb-0 pb-0.5"
          >
            <div className="flex flex-col gap-3 @xl:flex-row">
              <TabSwitch
                className="@xl:w-60 @xl:shrink-0"
                label={text.collectionType}
                value={collection}
                onChange={selectCollection}
                options={[
                  { value: 'score', label: commonText.score, icon: <Music />, tone: 'score' },
                  { value: 'setlist', label: commonText.setlist, icon: <ListMusic />, tone: 'setlist' },
                ]}
              />
              <div className="flex flex-1 gap-2">
                <SearchField className="h-10.5 flex-1" value={query} onChange={setQuery} placeholder={collection === 'score' ? text.searchScores : text.searchSetlists} />
                <SortMenu state={sortState} onSelect={sort => selectSort(collection, sort)} />
              </div>
            </div>
          </PageHeader>
        </PageGutter>
      </div>
      {/* Swapped by space: switching libraries starts the list at the top with its own data, never the other space's list dimmed as a placeholder. */}
      <FadeSwap swapKey={space} className="flex min-h-0 flex-1 flex-col">
        <EdgeFadeScrollContent className="pb-(--shell-bottom-inset)">
          <PageGutter>
            <FadeSwap swapKey={collection}>
              {collection === 'score' ? <ScoreCollection space={space} query={settledQuery} /> : <SetlistCollection space={space} query={settledQuery} />}
            </FadeSwap>
          </PageGutter>
        </EdgeFadeScrollContent>
      </FadeSwap>
      {space === 'team'
        ? <TeamAddButton collection={collection} />
        : collection === 'score'
          ? <FloatingActionButton label={text.importScore} tone="score" onClick={() => openImport(space)}><Plus /></FloatingActionButton>
          : <FloatingActionButton label={text.newSetlist} tone="setlist" onClick={() => openCreateSetlist(space)}><Plus /></FloatingActionButton>}
    </div>
  );
}
