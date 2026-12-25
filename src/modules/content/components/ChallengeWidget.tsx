import React, { type FC } from 'react';
import { useTranslation } from '../../../core/i18n';
import { Dashes } from '../../../components/shared/Dashes';
import type { DashboardWidgetProps } from '../../dashboard/widgets';
import { useCardNote } from '../../dashboard/cardRoom';
import { WidgetEmpty } from '../../dashboard/components/WidgetEmpty';
import { useContentTypes } from '../useContentTypes';
import { useChallenge } from '../useChallenge';

/**
 * The year's goal: how many of how many, as a figure and as a row of dashes.
 * With no goal set it says where to set one.
 */
export const ChallengeWidget: FC<DashboardWidgetProps> = () => {
    const t = useTranslation();
    const types = useContentTypes();
    const progress = useChallenge();
    const left = progress.reduce((sum, p) => sum + Math.max(0, p.target - p.done), 0);
    useCardNote(
        progress.length
            ? left > 0
                ? t('content.challenge.left', { count: left })
                : t('content.challenge.done')
            : ''
    );

    if (!progress.length) return <WidgetEmpty>{t('content.challenge.none')}</WidgetEmpty>;
    return (
        <ul className="zenith-wgoals">
            {progress.map((p) => (
                <li key={p.typeId}>
                    <span className="zenith-wfact">
                        <b>{p.done}</b>
                        <span>
                            {t.has(`content.goal.${p.typeId}.other`)
                                ? t.plural(`content.goal.${p.typeId}`, p.target)
                                : t('content.challenge.ofType', {
                                      total: p.target,
                                      type: types.typeOf(p.typeId).label,
                                  })}
                        </span>
                    </span>
                    <Dashes done={p.done} total={p.target} />
                </li>
            ))}
        </ul>
    );
};
