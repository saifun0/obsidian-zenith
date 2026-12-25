import { useMemo } from 'react';
import { getTodayString } from '../../core/dateUtils';
import { useZenithStore } from '../../store';
import { challengeProgress, type ChallengeProgress } from './services/challenge';

/** The goals set for this year, with how each is going. Empty when none is set. */
export function useChallenge(): ChallengeProgress[] {
    const items = useZenithStore((s) => s.contentItems);
    const goals = useZenithStore((s) => s.settings.contentChallenges);
    const rereads = useZenithStore((s) => s.settings.contentChallengeRereads);
    const today = getTodayString();
    return useMemo(
        () => challengeProgress(items, goals, today, rereads),
        [items, goals, today, rereads]
    );
}
