import { Music } from 'lucide-react';
import { scoreCollectionPath, setlistCollectionPath } from '@/entity/space/space-path';
import { ScoreListItem } from '@/feature/library-item/score-list-item';
import { SetlistListItem } from '@/feature/library-item/setlist-list-item';
import { useText } from '@/shared/i18n/text';
import { useDeviceTier, type DeviceTier } from '@/shared/lib/device-tier';
import { useSearchQuery } from '@/shared/lib/use-search-query';
import { EmptyState } from '@/shared/ui/empty-state';
import { CardGrid, CardGridSkeleton } from '@/shared/ui/card-grid';
import { FadeSwap } from '@/shared/ui/page-arrival';
import { PageGutter } from '@/shared/ui/page-gutter';
import { EdgeFadeScrollContent } from '@/shared/ui/scroll-edge-fade';
import { StatCard } from '@/shared/ui/stat-card';
import { HomeHeader } from './home-header';
import { HOME_TEXT } from './home-text';
import { RecentShelf } from './recent-shelf';
import { SearchResult } from './search-result';
import { byRecentlyOpened, useScoresFromBothSpaces, useSetlistsFromBothSpaces } from './use-both-spaces';

const RECENT_LIMIT_BY_TIER: Record<DeviceTier, number> = { phone: 3, tablet: 6, desktop: 3 };

const byNewest = (left: { createdAt: string }, right: { createdAt: string }) => right.createdAt.localeCompare(left.createdAt);

/** Everything in both libraries; the same queries as the library headers, so the counts are shared from cache. */
export function useLibraryTotals() {
  return {
    scores: useScoresFromBothSpaces({ sort: 'created', order: 'desc' }, byNewest),
    setlists: useSetlistsFromBothSpaces({ sort: 'created', order: 'desc' }, byNewest),
  };
}

export function useRecentLists() {
  const recentLimit = RECENT_LIMIT_BY_TIER[useDeviceTier()];
  return {
    recentLimit,
    scores: useScoresFromBothSpaces({ sort: 'opened', order: 'desc', limit: recentLimit }, byRecentlyOpened),
    setlists: useSetlistsFromBothSpaces({ sort: 'opened', order: 'desc', limit: recentLimit }, byRecentlyOpened),
  };
}

function LibraryStats() {
  const { scores, setlists } = useLibraryTotals();
  return (
    <div className="grid grid-cols-2 gap-3 @xl:gap-4">
      <StatCard
        kind="score"
        count={scores.isPending ? undefined : scores.items.length}
        to={scoreCollectionPath('personal')}
      />
      <StatCard
        kind="setlist"
        count={setlists.isPending ? undefined : setlists.items.length}
        to={setlistCollectionPath('personal')}
      />
    </div>
  );
}

function RecentContent() {
  const text = useText(HOME_TEXT);
  const { recentLimit, scores, setlists } = useRecentLists();

  if (scores.isPending || setlists.isPending) {
    return (
      <RecentShelf title={text.recentScores} moreTo={scoreCollectionPath('personal')}>
        <CardGridSkeleton count={recentLimit} />
      </RecentShelf>
    );
  }
  const scoreItems = scores.items;
  const setlistItems = setlists.items;

  if (scoreItems.length === 0) {
    return (
      <EmptyState
        icon={<Music />}
        title={text.welcomeTitle}
        description={text.welcomeDescription}
      />
    );
  }

  return (
    <>
      {setlistItems.length > 0 && (
        <RecentShelf title={text.recentSetlists} moreTo={setlistCollectionPath('personal')}>
          <CardGrid>
            {setlistItems.map(setlist => <SetlistListItem key={setlist.id} setlist={setlist} />)}
          </CardGrid>
        </RecentShelf>
      )}
      <RecentShelf title={text.recentScores} moreTo={scoreCollectionPath('personal')}>
        <CardGrid>
          {scoreItems.map(score => <ScoreListItem key={score.id} score={score} />)}
        </CardGrid>
      </RecentShelf>
    </>
  );
}

export function HomePage() {
  const { query, setQuery, settledQuery } = useSearchQuery();

  return (
    // Header and library stats stay put; only the content below them scrolls.
    <div className="flex h-full flex-col">
      {/* Phone and tablet: brand wash behind the header, content lifted onto a sheet that overlaps it so the rounded corners show the wash. */}
      <div className="flow-root shrink-0 bg-linear-to-br from-brand-from/20 to-brand-via/20 pb-6 desktop:bg-none desktop:pb-0">
        <PageGutter>
          <HomeHeader query={query} onQueryChange={setQuery} />
        </PageGutter>
      </div>
      <div className="relative -mt-6 flex min-h-0 flex-1 flex-col rounded-t-sheet bg-canvas pt-5 desktop:mt-0 desktop:rounded-none desktop:pt-0">
        {/* Stats go with the recent shelves: starting or clearing a search swaps both together. */}
        <FadeSwap swapKey={settledQuery ? 'search' : 'recent'} className="flex min-h-0 flex-1 flex-col">
          {!settledQuery && (
            <PageGutter className="shrink-0">
              <LibraryStats />
            </PageGutter>
          )}
          <EdgeFadeScrollContent className="pb-(--shell-bottom-inset)">
            {/* The fade already spaces the list from the stats, so the first shelf needs less lead-in than mt-8. */}
            <PageGutter className="*:first:mt-0">
              {settledQuery ? <SearchResult query={settledQuery} /> : <RecentContent />}
            </PageGutter>
          </EdgeFadeScrollContent>
        </FadeSwap>
      </div>
    </div>
  );
}
