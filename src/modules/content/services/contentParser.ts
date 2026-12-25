import { App, TFile, parseYaml } from 'obsidian';
import { VaultService } from '../../../services/vaultService';
import type { BrokenNote, ContentItem } from '../../../store/contentSlice';
import { normalizeContentItem } from './contentFormat';
import { checkFront } from './frontCheck';

/**
 * ContentParser — parses content items from .md files with YAML frontmatter.
 *
 * Expected .md format:
 * ```
 * ---
 * title: "The Great Gatsby"
 * type: book
 * status: completed
 * rating: 8
 * cover: "covers/gatsby.jpg"
 * tags: [fiction, classic]
 * ---
 * Optional description or notes...
 * ```
 */
export class ContentParser {
    private vaultService: VaultService;
    /** Notes read so far whose properties do not parse, and the line to blame. */
    private readonly broken = new Map<string, number>();

    constructor(app: App) {
        this.vaultService = new VaultService(app);
    }

    async parseContent(folderPath: string): Promise<ContentItem[]> {
        this.broken.clear();
        const files = this.vaultService.getMarkdownFiles(folderPath);
        const items: ContentItem[] = [];
        const BATCH = 32;
        for (let i = 0; i < files.length; i += BATCH) {
            // One note that cannot be read is one note missing, not the whole
            // library: a single rejection used to fail every file with it.
            const chunk = await Promise.all(
                files.slice(i, i + BATCH).map((file) =>
                    this.parseFile(file).catch((err) => {
                        console.error(`Zenith: could not read "${file.path}" as content`, err);
                        return null;
                    })
                )
            );
            for (const item of chunk) {
                if (item) items.push(item);
            }
        }
        return items;
    }

    /** The notes that could not be read, for the library to say so. */
    brokenNotes(): BrokenNote[] {
        return [...this.broken]
            .map(([filePath, line]) => ({ filePath, line }))
            .sort((a, b) => a.filePath.localeCompare(b.filePath));
    }

    /** A note is gone, or is not the library's any more. */
    forget(path: string): void {
        this.broken.delete(path);
    }

    /** No properties at all: a plain note, or ones that do not read? */
    private async check(file: TFile): Promise<void> {
        const error = checkFront(await this.vaultService.readFileContent(file), parseYaml);
        if (error) this.broken.set(file.path, error.line);
    }

    /**
     * Parse one file into a content item, or null if it isn't one.
     *
     * Split out from {@link parseContent} so a vault change can re-read just the
     * file that changed instead of the whole folder — see `DataService`.
     */
    async parseFile(file: TFile): Promise<ContentItem | null> {
        this.broken.delete(file.path);
        const fm = await this.vaultService.getFrontmatter(file);

        // Skip files without proper frontmatter
        if (!fm.title && !fm.type) {
            if (Object.keys(fm).length === 0) await this.check(file);
            return null;
        }

        const content = await this.vaultService.readFileContent(file);
        const body = this.vaultService.getBodyContent(content);

        return normalizeContentItem(fm, file.basename, file.path, body, file.stat);
    }
}
