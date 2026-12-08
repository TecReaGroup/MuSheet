import { Music } from 'lucide-react';
import { scoreCollectionPath, setlistCollectionPath } from '@/entity/space/space-path';
import { ScoreListItem } from '@/feature/library-item/score-list-item';
import { SetlistListItem } from '@/feature/library-item/setlist-list-item';
import { useText } from '@/shared/i18n/text';
import { IS_TABLET } from '@/shared/lib/device-class';
import { useSearchQuery } from '@/shared/lib/use-search-query';
import { EmptyState } from '@/shared/ui/empty-state';
import { CardGrid, CardGridSkeleton } from '@/shared/ui/card-grid';
import { StatCard } from '@/shared/ui/stat-card';
import { HomeHeader } from './home-header';
import { HOME_TEXT } from './home-text';
import { RecentShelf } from './recent-shelf';
import { SearchResult } from './search-result';
import { byRecentlyOpened, useScoresFromBothSpaces, useSetlistsFromBothSpaces } from './use-both-spaces';

const RECENT_LIMIT = 3;
const TABLET_RECENT_LIMIT = 6;

const recentLimit = IS_TABLET ? TABLET_RECENT_LIMIT : RECENT_LIMIT;

const byNewest = (left: { createdAt: string }, right: { createdAt: string }) => right.createdAt.localeCompare(left.createdAt);

function LibraryStats() {
  // Same queries as the library headers, so the counts are shared from cache.
  const scores = useScoresFromBothSpaces({ sort: 'created', order: 'desc' }, byNewest);
  const setlists = useSetlistsFromBothSpaces({ sort: 'created', order: 'desc' }, byNewest);
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4">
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
  const scores = useScoresFromBothSpaces({ sort: 'opened', order: 'desc', limit: recentLimit }, byRecentlyOpened);
  const setlists = useSetlistsFromBothSpaces({ sort: 'opened', order: 'desc', limit: recentLimit }, byRecentlyOpened);

  if (scores.isPending || setlists.isPending) {
    return (
      <>
        <LibraryStats />
        <RecentShelf title={text.recentScores} moreTo={scoreCollectionPath('personal')}>
          <CardGridSkeleton count={recentLimit} />
        </RecentShelf>
      </>
    );
  }
  const scoreItems = scores.items;
  const setlistItems = setlists.items;

  if (scoreItems.length === 0) {
    return (
      <>
        <LibraryStats />
        <EmptyState
          icon={<Music />}
          title={text.welcomeTitle}
          description={text.welcomeDescription}
        />
      </>
    );
  }

  return (
    <>
      <LibraryStats />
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
    <>
      <HomeHeader query={query} onQueryChange={setQuery} />
      {settledQuery ? <SearchResult query={settledQuery} /> : <RecentContent />}
    </>
  );
}
