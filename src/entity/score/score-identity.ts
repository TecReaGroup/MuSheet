import { composerOrUnknown, type ScoreSummary } from '@contract/api';

function normalized(text: string) {
  return text.trim().toLowerCase();
}

/** Mirrors the server's identity rule: title plus composer, ignoring case. */
export function hasIdentity(score: Pick<ScoreSummary, 'title' | 'composer'>, title: string, composer: string) {
  return normalized(score.title) === normalized(title) && normalized(score.composer) === normalized(composerOrUnknown(composer));
}
