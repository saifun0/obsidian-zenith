import React, { useEffect, useState, type FC, type RefObject } from 'react';
import { useTranslation } from '../../../core/i18n';

/** The alphabet down the side of a long shelf: a press goes to the letter. */
export const LetterIndex: FC<{ letters: string[]; page: RefObject<HTMLElement | null> }> = ({
    letters,
    page,
}) => {
    const t = useTranslation();
    const [at, setAt] = useState(letters[0]);
    const names = letters.join('');

    useEffect(() => {
        const root = page.current;
        if (!root) return;
        const seen = new Set<string>();
        // The letter being read is the first one in the upper part of the pane.
        const observer = new IntersectionObserver(
            (entries) => {
                for (const { target, isIntersecting } of entries) {
                    const letter = (target as HTMLElement).dataset.letter ?? '';
                    if (isIntersecting) seen.add(letter);
                    else seen.delete(letter);
                }
                const first = Array.from(names).find((letter) => seen.has(letter));
                if (first) setAt(first);
            },
            { rootMargin: '0px 0px -60% 0px' }
        );
        root.querySelectorAll('[data-letter]').forEach((el) => observer.observe(el));
        return () => observer.disconnect();
    }, [names, page]);

    return (
        <nav className="zenith-shelf__index" aria-label={t('content.letters')}>
            {letters.map((letter) => (
                <button
                    key={letter}
                    type="button"
                    className={`zenith-btn zenith-btn--word ${letter === at ? 'is-on' : ''}`}
                    aria-current={letter === at || undefined}
                    onClick={() =>
                        page.current
                            ?.querySelector(`[data-letter="${letter}"]`)
                            ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
                    }
                >
                    {letter}
                </button>
            ))}
        </nav>
    );
};
