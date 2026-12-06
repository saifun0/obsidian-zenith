import React, { useMemo } from 'react';
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useZenithStore } from '../../store';
import {
    effectiveContentTypes,
    CONTENT_FIELDS,
    type ContentTypeConfig,
    type ContentFieldId,
} from '../../core/contentTypes';
import { ObsidianIcon } from '../../components/shared/ObsidianIcon';
import { pickIcon } from '../../core/pickIcon';
import { ColorField } from '../../components/ui/fields';
import { translateNow, useTranslation } from '../../core/i18n';
import { localizeType } from '../../modules/content/contentLabels';

import { ICON } from '../../components/shared/iconSize';
/**
 * ContentTypesSettings — manage the content type catalogue: whether it is
 * shown, its label, icon, colour, the "creator" field's label, and which
 * curated fields each type shows. Editing materializes the full list into
 * `settings.contentTypes` (until then the built-in defaults apply).
 *
 * The fields show a built-in type's words in the reader's language, and keep
 * the stored ones untouched until something is typed: what is saved is what
 * was written, and a type nobody renamed goes on following the language.
 */
export const ContentTypesSettings: React.FC = () => {
    const { plugin } = useApp();
    const t = useTranslation();
    const saved = useZenithStore((s) => s.settings.contentTypes);
    const updateSettings = useZenithStore((s) => s.updateSettings);
    const types = useMemo(() => effectiveContentTypes(saved), [saved]);

    const commit = (next: ContentTypeConfig[]) => updateSettings({ contentTypes: next });
    const patch = (id: string, partial: Partial<ContentTypeConfig>) =>
        commit(types.map((type) => (type.id === id ? { ...type, ...partial } : type)));
    const remove = (id: string) => commit(types.filter((type) => type.id !== id));
    const toggleField = (id: string, field: ContentFieldId) =>
        commit(
            types.map((type) => {
                if (type.id !== id) return type;
                const has = type.fields.includes(field);
                return {
                    ...type,
                    fields: has ? type.fields.filter((f) => f !== field) : [...type.fields, field],
                };
            })
        );
    const addType = () => {
        const ids = new Set(types.map((type) => type.id));
        let id = 'custom';
        let n = 1;
        while (ids.has(id)) id = `custom-${n++}`;
        commit([
            ...types,
            {
                id,
                // Stored, so it is written in the language it was created
                // in — renaming it later is a text field away.
                label: translateNow('ctypes.newType'),
                icon: 'package',
                color: '#8b5cf6',
                creatorLabel: translateNow('ctypes.defaultCreator'),
                progressUnit: translateNow('ctypes.defaultUnit'),
                fields: CONTENT_FIELDS.map((f) => f.id),
            },
        ]);
    };

    return (
        <div className="zenith-ctypes">
            <div className="zenith-settings__hint zenith-settings__hint--info">
                {t('ctypes.hint')}
            </div>

            {types.map((raw) => {
                const type = localizeType(t, raw);
                return (
                    <div key={type.id} className={`zenith-ctype${type.hidden ? ' is-hidden' : ''}`}>
                        <div className="zenith-ctype__head">
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--outline zenith-btn--icon zenith-ctype__icon"
                                style={{ color: type.color }}
                                aria-label={t('a11y.changeIcon')}
                                onClick={() =>
                                    pickIcon(plugin, type.icon, (icon) => patch(type.id, { icon }))
                                }
                            >
                                <ObsidianIcon name={type.icon} size={ICON.lg} />
                            </button>
                            <input
                                className="zenith-input zenith-ctype__label"
                                value={type.label}
                                aria-label={t('ctypes.typeName')}
                                onChange={(e) => patch(type.id, { label: e.target.value })}
                            />
                            <ColorField
                                className="zenith-ctype__color"
                                value={type.color}
                                aria-label={t('ctypes.colour')}
                                onChange={(color) => patch(type.id, { color })}
                            />
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--ghost zenith-btn--icon zenith-btn--md"
                                aria-pressed={!type.hidden}
                                aria-label={t(type.hidden ? 'ctypes.show' : 'ctypes.hide')}
                                title={t(type.hidden ? 'ctypes.show' : 'ctypes.hide')}
                                onClick={() => patch(type.id, { hidden: !type.hidden })}
                            >
                                {type.hidden ? <EyeOff size={ICON.md} /> : <Eye size={ICON.md} />}
                            </button>
                            <button
                                type="button"
                                className="zenith-btn zenith-btn--danger zenith-btn--icon zenith-btn--md"
                                aria-label={t('ctypes.removeType')}
                                onClick={() => remove(type.id)}
                            >
                                <Trash2 size={ICON.md} />
                            </button>
                        </div>

                        <div className="zenith-ctype__row">
                            <label className="zenith-ctype__field">
                                <span>{t('ctypes.creatorLabel')}</span>
                                <input
                                    className="zenith-input zenith-input--sm"
                                    value={type.creatorLabel ?? ''}
                                    placeholder={t('ctypes.defaultCreator')}
                                    onChange={(e) =>
                                        patch(type.id, { creatorLabel: e.target.value })
                                    }
                                />
                            </label>
                            {type.fields.includes('progress') && (
                                <label className="zenith-ctype__field">
                                    <span>{t('ctypes.progressUnit')}</span>
                                    <input
                                        className="zenith-input zenith-input--sm"
                                        value={type.progressUnit ?? ''}
                                        placeholder={t('ctypes.unitExample')}
                                        onChange={(e) =>
                                            patch(type.id, { progressUnit: e.target.value })
                                        }
                                    />
                                </label>
                            )}
                        </div>

                        <div className="zenith-ctype__fields">
                            <span className="zenith-ctype__fields-label">
                                {t('ctypes.shownFields')}
                            </span>
                            <div className="zenith-ctype__chips">
                                {CONTENT_FIELDS.map((f) => (
                                    <button
                                        key={f.id}
                                        type="button"
                                        className={`zenith-ctype__chip ${type.fields.includes(f.id) ? 'is-on' : ''}`}
                                        onClick={() => toggleField(type.id, f.id)}
                                    >
                                        {t(f.labelKey)}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                );
            })}

            <button type="button" className="zenith-btn zenith-btn--outline" onClick={addType}>
                <Plus size={ICON.md} /> {t('ctypes.addType')}
            </button>
        </div>
    );
};
