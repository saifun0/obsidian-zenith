import { App, Modal, Notice, ToggleComponent } from 'obsidian';
import { VaultScaffoldService, VAULT_STRUCTURE } from './VaultScaffoldService';
import { applyIcon } from './icons/applyIcon';
import { translateNow as t, translateNowPlural as tp } from './i18n';

/**
 * The vault's folders: which will be made, which are there already, and — a
 * switch, off until it is asked for — what else would go to the archive.
 */
export class VaultScaffoldModal extends Modal {
    private readonly service: VaultScaffoldService;
    private busy = false;

    constructor(app: App, private readonly onDone?: () => void) {
        super(app);
        this.service = new VaultScaffoldService(app);
    }

    onOpen(): void {
        const { contentEl, titleEl } = this;
        titleEl.setText(t('scaffold.title'));
        this.modalEl.addClass('zenith-window');
        contentEl.addClass('zenith-scaffold');

        const there = new Set(this.service.existing());
        const list = contentEl.createDiv({ cls: 'zenith-scaffold__folders' });
        for (const { name, icon } of VAULT_STRUCTURE) {
            const kept = there.has(name);
            const row = list.createDiv({
                cls: `zenith-scaffold__folder${kept ? ' is-kept' : ''}`,
            });
            applyIcon(row.createSpan({ cls: 'zenith-scaffold__folder-icon' }), icon, 16);
            row.createSpan({ text: name });
            if (kept) row.createEl('small', { text: t('scaffold.kept') });
        }

        const items = this.service.itemsToArchive();
        let archive = false;
        if (items.length > 0) {
            const row = contentEl.createDiv({ cls: 'zenith-scaffold__archive' });
            const words = row.createDiv();
            words.createDiv({ text: t('scaffold.archive') });
            const names = items.slice(0, 6).join(', ') + (items.length > 6 ? '…' : '');
            words.createEl('small', { text: `${tp('scaffold.items', items.length)}: ${names}` });
            new ToggleComponent(row).setValue(false).onChange((on) => (archive = on));
        }

        const actions = contentEl.createDiv({ cls: 'zenith-scaffold__actions' });
        const cancel = actions.createEl('button', { text: t('common.cancel') });
        cancel.addEventListener('click', () => this.close());
        const confirm = actions.createEl('button', { text: t('common.create'), cls: 'mod-cta' });
        confirm.addEventListener('click', () => void this.run(confirm, archive));
    }

    private async run(btn: HTMLButtonElement, archive: boolean): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        btn.disabled = true;
        btn.setText(t('scaffold.working'));
        try {
            const result = await this.service.scaffold(archive);
            const parts = [tp('scaffold.done.created', result.created.length)];
            if (result.archived > 0) parts.push(tp('scaffold.done.archived', result.archived));
            new Notice(t('scaffold.done', { parts: parts.join(', ') }));
            this.onDone?.();
            this.close();
        } catch (err) {
            console.error('Zenith: vault scaffold failed', err);
            new Notice(t('scaffold.failed'));
            btn.disabled = false;
            btn.setText(t('common.create'));
        } finally {
            this.busy = false;
        }
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
