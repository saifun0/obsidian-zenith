import React, { type FC } from 'react';
import type { RitualKind } from '../services/rituals';
import { RitualEvening } from './RitualEvening';
import { RitualMorning } from './RitualMorning';

/**
 * A ritual, as one page of short sections rather than a wizard: every step is
 * visible, any of them can be passed over by not touching it, and the ones
 * switched off in settings are not there at all.
 *
 * Everything written goes through the writers the rest of the plugin uses — a
 * task ticked here is ticked exactly as it would be from the list.
 */
export const RitualBody: FC<{ kind: RitualKind; onClose: () => void }> = ({ kind, onClose }) =>
    kind === 'morning' ? <RitualMorning onClose={onClose} /> : <RitualEvening onClose={onClose} />;
