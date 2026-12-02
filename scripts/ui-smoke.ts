/** Browser UI contracts with mocked Tauri transport and real local attachment files. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
import { version } from "../package.json";
import type { ContextView, ReaderOpenRequest } from "../src/context-api";
import type { CollectionDocument } from "../src/context-collection-model";

async function navigateHistory(direction: "back" | "forward") {
	await page.evaluate(
		(button) => {
			window.dispatchEvent(new MouseEvent("mousedown", { button, bubbles: true, cancelable: true }));
			window.dispatchEvent(new MouseEvent("mouseup", { button, bubbles: true, cancelable: true }));
			window.dispatchEvent(new MouseEvent("auxclick", { button, bubbles: true, cancelable: true }));
		},
		direction === "back" ? 3 : 4,
	);
}

let pendingConfirmation: { message: string; buttons: { OkCancelCustom: string[] } } | null = null;
let answerConfirmation: (answer: string) => void = () => {};
let rejectNextConfirmation = false;
async function confirmRemoval(trigger: () => Promise<unknown>, name: string, accept: boolean) {
	const before = JSON.stringify(fileSpaces);
	await trigger();
	await expect.poll(() => pendingConfirmation?.message).toContain(name);
	expect(pendingConfirmation!.message).toContain("Les éléments restent à leur emplacement d’origine.");
	// The native promise is still pending: no persisted mutation may happen yet.
	expect(JSON.stringify(fileSpaces)).toBe(before);
	const labels = pendingConfirmation!.buttons.OkCancelCustom;
	answerConfirmation(labels[accept ? 0 : 1]);
	pendingConfirmation = null;
}

const directory = mkdtempSync(join(tmpdir(), "boa-ui-"));
const project = { path: directory, name: "BOA QA", pinned: false, archived: false };
let fileSpaces: { id: string; name: string; roots: string[]; files?: string[] }[] = [];
const filePreferences: Record<
	string,
	{ filtered: boolean; included: string[]; pins: string[]; sort: string }
> = {};
let searchShortcuts = { contextual: "Mod+F", global: "Mod+Shift+F" };
let watchDirectory: string | null = null;
let settingsCalls = 0;
let watchError: string | null = "Surveillance indisponible : dossier-test";
let folderChoice: string | null = directory;
let language = "fr";
let automaticallyDiscovered = false;
const hash = "a".repeat(40);
const otherHash = "c".repeat(40);
const change = { path: "sample.ts", oldPath: null, index: "M", worktree: "M", conflict: false };
const shared = Array.from({ length: 18 }, (_, index) => `const unchanged${index} = ${index};`).join("\n");
const before = `export const amount = 1;\nexport function oldFunction() {\n  return amount;\n}\n${shared}\nexport const tail = 1;\n`;
const after = `export const amount = 2;\nexport function newFunction() {\n  return amount * 2;\n}\n${shared}\nexport const tail = 2;\n`;
const repo = {
	path: directory,
	name: "BOA QA",
	branch: "feature/impact",
	upstream: "origin/main",
	ahead: 2,
	behind: 0,
	changes: [change],
	operation: null,
	error: null,
};
const nestedRepo = {
	...repo,
	path: join(directory, ".local/publication"),
	name: "publication",
	ahead: 0,
	changes: ["preview.ts", "notes.md"].map((path) => ({ ...change, path, index: "?", worktree: "?" })),
};
const commitChanges = [
	change,
	...Array.from({ length: 24 }, (_, index) => ({
		...change,
		path: `src/feature-${index}.ts`,
		worktree: ".",
	})),
];
let registeredProjects: (typeof project)[] = [];
let summaryCalls = 0;
let projectListCalls = 0;
let historyCalls = 0;
let remoteUrl: string | null = "https://github.com/example/project";
const openedFolders: string[] = [];
const openedRepositories: string[] = [];
const externalOpenings: unknown[] = [];
let externalFallbackFixture = false;
let samplePreviewUnavailable = false;
let clipboard = "";
let rejectClipboard = false;
let rejectCollectionSave = false;
const comparisonRequests: Record<string, unknown>[] = [];
const finderRequests: Record<string, unknown>[] = [];
let previewModified = Date.now();
const previewCreated = previewModified - 86_400_000;
const secondPreviewModified = previewModified + 86_400_000;
let savedContent: string | null = null;
let markdownExtra = "";
let saveConflict = false;
let summaryGate: Promise<void> | null = null;
let releaseSummary = (): void => {};
let exportsCreated = 0;
let contextViews: ContextView[] = [];
let collectionDraft: CollectionDocument | null = null;
let collectionExport: { prompt: string; images: { name: string; dataUrl: string }[] } | null = null;
let cancelCollectionExport = false;
const readerReceipts = new Map<string, { request: ReaderOpenRequest; status: string }>();
const uiUrl = process.env.BOA_UI_URL ?? "http://localhost:1420";
const browser = await chromium.launch({
	channel: process.env.BOA_TEST_BROWSER === "chromium" ? undefined : "chrome",
	headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
page.setDefaultTimeout(10_000);
const errors: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));

await page.route("https://example.com/tracking.png", async (route) => {
	expect(route.request().headers().referer).toBeUndefined();
	await route.fulfill({ contentType: "image/png", body: readFileSync("src-tauri/icons/32x32.png") });
});
await page.route("http://example.com/badge.svg", (route) =>
	route.fulfill({
		contentType: "image/svg+xml",
		body: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="20"><rect width="90" height="20" fill="green"/></svg>',
	}),
);
await page.route("https://example.com/missing.png", (route) => route.fulfill({ status: 404 }));
await page.exposeFunction("boaTestInvoke", async (command: string, args: Record<string, unknown> = {}) => {
	if (command === "plugin:event|listen") return 1;
	if (command.startsWith("plugin:event|")) return null;
	if (command === "plugin:deep-link|get_current") return null;
	if (command === "plugin:clipboard-manager|write_text") {
		if (rejectClipboard) throw new Error("Clipboard unavailable");
		clipboard = String(args.text);
		return null;
	}
	if (command === "plugin:drag|start_drag") {
		// No automatic drag-out is used by the composer.
		return null;
	}
	if (command === "plugin:dialog|open") return folderChoice;
	if (command === "plugin:dialog|message") {
		if (rejectNextConfirmation) {
			rejectNextConfirmation = false;
			throw new Error("Confirmation unavailable");
		}
		pendingConfirmation = args as unknown as NonNullable<typeof pendingConfirmation>;
		return new Promise<string>((resolve) => {
			answerConfirmation = resolve;
		});
	}
	switch (command) {
		case "reader_pending":
			return [];
		case "reader_status":
			return readerReceipts.get(String(args.requestId));
		case "reader_acknowledge": {
			const receipt = readerReceipts.get(String(args.requestId));
			if (receipt) receipt.status = String(args.status);
			return receipt;
		}
		case "context_views": {
			const request = args.request as Record<string, unknown>;
			if (request.action === "list") return contextViews.filter((v) => v.project === request.project);
			if (request.action === "get")
				return contextViews.find((v) => v.project === request.project && v.id === request.id);
			if (request.action === "save") {
				const view = request.view as ContextView;
				const existing = contextViews.find((v) => v.project === view.project && v.id === view.id);
				const updated = { ...view, revision: (existing?.revision ?? 0) + 1, updatedAt: Date.now() };
				contextViews = [
					...contextViews.filter((v) => v.project !== view.project || v.id !== view.id),
					updated,
				];
				queueMicrotask(
					() => void page.evaluate(() => Reflect.get(window, "boaTestEmit")("boa:contexts-changed", null)),
				);
				return updated;
			}
			if (request.action === "remove") {
				contextViews = contextViews.filter((v) => v.project !== request.project || v.id !== request.id);
				return null;
			}
			if (request.action === "open") {
				const view = contextViews.find((v) => v.project === request.project && v.id === request.id);
				const step = view?.steps.find((s) => s.id === request.stepId) ?? view?.steps[0];
				const passage = step?.passages.find((p) => p.id === request.passageId) ?? step?.passages[0];
				if (!view || !step || !passage) throw new Error("Missing test passage");
				const reader: ReaderOpenRequest = {
					requestId: crypto.randomUUID(),
					file: join(view.project, passage.path),
					line: passage.startLine,
					endLine: passage.endLine,
					source: "BOA",
					context: { project: view.project, viewId: view.id, stepId: step.id, passageId: passage.id },
				};
				const receipt = { request: reader, status: "pending" };
				readerReceipts.set(reader.requestId, receipt);
				queueMicrotask(
					() =>
						void page.evaluate(
							(payload) => Reflect.get(window, "boaTestEmit")("boa:reader-open", payload),
							reader,
						),
				);
				return { ...receipt, requestId: reader.requestId };
			}
			throw new Error("Unknown context mock request");
		}
		case "reveal_file":
			finderRequests.push(args);
			return null;
		case "choose_comparison_image":
			comparisonRequests.push(args);
			return {
				dataUrl: `data:image/png;base64,${readFileSync("src-tauri/icons/32x32.png").toString("base64")}`,
				name: "version-b.png",
				size: 100,
			};
		case "file_workspace": {
			const request = args.request as Record<string, unknown>;
			const root = String(request.root ?? "");
			if (request.action === "list") return { spaces: fileSpaces, shortcuts: searchShortcuts };
			if (request.action === "preferences")
				return filePreferences[root] ?? { filtered: false, included: [], pins: [], sort: "name" };
			if (request.action === "images")
				return {
					images: (fileSpaces.some((s) => s.files?.includes(root))
						? [root.split("/").pop()!]
						: ["preview.png", "preview-second.png"]
					).map((name, index) => ({
						name,
						path: name,
						format: "png",
						modified: 1,
						added: index + 1,
						size: 100,
					})),
					limited: false,
				};
			if (request.action === "thumbnail")
				return `data:image/png;base64,${readFileSync("src-tauri/icons/32x32.png").toString("base64")}`;
			if (request.action === "set-preferences") {
				filePreferences[root] = request.preferences as (typeof filePreferences)[string];
				return filePreferences[root];
			}
			if (request.action === "add-to-space") {
				const existing = fileSpaces.find((s) => s.id === request.id);
				const full = fileSpaces.some((s) => s.files?.includes(root)) ? root : `${root}/${request.path}`;
				const space = existing ?? {
					id: String(request.id),
					name: String(request.name),
					roots: [],
					files: [],
				};
				space.files = [...new Set([...(space.files ?? []), full])];
				if (!existing) fileSpaces.push(space);
				return space;
			}
			if (request.action === "save-space") {
				fileSpaces = [
					...fileSpaces.filter((s) => s.id !== request.id),
					{
						id: String(request.id),
						name: String(request.name),
						roots: request.roots as string[],
						files: request.files as string[] | undefined,
					},
				];
				return fileSpaces.at(-1);
			}
			if (request.action === "remove-space") {
				fileSpaces = fileSpaces.filter((s) => s.id !== request.id);
				return true;
			}
			if (request.action === "set-shortcuts") {
				searchShortcuts = request.shortcuts as typeof searchShortcuts;
				return searchShortcuts;
			}
			if (request.action === "search")
				return {
					matches: [
						{
							project: directory,
							path: "sample.ts",
							line: 1,
							text: after.split("\n")[0],
							directory: false,
							kind: "content",
						},
					],
					limited: false,
					warning: "",
				};
			throw new Error("Unknown file command");
		}

		case "read_markdown_image":
			expect(args.document).toBe("README.md");
			expect(args.source).toBe("images/plan.png");
			return `data:image/png;base64,${readFileSync("src-tauri/icons/32x32.png").toString("base64")}`;
		case "repository_web_url":
			return remoteUrl;
		case "open_repository":
			openedRepositories.push(String(args.repo));
			return null;
		case "open_project_folder":
			openedFolders.push(String(args.project));
			return null;
		case "list_projects":
			projectListCalls++;
			if (
				watchDirectory &&
				automaticallyDiscovered &&
				!registeredProjects.some((item) => item.name === "Auto QA")
			)
				registeredProjects.push({ ...project, path: `${directory}/auto`, name: "Auto QA" });
			return registeredProjects;
		case "get_settings":
			settingsCalls++;
			return { watchDirectory, watchError, language };
		case "editor_integrations": {
			const status = {
				installed: true,
				system: {
					extensions: [
						{ extensions: ["tsx"], configured: true },
						{ extensions: ["ts"], configured: false },
					],
				},
				codex: { available: true, configured: true },
				claude: { available: true, supported: false },
			};
			return args.action === "status"
				? status
				: { status, restartRequired: args.action === "codex", changed: 0, failures: [] };
		}
		case "set_language":
			language = String(args.language);
			return { watchDirectory, watchError, language };
		case "set_watch_directory":
			watchDirectory = args.path as string | null;
			return { watchDirectory, watchError, language };
		case "archive_project":
			registeredProjects = registeredProjects.map((item) =>
				item.path === args.project ? { ...item, archived: Boolean(args.archived) } : item,
			);
			return null;
		case "add_project": {
			const existing = registeredProjects.find((item) => item.path === args.path);
			if (!existing && args.path !== directory) throw new Error("Unexpected import path");
			const added = { ...project, ...existing, archived: false };
			registeredProjects = existing
				? registeredProjects.map((item) => (item.path === added.path ? added : item))
				: [...registeredProjects, added];
			return added;
		}
		case "pin_project":
			registeredProjects = registeredProjects.map((item) => ({ ...item, pinned: Boolean(args.pinned) }));
			return null;
		case "project_summary":
			if (summaryGate) await summaryGate;
			summaryCalls++;
			return { repos: [repo, nestedRepo], scanLimited: false };
		case "read_directory":
			if (args.path === "oversized")
				throw new Error("Dossier contenant plus de 3 000 éléments : ouvrez un sous-dossier.");
			if (args.path === "captures")
				return [
					{
						name: "capture.png",
						path: "captures/capture.png",
						directory: false,
						symlink: false,
						repository: false,
					},
				];
			if (fileSpaces.some((s) => s.files?.includes(String(args.project)))) {
				const name = String(args.project).split("/").pop()!;
				return [{ name, path: name, directory: false, symlink: false, repository: false }];
			}
			return [
				"sample.ts",
				"README.md",
				"config.json",
				"config.xml",
				"config.yaml",
				"wrangler.toml",
				"wrangler.jsonc",
				"lf.txt",
				"crlf.txt",
				"preview.png",
				"preview-second.png",
				...(externalFallbackFixture ? ["clip.mp4"] : []),
				"captures",
			].map((name) => ({
				name,
				path: name,
				directory: name === "captures",
				symlink: false,
				repository: false,
			}));
		case "save_file":
			if (saveConflict) throw new Error("Le fichier a changé sur le disque.");
			await new Promise((resolve) => setTimeout(resolve, 100));
			savedContent = String(args.content);
			return null;
		case "read_file":
			if (args.path === "clip.mp4" || (samplePreviewUnavailable && args.path === "sample.ts"))
				return { original: "", modified: "", path: args.path, label: "Lecture seule", kind: "unsupported" };
			if (args.path === "lf.txt" || args.path === "crlf.txt") {
				const eol = args.path === "lf.txt" ? "\n" : "\r\n";
				return { original: "", modified: `première ligne${eol}seconde ligne${eol}`, path: args.path };
			}
			if (args.path === "folder-links.md")
				return {
					original: "",
					modified:
						"# Folder links\n\n[Captures](captures/) · [Dossier sans suffixe](captures) · [Notes hors listing](oversized/notes.md)",
					path: args.path,
					label: "folder-links.md",
					binary: false,
					editable: true,
				};
			if (args.path === "docs/linked.md")
				return {
					original: "",
					modified:
						"# Document lié\n\n" +
						"Un paragraphe avant la section.\n\n".repeat(40) +
						"## Section\n\n[Retour au document](../README.md#mon-document)\n\n" +
						"Après la section.\n\n".repeat(30),
					path: String(args.path),
					label: "Lecture seule",
				};
			if (["preview.png", "preview-second.png"].includes(String(args.path))) {
				const icon = readFileSync("src-tauri/icons/32x32.png");
				// Distinct decoded sources ensure browsing actually remounts the shared image reader.
				const source =
					args.path === "preview-second.png"
						? `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${icon.readUInt32BE(16)}" height="${icon.readUInt32BE(20)}"><rect width="100%" height="100%" fill="royalblue"/></svg>`)}`
						: `data:image/png;base64,${icon.toString("base64")}`;
				return {
					original: "",
					modified: "",
					path: String(args.path),
					label: "Lecture seule",
					kind: "image",
					dataUrl: source,
					imageFileDates:
						args.path === "preview-second.png"
							? { created: null, modified: secondPreviewModified }
							: { created: previewCreated, modified: previewModified },
				};
			}
			return {
				original: "",
				modified:
					args.path === "README.md"
						? markdownExtra +
							'# Mon document\n\n[Ouvrir la section liée](docs/linked.md#section) · [Même document](#mon-document)\n\nUne **lecture claire**.\n\n![Plan](images/plan.png)\n\n![Remote](https://example.com/tracking.png)\n\n<p><a href="https://example.com"><img src="http://example.com/badge.svg" alt="Quality badge" width="90" height="40" onerror="window.boaUnsafe = true"></a></p>\n\n<img src="http://example.com/badge.svg" alt="Large illustration" width="1200" height="800">\n\n<img src="http://example.com/badge.svg" alt="Height only" height="40">\n\n![Unavailable](https://example.com/missing.png)\n\n<iframe src="https://example.com/frame"></iframe>\n\n| Nom | État |\n| --- | --- |\n| BOA | Prêt |\n\n```ts\nconst value = 1;\n```\n\n<script>window.boaUnsafe = true</script>'
						: args.path === "config.json"
							? '{ "name": "BOA", "count": 2, "enabled": true }'
							: args.path === "config.xml"
								? '<project enabled="true"><name>BOA</name></project>'
								: args.path === "config.yaml"
									? "name: BOA\ncount: 2\nenabled: true\n# commentaire"
									: args.path === "wrangler.toml"
										? '# Wrangler\nname = "boa"\nworkers_dev = true\n[env.production]\ncompatibility_date = "2026-10-15"'
										: args.path === "wrangler.jsonc"
											? '// Wrangler\n{ "name": "boa", "workers_dev": true }'
											: args.path === "sample.ts"
												? (savedContent ?? after)
												: after,
				path: String(args.path),
				label: "Lecture seule",
			};
		case "git_diff":
			return {
				original: before,
				modified: after,
				path: "sample.ts",
				label: (args.request as { hash?: string })?.hash
					? `Commit ${(args.request as { hash: string }).hash}`
					: "Avant → après",
			};

		case "git_branches":
			return [
				{ name: "main", current: false, remote: false },
				{ name: "feature/impact", current: true, remote: false },
			];
		case "git_history":
			historyCalls++;
			return [
				{
					hash: args.branch === "main" ? otherHash : hash,
					parents: [],
					author: "BOA QA",
					date: "2026-10-15T12:00:00+02:00",
					subject: "Modifier le calcul",
					refs: "HEAD -> feature/impact",
				},
			];
		case "git_commit_files":
			return commitChanges;
		case "search_project":
			return {
				matches: [{ path: "sample.ts", line: 2, text: "export function newFunction()" }],
				limited: false,
				warning: null,
			};
		case "compare_branch":
			return { base: "main", head: hash, mergeBase: "b".repeat(40), changes: [change] };
		case "open_document": {
			const file = String(args.file);
			if (file.startsWith(`${directory}/`))
				return { project: directory, path: file.slice(directory.length + 1) };
			const folder = file === "/external/captures";
			const parent = file.slice(0, file.lastIndexOf("/"));
			let space = fileSpaces.find(
				(space) =>
					space.files?.length &&
					space.roots.length === 0 &&
					space.files.every((entry) => entry.slice(0, entry.lastIndexOf("/")) === parent),
			);
			if (!space) {
				space = {
					id: `opened-files-${fileSpaces.length + 1}`,
					name: `Opened files · ${folder ? file : parent}`,
					roots: [],
					files: [],
				};
				fileSpaces.push(space);
			}
			if (folder) {
				if (!space.roots.includes(file)) space.roots.push(file);
			} else {
				space.files ??= [];
				if (!space.files.includes(file)) space.files.push(file);
			}
			return { project: file, path: folder ? "/" : file.split("/").pop()! };
		}
		case "resolve_navigation": {
			const file = String(args.file);
			if (fileSpaces.some((space) => space.files?.includes(file)))
				return { project: file, path: file.split("/").pop() };
			const path = file.startsWith(`${directory}/`) ? file.slice(directory.length + 1) : "sample.ts";
			return { project: directory, path: path.replace(/\/+$/, "") === "captures" ? "captures/" : path };
		}
		case "open_file":
			externalOpenings.push(args);
			return null;
		case "context_collection_load":
			return collectionDraft;
		case "context_collection_save":
			if (rejectCollectionSave) throw new Error("Context storage unavailable");
			collectionDraft = structuredClone(args.draft as CollectionDocument);
			return null;
		case "context_collection_export": {
			if (cancelCollectionExport) return null;
			collectionExport = {
				prompt: String(args.prompt),
				images: args.images as { name: string; dataUrl: string }[],
			};
			const markdownPath = join(directory, "collection-context.md");
			writeFileSync(markdownPath, collectionExport.prompt);
			const imagePaths = collectionExport.images.map((image) => {
				const path = join(directory, image.name);
				writeFileSync(path, Buffer.from(image.dataUrl.split(",")[1], "base64"));
				return path;
			});
			return { directory, markdownPath, imagePaths };
		}
		case "export_context": {
			exportsCreated++;
			const markdownPath = join(directory, "context.md");
			const imagePath = join(directory, "code.png");
			writeFileSync(markdownPath, String(args.prompt));
			writeFileSync(imagePath, Buffer.from(String(args.image).split(",")[1], "base64"));
			return { markdownPath, imagePath };
		}
		default:
			throw new Error(`Unexpected IPC: ${command}`);
	}
});
await page.addInitScript(() => {
	const callbacks = new Map<number, (event: unknown) => void>();
	const listeners = new Map<string, number>();
	let callbackId = 1;
	Reflect.set(window, "__TAURI_EVENT_PLUGIN_INTERNALS__", { unregisterListener: () => {} });
	Object.defineProperty(window, "__TAURI_INTERNALS__", {
		value: {
			metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
			invoke: (command: string, args: Record<string, unknown>) => {
				if (command === "plugin:event|listen") {
					listeners.set(String(args.event), Number(args.handler));
					return Promise.resolve(args.handler);
				}
				return Reflect.get(window, "boaTestInvoke")(command, args);
			},
			transformCallback: (callback: (event: unknown) => void) => {
				const id = callbackId++;
				callbacks.set(id, callback);
				return id;
			},
			unregisterCallback: (id: number) => callbacks.delete(id),
		},
	});
	const emit = (event: string, payload: unknown): void => {
		const id = listeners.get(event);
		if (id) callbacks.get(id)?.({ event, id, payload });
	};
	Reflect.set(window, "boaTestEmit", emit);
	Reflect.set(window, "boaTestNavigate", (urls: string[]) => emit("deep-link://new-url", urls));
	Reflect.set(window, "boaTestHistoryNavigate", (direction: number) =>
		emit("boa:history-navigation", direction),
	);
	Reflect.set(window, "boaTestProjectsChanged", () => emit("boa:projects-changed", null));
	Reflect.set(window, "boaTestFilesystemChanged", (payload: unknown) =>
		emit("boa:filesystem-changed", payload),
	);
});
async function checkReadingHistory() {
	const assistantOpen = async (file: string) => {
		const request: ReaderOpenRequest = {
			requestId: crypto.randomUUID(),
			file,
			line: 1,
			endLine: 1,
			source: "Codex",
		};
		readerReceipts.set(request.requestId, { request, status: "pending" });
		await page.evaluate((request) => Reflect.get(window, "boaTestEmit")("boa:reader-open", request), request);
		await expect.poll(() => readerReceipts.get(request.requestId)?.status).toBe("displayed");
	};
	const trigger = page.getByTestId("reading-history");
	const history = page.getByRole("region", { name: "Historique de reprise" });
	const row = history.getByRole("button", { name: /^BOA QA / });
	const markdown = page.getByTestId("markdown-preview");
	const file = page.getByTestId("tab-docs/linked.md");
	const second = page.getByTestId("tab-config.json");

	await page.getByTestId("open-project-BOA QA").click();
	await page.getByTestId("layout-files").click();
	await page.getByTestId("file-sample.ts").click();
	await trigger.click();
	await expect(history).toContainText("Les projets et espaces ouverts par une IA apparaîtront ici.");
	await trigger.click();

	await assistantOpen(join(directory, "docs/linked.md"));
	await expect(markdown.getByRole("heading", { name: "Document lié" })).toBeVisible();
	const readingOffset = await markdown.evaluate((element) => {
		element.scrollTop = Math.round((element.scrollHeight - element.clientHeight) * 0.6);
		return element.scrollTop;
	});
	expect(readingOffset).toBeGreaterThan(0);
	await assistantOpen(join(directory, "config.json"));
	await page.getByTestId("toggle-file-tree").click();
	await expect(second).toHaveAttribute("aria-selected", "true");
	await page.getByTestId("dashboard-nav").click();
	await page.reload();

	await trigger.click();
	await expect(row).toHaveCount(1);
	await expect(row).toContainText("3 onglets");
	await row.hover();
	const preview = history.getByRole("tooltip");
	await expect(preview).toBeVisible();
	await expect(preview).toContainText("Fichiers ouverts");
	for (const path of ["sample.ts", "docs/linked.md", "config.json"])
		await expect(preview).toContainText(path);
	await history.getByRole("button", { name: /Effacer la reprise/ }).hover();
	await row.focus();
	await expect(preview).toContainText("docs/linked.md");
	await row.click();
	await expect(page.getByTestId("tab-sample.ts")).toBeVisible();
	await expect(file).toBeVisible();
	await expect(second).toHaveAttribute("aria-selected", "true");
	await expect(page.getByTestId("toggle-file-tree")).toHaveAttribute("aria-expanded", "false");
	await file.click();
	await expect.poll(() => markdown.evaluate((element) => element.scrollTop)).toBe(readingOffset);

	// The resumed active reader and the in-session Back/Forward entry share the same position.
	await trigger.click();
	await row.click();
	await expect(file).toHaveAttribute("aria-selected", "true");
	const shiftedOffset = await markdown.evaluate((element) => {
		element.scrollTop += element.clientHeight / 8;
		return element.scrollTop;
	});
	expect(shiftedOffset).toBeGreaterThan(readingOffset);
	await navigateHistory("back");
	await navigateHistory("forward");
	await expect.poll(() => markdown.evaluate((element) => element.scrollTop)).toBe(shiftedOffset);

	await page.getByTestId("markdown-toggle").click();
	const editor = page.locator(".monaco-editor");
	const firstVisibleSourceLine = () =>
		editor.evaluate((element) => {
			const top = element.getBoundingClientRect().top;
			return Array.from(element.querySelectorAll(".line-numbers")).find(
				(line) => line.getBoundingClientRect().bottom > top,
			)?.textContent;
		});
	await expect(editor).toBeVisible();
	const initialLine = await firstVisibleSourceLine();
	await editor.hover();
	await page.mouse.wheel(0, 900);
	await expect.poll(firstVisibleSourceLine).not.toBe(initialLine);
	const sourceLine = await firstVisibleSourceLine();
	expect(Number(sourceLine)).toBeGreaterThan(1);
	await second.click();
	await page.reload();
	await trigger.click();
	await row.click();
	await expect(second).toHaveAttribute("aria-selected", "true");
	await file.click();
	await expect(editor).toBeVisible();
	await expect.poll(firstVisibleSourceLine).toBe(sourceLine);

	const singleFile = join(directory, "individuel.md");
	fileSpaces.push({ id: crypto.randomUUID(), name: "Fichier individuel", roots: [], files: [singleFile] });
	await assistantOpen(singleFile);
	await expect(
		page.getByTestId("file-space-view").getByRole("tab", { name: "individuel.md" }),
	).toHaveAttribute("aria-selected", "true");
	await page.reload();
	await trigger.click();
	const spaceRow = history.getByRole("button", { name: /^Fichier individuel / });
	await expect(spaceRow).toContainText("1 onglet");
	await expect(row).toHaveCount(1);
	await spaceRow.click();
	await expect(
		page.getByTestId("file-space-view").getByRole("tab", { name: "individuel.md" }),
	).toHaveAttribute("aria-selected", "true");

	await trigger.click();
	await history.getByRole("button", { name: "Effacer la reprise de BOA QA" }).click();
	await expect(row).toHaveCount(0);
	await expect(spaceRow).toHaveCount(1);
	await trigger.click();
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("open-project-BOA QA").click();
	await page.getByTestId("layout-files").click();
	await page.getByTestId("file-sample.ts").click();
	await trigger.click();
	await expect(row).toHaveCount(0);
	await trigger.click();

	await assistantOpen(join(directory, "config.json"));
	for (const path of ["config.xml", "config.yaml", "wrangler.toml", "lf.txt"])
		await assistantOpen(join(directory, path));
	await trigger.click();
	await expect(row).toHaveCount(1);
	await expect(row).toContainText("6 onglets");
	await row.hover();
	await expect(preview).toContainText("wrangler.toml");
	await expect(preview).toContainText("+ 1 autre fichier");
	await expect(preview).not.toContainText("lf.txt");
	await history.getByRole("button", { name: "Vider l’historique" }).click();
	await expect(row).toHaveCount(0);
	await expect(spaceRow).toHaveCount(0);
	await page.reload();
	await trigger.click();
	await expect(row).toHaveCount(0);
	await expect(spaceRow).toHaveCount(0);
	console.log(
		"PASS: reprise par projet, onglets et volet préservés, positions Markdown/Source et effacement durable.",
	);
}

async function checkExternalFallback() {
	externalFallbackFixture = true;
	const previousMarkdown = markdownExtra;
	markdownExtra = `[Lire la vidéo](clip.mp4)\n\n${markdownExtra}`;
	await page.reload();
	await page.getByTestId("open-project-BOA QA").click();
	await page.getByTestId("layout-files").click();
	await page.getByTestId("file-README.md").click();
	await page.getByRole("link", { name: "Lire la vidéo" }).click();
	const asset = page.getByTestId("file-asset-preview");
	await expect(asset).toContainText("Ouvert avec macOS");
	expect(externalOpenings).toEqual([{ project: directory, path: "clip.mp4", automatic: true }]);
	await navigateHistory("back");
	await expect(page.getByTestId("tab-README.md")).toHaveAttribute("aria-selected", "true");
	await navigateHistory("forward");
	await expect(asset).toContainText("Aperçu indisponible");
	expect(externalOpenings).toHaveLength(1);
	await page.getByTestId("file-clip.mp4").dblclick({ delay: 120 });
	await expect(asset).toContainText("Ouvert avec macOS");
	expect(externalOpenings).toHaveLength(2);
	await page.getByTestId("file-sample.ts").click();
	await expect(page.locator(".monaco-editor")).toBeVisible();
	samplePreviewUnavailable = true;
	await page.evaluate(
		(project) => Reflect.get(window, "boaTestFilesystemChanged")({ projects: [project] }),
		directory,
	);
	await expect(asset).toContainText("Aperçu indisponible");
	expect(externalOpenings).toHaveLength(2);
	samplePreviewUnavailable = false;
	markdownExtra = previousMarkdown;
	externalFallbackFixture = false;
	console.log(
		"PASS: MP4 délégué une fois depuis Markdown et après double-clic, aucune relance par retour ou rafraîchissement.",
	);
}

async function checkContextHistory() {
	const image = {
		id: crypto.randomUUID(),
		kind: "image" as const,
		project: directory,
		path: "preview.png",
		sourceKey: "preview",
		dataUrl: `data:image/png;base64,${readFileSync("src-tauri/icons/32x32.png").toString("base64")}`,
		width: 32,
		height: 32,
		annotations: [{ id: crypto.randomUUID(), point: { x: 0.25, y: 0.75 }, message: "Move this" }],
	};
	collectionDraft = { version: 1, active: true, instruction: "Review image", items: [image] };
	await page.reload();
	await page.getByTestId("collection-indicator").click();
	const panel = page.getByTestId("collection-panel");
	const instruction = panel.getByTestId("collection-instruction");
	const copy = panel.getByTestId("collection-copy");
	const history = panel.getByTestId("collection-history");
	rejectCollectionSave = true;
	await copy.click();
	await expect(panel.getByRole("alert")).toContainText("Context storage unavailable");
	await expect(history.getByRole("listitem")).toHaveCount(1);
	rejectCollectionSave = false;
	await panel.getByRole("button", { name: "Réessayer" }).click();
	await expect.poll(() => collectionDraft?.history?.[0].draft.items).toEqual([image]);
	await page.reload();
	await page.getByTestId("collection-indicator").click();
	await history.locator("summary").click();
	await history.getByRole("button", { name: "Restaurer" }).click();
	await expect(panel.getByTestId("collection-item").getByRole("textbox")).toHaveValue("Move this");
	await expect(panel.getByTestId("collection-item").getByRole("img")).toBeVisible();
	const clear = history.getByRole("button", { name: "Vider l’historique des contextes" });
	await clear.click();
	await clear.click();
	await panel.getByTestId("collection-clear").click();
	await panel.getByTestId("collection-clear-confirm").click();
	await instruction.fill("Context 1");
	rejectClipboard = true;
	await copy.click();
	await expect(panel.getByRole("alert")).toContainText("Clipboard unavailable");
	await expect(instruction).toHaveValue("Context 1");
	await expect(history.locator("summary")).toHaveText("Contextes copiés · 0");
	rejectClipboard = false;
	for (let index = 1; index <= 11; index++) {
		const text = `Context ${index}`;
		await instruction.fill(text);
		await copy.click();
		await expect(instruction).toHaveValue("");
		await expect.poll(() => clipboard).toContain(text);
	}
	await expect(panel.getByTestId("collection-notice")).toContainText("Contexte copié.");
	await expect(history.getByRole("listitem")).toHaveCount(10);
	await expect(history.getByRole("listitem").first()).toContainText("Context 11");
	await expect(history.getByRole("listitem").last()).toContainText("Context 2");
	await expect.poll(() => collectionDraft?.history?.length).toBe(10);
	await page.reload();
	await page.getByTestId("collection-indicator").click();
	await history.locator("summary").click();
	await history.getByRole("listitem").first().getByRole("button", { name: "Restaurer" }).click();
	await expect(instruction).toHaveValue("Context 11");
	await expect(history.getByRole("button", { name: "Restaurer" }).last()).toBeDisabled();
	await clear.click();
	await history.getByRole("button", { name: "Annuler" }).click();
	await expect(history.getByRole("listitem")).toHaveCount(10);
	await clear.click();
	await clear.click();
	await expect(history.locator("summary")).toHaveText("Contextes copiés · 0");
	await expect(instruction).toHaveValue("Context 11");
	await expect.poll(() => collectionDraft?.history?.length ?? 0).toBe(0);
	await page.reload();
	await page.getByTestId("collection-indicator").click();
	await expect(history.locator("summary")).toHaveText("Contextes copiés · 0");
	await expect(instruction).toHaveValue("Context 11");
	console.log(
		"PASS: échec sans effacement, copie et archivage, dix contextes après relance, reprise et effacement indépendant.",
	);
}

try {
	const scenario = process.env.BOA_UI_SCENARIO;
	if (scenario === "reading-history" || scenario === "external-fallback" || scenario === "context-history") {
		registeredProjects = [project];
		watchError = null;
		await page.goto(uiUrl);
		await expect(page.getByRole("contentinfo")).toContainText(`BOA ${version}`);
		if (scenario === "reading-history") await checkReadingHistory();
		else if (scenario === "context-history") await checkContextHistory();
		else await checkExternalFallback();
		expect(errors).toEqual([]);
	} else await runSmoke();
} finally {
	await browser.close();
	rmSync(directory, { recursive: true, force: true });
}

async function runSmoke() {
	await page.goto(uiUrl);
	await expect(page.getByTestId("watch-notice")).toBeVisible();
	await page.getByTestId("dismiss-watch-notice").click();
	await expect(page.getByTestId("watch-notice")).toHaveCount(0);
	await page.reload();
	await expect(page.getByTestId("empty-add-project")).toBeVisible();
	await expect(page.getByTestId("watch-notice")).toHaveCount(0);
	const refreshSettings = async () => {
		const before = settingsCalls;
		await page.evaluate(() =>
			Reflect.get(window, "boaTestFilesystemChanged")({ discovery: false, settings: true, projects: [] }),
		);
		await expect.poll(() => settingsCalls).toBeGreaterThan(before);
		await page.evaluate(
			() =>
				new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
		);
	};
	await refreshSettings();
	await expect(page.getByTestId("watch-notice")).toHaveCount(0);
	watchError = null;
	await refreshSettings();
	await expect
		.poll(() => page.evaluate(() => document.querySelector('[data-testid="watch-notice"]') === null))
		.toBe(true);
	watchError = "Surveillance indisponible : dossier-test";
	await refreshSettings();
	await expect(page.getByTestId("watch-notice")).toHaveCount(0);
	language = "en";
	await refreshSettings();
	await expect(page.locator("html")).toHaveAttribute("lang", "en");
	await refreshSettings();
	await expect(page.getByTestId("watch-notice")).toHaveCount(0);
	language = "fr";
	await refreshSettings();
	await expect(page.locator("html")).toHaveAttribute("lang", "fr");
	watchError = "Surveillance indisponible : autre-dossier";
	await refreshSettings();
	await expect(page.getByTestId("watch-notice")).toContainText("autre-dossier");
	watchError = null;
	await refreshSettings();
	await expect(page.getByTestId("watch-notice")).toHaveCount(0);
	await expect(page.getByTestId("empty-add-project")).toBeVisible();
	await expect(page.getByText("Aucun dossier n’est parcouru avant votre sélection.")).toBeVisible();
	expect(summaryCalls).toBe(0);
	await page.getByTestId("settings-nav").click();
	await expect(page.getByTestId("discovery-mode")).toHaveText("Manuelle");
	watchError = "Surveillance indisponible : ancien-emplacement";
	await refreshSettings();
	await expect(page.getByTestId("file-monitoring-error")).toContainText("ancien-emplacement");
	await expect(page.getByTestId("project-discovery-settings")).not.toContainText("ancien-emplacement");
	watchError = null;
	await refreshSettings();
	await expect(page.getByTestId("file-monitoring-settings")).toHaveCount(0);
	await page.getByTestId("image-wheel-axis").selectOption("horizontal");
	await page.getByTestId("image-wheel-sensitivity").focus();
	await page.keyboard.press("Home");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowRight");
	await expect(page.getByTestId("image-wheel-sensitivity-value")).toHaveText("3 / 10");
	await page.reload();
	await page.getByTestId("settings-nav").click();
	await expect(page.getByTestId("image-wheel-axis")).toHaveValue("horizontal");
	await expect(page.getByTestId("image-wheel-sensitivity")).toHaveValue("3");
	await expect(page.getByTestId("image-wheel-test")).toHaveCount(0);
	if (process.env.BOA_QA_OUTPUT)
		await page
			.getByTestId("image-wheel-settings")
			.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "image-wheel-settings.png") });
	await page.getByTestId("image-wheel-reset").click();
	await expect(page.getByTestId("image-wheel-axis")).toHaveValue("both");
	await page.getByTestId("image-wheel-axis").selectOption("horizontal");
	folderChoice = null;
	await page.getByTestId("choose-watch-directory").click();
	await expect(page.getByTestId("discovery-mode")).toHaveText("Manuelle");
	folderChoice = directory;
	await page.getByTestId("choose-watch-directory").click();
	await expect(page.getByTestId("watch-directory")).toContainText(directory);
	await expect(page.getByTestId("discovery-mode")).toHaveText("Automatique");
	await page.getByTestId("disable-watch-directory").click();
	await expect(page.getByTestId("discovery-mode")).toHaveText("Manuelle");
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("empty-add-project").click();
	await expect(page.getByTestId("project-view")).toBeVisible();
	await page.getByTestId("open-project-folder").click();
	await expect.poll(() => openedFolders.at(-1)).toBe(directory);
	await page.getByTestId("open-repository").click();
	await expect.poll(() => openedRepositories.at(-1)).toBe(directory);
	remoteUrl = null;
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect(page.getByTestId("open-repository")).toBeDisabled();
	await page.mouse.move(0, 0);
	await page.getByTestId("open-repository").hover();
	await expect(page.getByRole("tooltip")).toHaveText("Aucun dépôt distant web configuré");
	await page.mouse.move(0, 0);
	remoteUrl = "https://github.com/example/project";
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect(page.getByTestId("open-repository")).toBeEnabled();
	await page.getByTestId("dashboard-nav").click();
	await expect(page.getByTestId("project-card-BOA QA")).toBeVisible();
	const layoutBeforeNavigation = await page.evaluate(() => localStorage.getItem("boa-layout") ?? "split");
	await expect(page.getByTestId("navigate-back")).toHaveCount(0);
	await expect(page.getByTestId("navigate-forward")).toHaveCount(0);
	// Overview typing starts the search from a focused navigation button, including the first key.
	await page.keyboard.type("BOA");
	await expect(page.getByTestId("project-search")).toBeFocused();
	await expect(page.getByTestId("project-search")).toHaveValue("BOA");
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("project-search")).toHaveValue("");
	await page.getByTestId("project-sort").focus();
	await page.keyboard.press("n");
	await expect(page.getByTestId("project-search")).toHaveValue("");
	await page.getByTestId("project-card-BOA QA").click();
	await page.getByTestId("layout-files").click();
	await page.getByTestId("file-sample.ts").click();
	await page.getByTestId("file-README.md").click();
	// Logitech macOS gestures arrive through AppKit/Tauri, not DOM mouse buttons.
	await page.evaluate(() => Reflect.get(window, "boaTestHistoryNavigate")(-1));
	await expect(page.getByTestId("tab-sample.ts")).toHaveAttribute("aria-selected", "true");
	await page.evaluate(() => Reflect.get(window, "boaTestHistoryNavigate")(1));
	await expect(page.getByTestId("tab-README.md")).toHaveAttribute("aria-selected", "true");
	await page.evaluate(() => Reflect.get(window, "boaTestHistoryNavigate")(0));
	await expect(page.getByTestId("tab-README.md")).toHaveAttribute("aria-selected", "true");
	await navigateHistory("back");
	await expect(page.getByTestId("tab-sample.ts")).toHaveAttribute("aria-selected", "true");
	await navigateHistory("forward");
	await expect(page.getByTestId("tab-README.md")).toHaveAttribute("aria-selected", "true");

	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "navigation-history.png") });
	await page.getByRole("button", { name: "Bibliothèque", exact: true }).click();
	await expect(page.locator(".image-library")).toBeVisible();
	await navigateHistory("back");
	await expect(page.locator(".workspace-reader")).toBeVisible();
	await navigateHistory("forward");
	await expect(page.locator(".image-library")).toBeVisible();
	await page.getByTestId("dashboard-nav").click();
	await navigateHistory("back");
	await expect(page.getByTestId("project-view")).toBeVisible();
	await expect(page.locator(".image-library")).toBeVisible();
	await navigateHistory("forward");
	await expect(page.getByTestId("dashboard")).toBeVisible();
	await page.getByTestId("settings-nav").click();
	await page.keyboard.press("Alt+ArrowLeft");
	await expect(page.getByTestId("dashboard")).toBeVisible();
	await navigateHistory("forward");
	await expect(page.getByTestId("discovery-mode")).toBeVisible();
	await navigateHistory("back");
	await page.getByTestId("project-card-BOA QA").click();
	// Restored directory requests must browse a folder, never create a file tab.
	await page.evaluate(
		(project) =>
			window.dispatchEvent(
				new CustomEvent("boa:open-file", {
					detail: { project, path: "docs/", navigationId: crypto.randomUUID() },
				}),
			),
		directory,
	);
	await expect(page.locator('.file-browser button[data-hint="docs"]')).toBeVisible();
	await page.getByTestId("dashboard-nav").click();
	await navigateHistory("back");
	await expect(page.locator('.file-browser button[data-hint="docs"]')).toBeVisible();
	await expect(page.getByTestId("tab-docs/")).toHaveCount(0);
	await page.getByTestId("layout-git").click();
	await expect(page.getByTestId("git-panel")).toBeVisible();
	await navigateHistory("back");
	await expect(page.getByTestId("project-view")).toHaveClass(/layout-files/);
	await navigateHistory("forward");
	await expect(page.getByTestId("project-view")).toHaveClass(/layout-git/);
	await page.getByTestId(`layout-${layoutBeforeNavigation}`).click();
	await page.getByTestId("dashboard-nav").click();
	await expect(page.getByTestId("pin-project-BOA QA")).toHaveAttribute("aria-pressed", "false");
	await page.getByTestId("pin-project-BOA QA").click();
	await expect(page.getByTestId("nav-project-BOA QA")).toBeVisible();
	await page.getByTestId("nav-project-BOA QA").click();
	await page.getByTestId("layout-files").click();
	await page.getByTestId("file-sample.ts").click();
	await page.getByTestId("nav-project-BOA QA").click();
	await page.getByTestId("settings-nav").click();
	await navigateHistory("back");
	await expect(page.getByTestId("tab-sample.ts")).toHaveAttribute("aria-selected", "true");
	await page.getByTestId(`layout-${layoutBeforeNavigation}`).click();
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("archive-project-BOA QA").click();
	await expect(page.getByTestId("project-card-BOA QA")).toHaveCount(0);
	await expect(page.getByTestId("nav-project-BOA QA")).toHaveCount(0);
	await page.getByTestId("archives-nav").click();
	await expect(page.getByTestId("archived-BOA QA")).toBeVisible();
	await page.getByTestId("restore-BOA QA").click();
	await expect(page.getByTestId("archived-BOA QA")).toHaveCount(0);
	await page.getByTestId("dashboard-nav").click();
	await expect(page.getByTestId("nav-project-BOA QA")).toBeVisible();
	await page.getByTestId("archive-project-BOA QA").click();
	await page.getByTestId("add-project").click();
	await expect(page.getByTestId("project-view")).toBeVisible();
	await page.getByTestId("dashboard-nav").click();
	registeredProjects = registeredProjects.map((item) => ({ ...item, pinned: false }));
	await page.evaluate(() => Reflect.get(window, "boaTestProjectsChanged")());
	await expect(page.getByTestId("pin-project-BOA QA")).toHaveAttribute("aria-pressed", "false");
	await page.getByTestId("pin-project-BOA QA").click();
	await expect(page.getByTestId("dashboard-counts")).toContainText("2");
	const dashboardSearch = page.getByTestId("project-search");
	await dashboardSearch.fill("absent");
	await page.locator(".search-field .search-clear").click();
	await expect(dashboardSearch).toHaveValue("");
	await expect(dashboardSearch).toBeFocused();
	await dashboardSearch.fill("BOA");
	await dashboardSearch.press("Escape");
	await expect(dashboardSearch).toHaveValue("");
	await expect(dashboardSearch).toBeFocused();
	await page.getByTestId("project-sort").selectOption("recent");
	await page.getByTestId("project-display").selectOption("list");
	await page.getByTestId("open-project-BOA QA").click();
	await page.getByTestId("file-README.md").click();
	await expect(
		page.getByTestId("markdown-preview").getByRole("heading", { name: "Mon document" }),
	).toBeVisible();
	await expect(page.getByTestId("markdown-preview").getByRole("table")).toContainText("Prêt");
	const followMarkdown = async () => {
		await page.getByTestId("markdown-preview").getByRole("link", { name: "Ouvrir la section liée" }).click();
		await expect(page.getByTestId("code-viewer")).toContainText("docs/linked.md");
		await expect(page.getByRole("tab", { name: "linked.md", exact: true })).toBeVisible();
		await expect
			.poll(() => page.locator(".markdown-scroll").evaluate((node) => node.scrollTop))
			.toBeGreaterThan(300);
		await expect
			.poll(() =>
				page.locator("#section").evaluate((node) => {
					const container = node.closest(".markdown-scroll")!;
					return Math.round(node.getBoundingClientRect().top - container.getBoundingClientRect().top);
				}),
			)
			.toBe(24);
		await page.getByTestId("markdown-preview").getByRole("link", { name: "Retour au document" }).click();
		await expect(
			page.getByTestId("markdown-preview").getByRole("heading", { name: "Mon document" }),
		).toBeVisible();
	};
	await followMarkdown();
	await page.getByTestId("close-tab-docs/linked.md").click();
	await page.getByTestId("close-tab-README.md").click();
	await page.getByTestId("file-README.md").click();

	await page.getByTestId("create-context").click();
	await expect(page.getByTestId("context-popover")).toBeVisible();
	await expect(page.getByTestId("context-file")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("context-selection")).toBeDisabled();
	const buttonBounds = await page.getByTestId("create-context").boundingBox();
	const dialogBounds = await page.getByTestId("context-popover").boundingBox();
	expect(dialogBounds?.y).toBeGreaterThan((buttonBounds?.y ?? 0) + (buttonBounds?.height ?? 0));
	await page.getByTestId("context-message").fill("Explique ce document");
	await page.getByTestId("save-context").click();
	await expect(page.getByTestId("context-popover")).toHaveCount(0);
	expect(clipboard).toContain(`${directory}/README.md`);
	expect(clipboard).toContain("Explique ce document");
	expect(clipboard).not.toContain("Mon document");
	expect(clipboard).not.toContain("const value");
	await page.keyboard.press("Control+Shift+b");
	await expect(page.getByTestId("context-message")).toHaveValue("");
	await page.locator(".file-sidebar .pane-heading").click({ position: { x: 10, y: 10 } });
	await expect(page.getByTestId("context-popover")).toHaveCount(0);
	// Selecting rendered Markdown must also work without pretending to know source line numbers.
	await page.evaluate(() => {
		const element = document.querySelector('[data-testid="markdown-preview"] strong');
		if (!element) throw new Error("Markdown text absent");
		const range = document.createRange();
		range.selectNodeContents(element);
		window.getSelection()?.removeAllRanges();
		window.getSelection()?.addRange(range);
	});
	await page.getByTestId("create-context").click();
	await expect(page.getByTestId("context-excerpt")).toHaveText("lecture claire");
	await page.getByTestId("context-message").fill("Explique cette sélection");
	await page.getByTestId("save-context").click();
	expect(clipboard).toContain("lecture claire");
	expect(clipboard).not.toContain("Lignes :");
	// The new collection preserves the quick-copy flow and captures rendered selections separately.
	await page.evaluate(() => {
		const element = document.querySelector('[data-testid="markdown-preview"] strong');
		if (!element) throw new Error("Markdown text absent");
		const range = document.createRange();
		range.selectNodeContents(element);
		window.getSelection()?.removeAllRanges();
		window.getSelection()?.addRange(range);
	});
	await page.getByTestId("markdown-preview").locator("strong").first().click({ button: "right" });
	await page.getByRole("menuitem", { name: "Annoter", exact: true }).click();
	await page.getByTestId("context-message").fill("Keep the rendered excerpt");
	await page.getByTestId("context-message").press("Enter");
	await expect.poll(() => collectionDraft?.items.length).toBe(1);
	await page.getByTestId("collection-indicator").click();
	await page.getByTestId("collection-instruction").fill("Review files and image annotations together");
	await expect(page.getByTestId("collection-panel")).toContainText("lecture claire");
	await page.getByTestId("collection-panel").getByRole("button", { name: "Fermer", exact: true }).click();
	// A tab reference targets the right-clicked file and adds no whole-file contents.
	await page.getByTestId("tab-README.md").click({ button: "right" });
	await page.getByRole("menuitem", { name: "Ajouter au contexte", exact: true }).click();
	await expect(page.getByTestId("context-file")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("context-message").fill("Whole-file description");
	await page.getByTestId("context-message").press("Enter");
	await expect.poll(() => collectionDraft?.items.length).toBe(2);
	const fileReference = collectionDraft!.items[1];
	expect(fileReference.kind === "text" && fileReference.wholeFile && fileReference.context.code === "").toBe(
		true,
	);
	await page.getByTestId("collection-indicator").click();
	await page
		.getByTestId("collection-panel")
		.getByRole("button", { name: "Supprimer 2", exact: true })
		.click();
	await expect.poll(() => collectionDraft?.items.length).toBe(1);
	await page.getByTestId("collection-panel").getByRole("button", { name: "Fermer", exact: true }).click();
	await page.keyboard.press("Control+Shift+b");
	await expect(page.getByTestId("context-popover")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("context-popover")).toHaveCount(0);

	expect(await page.evaluate(() => Reflect.get(window, "boaUnsafe"))).toBeUndefined();
	await expect(page.getByTestId("copy-ai-context")).toBeDisabled();
	await page.getByTestId("markdown-toggle").click();
	await expect(page.getByTestId("markdown-preview")).toHaveCount(0);
	await expect(page.locator(".monaco-editor").first()).toBeVisible();
	const moduleSource = await (await page.request.get(new URL("/src/code-viewer.tsx", uiUrl).href)).text();
	const monacoPath = moduleSource.match(/import \* as monaco from "([^"]+)"/u)?.[1];
	if (!monacoPath) throw new Error("Monaco import unavailable");
	// Source-text right-click uses the same composer as rendered Markdown and file references.
	await page.evaluate(async (path) => {
		const module = await import(path);
		const editor = module.editor
			.getEditors()
			.find((item) => item.getDomNode()?.closest('[data-testid="code-viewer"]'));
		if (!editor?.getModel()) throw new Error("Source editor missing");
		const match = editor.getModel()!.findMatches("lecture claire", false, false, false, null, false)[0];
		if (!match) throw new Error("Selected source passage missing");
		editor.setSelection(match.range);
		editor.revealRangeInCenter(match.range);
		editor.focus();
	}, monacoPath);
	await page
		.locator(".monaco-editor .view-line")
		.filter({ hasText: "lecture claire" })
		.first()
		.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Annoter", exact: true }).click();
	await page.getByTestId("context-message").fill("Source selection annotation");
	await page.getByTestId("context-message").press("Enter");
	await expect.poll(() => collectionDraft?.items.length).toBe(2);
	const sourceAnnotation = collectionDraft!.items[1];
	expect(sourceAnnotation.kind === "text" && sourceAnnotation.context.code).toBe("lecture claire");
	await page.getByTestId("collection-indicator").click();
	await page
		.getByTestId("collection-panel")
		.getByRole("button", { name: "Supprimer 2", exact: true })
		.click();
	await expect.poll(() => collectionDraft?.items.length).toBe(1);
	await page.getByTestId("collection-panel").getByRole("button", { name: "Fermer", exact: true }).click();
	await page.getByTestId("markdown-toggle").click();
	await expect(page.getByTestId("markdown-preview")).toBeVisible();
	await expect(page.getByRole("img", { name: "Plan", exact: true })).toBeVisible();
	await expect
		.poll(() =>
			page
				.getByRole("img", { name: "Plan", exact: true })
				.evaluate((image) => (image as HTMLImageElement).naturalWidth),
		)
		.toBe(32);
	await expect
		.poll(() =>
			page
				.getByRole("img", { name: "Remote", exact: true })
				.evaluate((image) => (image as HTMLImageElement).naturalWidth),
		)
		.toBe(32);
	await expect
		.poll(() =>
			page
				.getByRole("img", { name: "Quality badge", exact: true })
				.evaluate((image) => (image as HTMLImageElement).naturalWidth),
		)
		.toBe(90);
	await expect(page.getByRole("img", { name: "Quality badge", exact: true })).toHaveAttribute("width", "90");
	await expect(page.getByRole("img", { name: "Quality badge", exact: true })).toHaveAttribute("height", "40");
	const badgeBounds = await page.getByRole("img", { name: "Quality badge", exact: true }).boundingBox();
	expect(badgeBounds?.width).toBe(90);
	expect(badgeBounds?.height).toBe(40);
	const largeBounds = await page.getByRole("img", { name: "Large illustration", exact: true }).boundingBox();
	expect(largeBounds?.width).toBeLessThan(1200);
	expect(largeBounds?.height).toBeCloseTo(((largeBounds?.width ?? 0) * 800) / 1200, 1);
	await expect
		.poll(() =>
			page
				.getByRole("img", { name: "Height only", exact: true })
				.evaluate((image) => image.getBoundingClientRect().height),
		)
		.toBe(40);
	await expect(page.getByRole("img", { name: "Quality badge", exact: true })).not.toHaveAttribute("onerror");
	await expect(page.locator(".markdown-image").filter({ hasText: "Unavailable" })).toBeVisible();
	await expect(page.locator(".markdown-preview iframe, .markdown-preview script")).toHaveCount(0);
	expect(await page.evaluate(() => Reflect.get(window, "boaUnsafe"))).toBeUndefined();
	for (const [path, language] of [
		["config.json", "json"],
		["config.xml", "xml"],
		["config.yaml", "yaml"],
		["wrangler.toml", "toml"],
		["wrangler.jsonc", "json"],
	]) {
		await page.getByTestId(`file-${path}`).click();
		await expect
			.poll(() =>
				page.evaluate(
					async ({ monacoPath, language }) => {
						const module = await import(monacoPath);
						const model = module.editor
							.getModels()
							.find((model: { getLanguageId: () => string }) => model.getLanguageId() === language);
						if (!model) return 0;
						return new Set(
							module.editor
								.tokenize(model.getValue(), language)
								.flat()
								.map((token: { type: string }) => token.type),
						).size;
					},
					{ monacoPath, language },
				),
			)
			.toBeGreaterThan(2);
	}
	await page.getByTestId("file-sample.ts").click();
	await expect(page.getByTestId("code-viewer")).toContainText("sample.ts");
	expect(await page.getByTestId("code-viewer").evaluate((e) => e.clientHeight)).toBeGreaterThan(200);
	// Prior workspace visits now retain tabs: close them explicitly to isolate the preview contract.
	while (await page.locator('[data-testid^="close-tab-"]').count())
		await page.locator('[data-testid^="close-tab-"]').first().click();
	await page.getByTestId("file-sample.ts").click();
	// Temporary previews replace each other; retained tabs survive and close independently.
	await expect(page.locator(".file-tabs").getByRole("tab")).toHaveCount(1);
	await page.getByTestId("file-README.md").click();
	await expect(page.getByTestId("tab-sample.ts")).toHaveCount(0);
	await page.getByTestId("file-README.md").dblclick();
	await page.getByTestId("file-sample.ts").click();
	await expect(page.locator(".file-tabs").getByRole("tab")).toHaveCount(2);
	await page.getByTestId("file-sample.ts").dblclick();
	await page.getByTestId("tab-README.md").click();
	await expect(page.getByTestId("markdown-preview")).toBeVisible();
	await page.getByTestId("close-tab-README.md").click();
	await expect(page.getByTestId("tab-sample.ts")).toHaveAttribute("aria-selected", "true");
	await page.getByTestId("close-tab-sample.ts").click();
	await expect(page.getByTestId("preview-empty")).toBeVisible();
	await page.getByTestId("file-sample.ts").click();
	// A filesystem event refreshes the reader without returning to the start.
	await expect
		.poll(() =>
			page.evaluate(async (path) => {
				const module = await import(path);
				const reader = module.editor
					.getEditors()
					.find((e: { getDomNode: () => HTMLElement }) =>
						e.getDomNode()?.closest('[data-testid="code-viewer"]'),
					);
				return reader?.getLayoutInfo().height ?? 0;
			}, monacoPath),
		)
		.toBeGreaterThan(200);
	const viewportLines = await page.evaluate(async (path) => {
		const module = await import(path);
		const reader = module.editor
			.getEditors()
			.find((e: { getDomNode: () => HTMLElement }) => e.getDomNode()?.closest('[data-testid="code-viewer"]'));
		return Math.ceil(reader.getLayoutInfo().height / reader.getOption(module.editor.EditorOption.lineHeight));
	}, monacoPath);
	// Make the fixture scrollable at the actual viewport size before testing relocation.
	const scrollSource =
		after + Array.from({ length: viewportLines * 2 }, (_, i) => `// trailing context ${i}`).join("\n");
	savedContent = scrollSource;
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect
		.poll(() =>
			page.evaluate(async (path) => {
				const module = await import(path);
				return module.editor
					.getEditors()
					.find((e: { getDomNode: () => HTMLElement }) =>
						e.getDomNode()?.closest('[data-testid="code-viewer"]'),
					)
					?.getModel()
					.getValue();
			}, monacoPath),
		)
		.toBe(scrollSource);
	const visibleBefore = await page.evaluate(async (path) => {
		const module = await import(path);
		const reader = module.editor
			.getEditors()
			.find((e: { getDomNode: () => HTMLElement }) => e.getDomNode()?.closest('[data-testid="code-viewer"]'));
		reader.setScrollTop(reader.getTopForLineNumber(Math.floor(reader.getModel().getLineCount() / 2)), 1);
		const line = reader.getVisibleRanges()[0].startLineNumber;
		return reader.getModel().getLineContent(line);
	}, monacoPath);
	savedContent =
		Array.from({ length: Math.ceil(viewportLines / 3) }, (_, i) => `// inserted ${i}`).join("\n") +
		"\n" +
		scrollSource;
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect
		.poll(() =>
			page.evaluate(async (path) => {
				const module = await import(path);
				const reader = module.editor
					.getEditors()
					.find((e: { getDomNode: () => HTMLElement }) =>
						e.getDomNode()?.closest('[data-testid="code-viewer"]'),
					);
				return reader.getModel().getValue().startsWith("// inserted");
			}, monacoPath),
		)
		.toBe(true);
	await expect
		.poll(() =>
			page.evaluate(async (path) => {
				const module = await import(path);
				const reader = module.editor
					.getEditors()
					.find((e: { getDomNode: () => HTMLElement }) =>
						e.getDomNode()?.closest('[data-testid="code-viewer"]'),
					);
				return reader.getModel().getLineContent(reader.getVisibleRanges()[0].startLineNumber);
			}, monacoPath),
		)
		.toBe(visibleBefore);
	savedContent = null;
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect
		.poll(() =>
			page.evaluate(async (path) => {
				const module = await import(path);
				return module.editor
					.getModels()
					.some((m: { getValue: () => string }) => m.getValue().startsWith("// inserted"));
			}, monacoPath),
		)
		.toBe(false);
	await page.getByTestId("file-README.md").dblclick();
	await page.getByTestId("file-lf.txt").dblclick();
	await page.getByTestId("tab-README.md").click();
	await page.getByRole("heading", { name: "Mon document" }).scrollIntoViewIfNeeded();
	const headingBefore = await page
		.getByRole("heading", { name: "Mon document" })
		.evaluate((e) => e.getBoundingClientRect().top);
	await page.getByTestId("tab-README.md").click({ button: "right" });
	await page.getByTestId("compare-file-left").or(page.getByTestId("compare-file-right")).first().click();
	await expect(page.getByTestId("file-comparison")).toBeVisible();
	markdownExtra = "# Inserted before\n\n" + "An extra paragraph.\n\n".repeat(20);
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect(page.getByRole("heading", { name: "Inserted before", includeHidden: true })).toBeAttached();
	await page.getByRole("button", { name: "Fermer la comparaison" }).click();
	expect(
		await page.getByRole("heading", { name: "Mon document" }).evaluate((e) => e.getBoundingClientRect().top),
	).toBeCloseTo(headingBefore, -1);
	await page.getByTestId("read-only-toggle").click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(page.getByTestId("read-only-toggle")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("edit-cancel").click();
	await expect(page.getByRole("heading", { name: "Mon document" })).toBeVisible();
	expect(
		await page.getByRole("heading", { name: "Mon document" }).evaluate((e) => e.getBoundingClientRect().top),
	).toBeCloseTo(headingBefore, -1);
	const insertedHeading = page.getByRole("heading", { name: "Inserted before" });
	await page.getByTestId("markdown-preview").evaluate((element) => {
		element.scrollTop = 0;
	});
	await expect(insertedHeading).toBeInViewport();
	const switchedBookmarkTop = await insertedHeading.evaluate((e) => e.getBoundingClientRect().top);
	await page.getByTestId("tab-README.md").click({ button: "right" });
	await page.getByTestId("compare-file-left").or(page.getByTestId("compare-file-right")).first().click();
	markdownExtra = `# A second insertion\n\n${"Another paragraph.\n\n".repeat(15)}${markdownExtra}`;
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect(page.getByRole("heading", { name: "A second insertion", includeHidden: true })).toBeAttached();
	await page.getByTestId("tab-lf.txt").click();
	await expect(page.getByTestId("file-comparison")).toHaveCount(0);
	await page.getByTestId("tab-README.md").click();
	await expect(insertedHeading).toBeInViewport();
	expect(await insertedHeading.evaluate((e) => e.getBoundingClientRect().top)).toBeCloseTo(
		switchedBookmarkTop,
		-1,
	);
	await page.getByTestId("close-tab-lf.txt").click();
	await page.getByTestId("file-sample.ts").click();
	const originalReader = await page.evaluate(async (path) => {
		const module = await import(path);
		const reader = module.editor
			.getEditors()
			.find((e: { getDomNode: () => HTMLElement }) => e.getDomNode()?.closest('[data-testid="code-viewer"]'));
		reader.layout();
		reader.setScrollTop(reader.getTopForLineNumber(16), 1);
		reader.setPosition({ lineNumber: 16, column: 4 });
		Reflect.set(window, "boaOriginalReader", reader);
		return reader.getScrollTop();
	}, monacoPath);
	await page.getByTestId("read-only-toggle").click();
	await expect(page.getByTestId("edit-save")).toBeDisabled();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	expect(await page.evaluate(() => Reflect.get(window, "boaOriginalReader").getScrollTop())).toBe(
		originalReader,
	);
	await expect(page.getByTestId("read-only-toggle")).toHaveAttribute("aria-pressed", "true");
	expect(
		await page.evaluate(async (path) => {
			const module = await import(path);
			return module.editor.getEditors().includes(Reflect.get(window, "boaOriginalReader"));
		}, monacoPath),
	).toBe(true);
	const editInput = page.getByTestId("code-viewer").getByRole("textbox");
	await editInput.press("ControlOrMeta+End");
	await editInput.press("Enter");
	await page.keyboard.insertText("// local edit");
	await expect(page.getByTestId("edit-dirty")).toBeVisible();
	await page.getByTestId("edit-cancel").click();
	await page.getByTestId("edit-discard").click();
	expect(savedContent).toBeNull();
	await page.getByTestId("read-only-toggle").click();
	await editInput.press("ControlOrMeta+End");
	await editInput.press("Enter");
	await page.keyboard.insertText("// saved edit");
	const retainedPosition = await page.evaluate(async (path) => {
		const module = await import(path);
		const reader = module.editor
			.getEditors()
			.find((e: { getDomNode: () => HTMLElement }) => e.getDomNode()?.closest('[data-testid="code-viewer"]'));
		Reflect.set(window, "boaRetainedModel", reader.getModel());
		return { cursor: reader.getPosition(), scroll: reader.getScrollTop() };
	}, monacoPath);
	await page.getByTestId("file-README.md").click();
	await expect(page.getByTestId("draft-indicator")).toBeVisible();
	await page.getByTestId("tab-sample.ts").click();
	await expect(page.getByTestId("read-only-toggle")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("edit-dirty")).toBeVisible();
	const restoredPosition = await page.evaluate(async (path) => {
		const module = await import(path);
		const reader = module.editor
			.getEditors()
			.find((e: { getDomNode: () => HTMLElement }) => e.getDomNode()?.closest('[data-testid="code-viewer"]'));
		return {
			sameModel: reader.getModel() === Reflect.get(window, "boaRetainedModel"),
			cursor: reader.getPosition(),
			scroll: reader.getScrollTop(),
		};
	}, monacoPath);
	expect(restoredPosition.sameModel).toBe(true);
	expect(restoredPosition.cursor).toEqual(retainedPosition.cursor);
	expect(restoredPosition.scroll).toBeCloseTo(retainedPosition.scroll, 0);
	// Both contextual actions show the same left/right order and compare the actual draft.
	await page.getByTestId("file-config.json").dblclick();
	const sampleTab = page.getByTestId("tab-sample.ts");
	const configTab = page.getByTestId("tab-config.json");
	await sampleTab.click();
	const fileComparison = page.getByTestId("file-comparison");
	const showDiff = async () => {
		await expect(fileComparison.getByTestId("comparison-left-file")).toContainText("sample.ts");
		await expect(fileComparison.getByTestId("comparison-left-file")).toContainText("Brouillon");
		await expect(fileComparison.getByTestId("comparison-right-file")).toContainText("config.json");
		await expect(fileComparison.locator(".editor.original .line-delete").first()).toBeVisible();
		await expect(fileComparison.locator(".editor.modified .line-insert").first()).toBeVisible();
		await expect(fileComparison.getByRole("button", { name: "Différence suivante" })).toBeEnabled();
		const sources = await page.evaluate(async (path) => {
			const module = await import(path);
			const [diff] = module.editor.getDiffEditors();
			const options = module.editor.EditorOption;
			return [diff.getOriginalEditor(), diff.getModifiedEditor()].map((editor) => ({
				value: editor.getModel().getValue(),
				readOnly: editor.getOption(options.readOnly),
			}));
		}, monacoPath);
		expect(sources[0]).toMatchObject({ value: expect.stringContaining("// saved edit"), readOnly: true });
		expect(sources[1]).toMatchObject({ value: expect.stringContaining('"enabled": true'), readOnly: true });
	};
	await sampleTab.click({ button: "right" });
	await page.getByTestId("compare-file-right").click();
	await showDiff();
	if (process.env.BOA_QA_OUTPUT)
		await fileComparison.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "file-comparison.png") });
	await fileComparison.locator(".editor.modified").getByRole("textbox").press("ControlOrMeta+f");
	const comparisonFind = fileComparison.locator(".editor.modified .find-widget.visible");
	await expect(comparisonFind).toBeVisible();
	await expect(page.getByTestId("reader-navigation")).toHaveCount(0);
	await comparisonFind.getByRole("textbox").first().press("Escape");
	await expect(comparisonFind).toHaveCount(0);
	await sampleTab.press("ControlOrMeta+f");
	await expect(comparisonFind).toBeVisible();
	await expect(page.getByTestId("reader-navigation")).toHaveCount(0);
	await comparisonFind.getByRole("textbox").first().press("Escape");
	await expect(comparisonFind).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(fileComparison).toHaveCount(0);
	await expect(sampleTab).toBeFocused();
	await configTab.press("Shift+F10");
	await page.keyboard.press("End");
	await expect(page.getByTestId("compare-file-left")).toBeFocused();
	await page.keyboard.press("Enter");
	await showDiff();
	await fileComparison.getByRole("button", { name: "Fermer la comparaison" }).click();
	await expect(fileComparison).toHaveCount(0);
	await expect(configTab).toBeFocused();
	await expect(page.getByTestId("edit-dirty")).toBeVisible();
	expect(savedContent).toBeNull();
	await page.getByTestId("close-tab-config.json").click();
	await editInput.press("ControlOrMeta+z");
	await expect
		.poll(() =>
			page.evaluate(() => Reflect.get(window, "boaRetainedModel").getValue().includes("// saved edit")),
		)
		.toBe(false);
	await editInput.press("ControlOrMeta+Shift+z");
	await expect
		.poll(() =>
			page.evaluate(() => Reflect.get(window, "boaRetainedModel").getValue().includes("// saved edit")),
		)
		.toBe(true);
	await page.getByTestId("file-lf.txt").dblclick();
	await page.getByTestId("file-crlf.txt").dblclick();
	await page.getByTestId("tab-crlf.txt").click({ button: "right" });
	await page.getByTestId("compare-file-left").click();
	await expect(fileComparison.getByRole("status")).toContainText("Seules les fins de ligne");
	await expect(fileComparison.getByRole("button", { name: "Différence suivante" })).toBeDisabled();
	await fileComparison.getByRole("button", { name: "Fermer la comparaison" }).click();
	await page.getByTestId("close-tab-crlf.txt").click();
	await page.getByTestId("close-tab-lf.txt").click();
	await page.getByTestId("file-README.md").click();
	await page.getByTestId("draft-indicator").locator("summary").click();
	await page.getByTestId("draft-indicator").getByRole("button", { name: "sample.ts", exact: true }).click();
	await expect(page.getByTestId("edit-dirty")).toBeVisible();

	saveConflict = true;
	await page.getByTestId("edit-save").click();
	await expect(page.getByTestId("code-viewer")).toContainText("Le fichier a changé");
	await expect(editInput).toBeEditable();
	saveConflict = false;
	summaryGate = new Promise<void>((resolve) => {
		releaseSummary = resolve;
	});
	await page.getByTestId("edit-cancel").click();
	await expect(page.getByTestId("edit-discard")).toBeVisible();
	await editInput.press("ControlOrMeta+s");
	await expect(page.getByTestId("edit-discard")).toHaveCount(0);
	await expect(page.getByTestId("read-only-toggle")).toHaveAttribute("aria-pressed", "false");
	releaseSummary();
	summaryGate = null;
	expect(savedContent).toContain("// saved edit");
	await page.getByTestId("layout-split").click();
	const treeGrip = page.getByTestId("file-tree-resizer");
	const treeBefore = await page.locator(".file-sidebar").evaluate((e) => e.clientWidth);
	const treeBounds = await treeGrip.boundingBox();
	if (!treeBounds) throw new Error("File tree splitter missing");
	await page.mouse.move(treeBounds.x + 3, treeBounds.y + 40);
	await page.mouse.down();
	await page.mouse.move(treeBounds.x + 100, treeBounds.y + 40);
	await page.mouse.up();
	await expect
		.poll(() => page.locator(".file-sidebar").evaluate((e) => e.clientWidth), { timeout: 2000 })
		.toBeGreaterThan(treeBefore);
	const savedTreeWidth = await page.evaluate(() => localStorage.getItem("boa-tree-width"));
	const grip = page.getByTestId("git-resizer");
	const beforeHeight = await page.getByTestId("git-panel").evaluate((e) => e.clientHeight);
	await grip.press("ArrowUp");
	const afterHeight = await page.getByTestId("git-panel").evaluate((e) => e.clientHeight);
	expect(afterHeight).toBeGreaterThan(beforeHeight);
	await page.getByTestId("layout-files").click();
	await expect(page.getByTestId("git-panel")).toHaveCount(0);
	expect(await treeGrip.getAttribute("aria-valuenow")).toBe(String(Math.round(Number(savedTreeWidth))));
	const filesTreeBefore = await page.locator(".file-sidebar").evaluate((e) => e.clientWidth);
	await treeGrip.press("ArrowRight");
	await expect
		.poll(() => page.locator(".file-sidebar").evaluate((e) => e.clientWidth), { timeout: 2000 })
		.toBeGreaterThan(filesTreeBefore);

	await expect(page.getByTestId("toggle-project-search")).toHaveCount(0);
	await page.locator("[data-file-browser]").focus();
	await page.keyboard.type("sample");
	const speedSearch = page.locator(".tree-speed-search input");
	await expect(speedSearch).toHaveValue("sample");
	await page.locator(".tree-speed-search .search-results button").first().click();
	await speedSearch.press("Escape");
	await expect(speedSearch).toHaveValue("");
	await expect(speedSearch).toBeFocused();
	await expect(page.locator(".tree-speed-search")).toBeVisible();
	await speedSearch.fill("sample");
	await page.locator(".tree-speed-search .search-clear").click();
	await expect(speedSearch).toHaveValue("");
	await expect(speedSearch).toBeFocused();
	await speedSearch.press("Escape");
	await expect(page.locator(".tree-speed-search")).toHaveCount(0);
	await page.getByTestId("toggle-file-tree").click();
	await expect(page.getByTestId("file-sample.ts")).toBeHidden();
	await expect(page.getByTestId("toggle-file-tree")).toBeVisible();
	await page.getByTestId("toggle-file-tree").click();
	await expect(page.getByTestId("file-sample.ts")).toBeVisible();
	await page.getByTestId("toggle-file-tree").click();
	await page.getByTestId("layout-git").click();
	await expect(page.getByTestId("code-viewer")).toContainText("sample.ts");
	await expect(page.getByRole("textbox", { name: /modifié/i })).toBeAttached();
	const widthGrip = page.getByTestId("git-width-resizer");
	const initialWidth = await page.locator(".git-content").evaluate((element) => element.clientWidth);
	await widthGrip.press("ArrowRight");
	expect(await page.locator(".git-content").evaluate((element) => element.clientWidth)).toBeGreaterThan(
		initialWidth,
	);
	const gripBounds = await widthGrip.boundingBox();
	if (!gripBounds) throw new Error("Width splitter absent");
	await page.mouse.move(gripBounds.x + 3, gripBounds.y + 60);
	await page.mouse.down();
	await page.mouse.move(gripBounds.x + 80, gripBounds.y + 60);
	await page.mouse.up();
	const persistedWidth = await page.evaluate(() => localStorage.getItem("boa-git-width"));
	expect(Number(persistedWidth)).toBeGreaterThan(45);
	await page.getByTestId("layout-files").click();
	await page.getByTestId("layout-git").click();
	await expect(widthGrip).toHaveAttribute("aria-valuenow", String(Math.round(Number(persistedWidth))));

	await page.getByTestId("change-sample.ts").first().click();
	await expect(page.getByTestId("diff-layout")).toHaveAccessibleName(/Diff|diff/);
	await page.getByTestId("diff-layout").click();

	const selectOriginal = async (startLine: number, endLine: number): Promise<void> => {
		await page.evaluate(
			async ({ monacoPath, startLine, endLine }) => {
				const module = await import(monacoPath);
				const editor = module.editor
					.getEditors()
					.find((candidate: { getModel: () => { getValue: () => string } | null }) =>
						candidate.getModel()?.getValue().includes("oldFunction"),
					);
				if (!editor) throw new Error("Original editor absent");
				editor.focus();
				editor.setSelection(new module.Range(startLine, 1, endLine, 1000));
			},
			{ monacoPath, startLine, endLine },
		);
	};
	await expect(page.getByRole("textbox", { name: /original/i })).toBeAttached();
	await expect
		.poll(() =>
			page.evaluate(async (path) => {
				const module = await import(path);
				return module.editor.getDiffEditors()[0]?.getLineChanges()?.length ?? 0;
			}, monacoPath),
		)
		.toBe(2);
	const diffLine = async (): Promise<number> =>
		page.evaluate(async (path) => {
			const module = await import(path);
			return module.editor.getDiffEditors()[0].getModifiedEditor().getPosition().lineNumber;
		}, monacoPath);
	await page.getByTestId("diff-next").click();
	const firstDiffLine = await diffLine();
	await page.getByTestId("diff-next").click();
	const secondDiffLine = await diffLine();
	expect(secondDiffLine).not.toBe(firstDiffLine);
	await page.getByTestId("diff-previous").click();
	expect(await diffLine()).toBe(firstDiffLine);

	await selectOriginal(1, 4);
	await page.getByTestId("create-context").click();
	await page.getByTestId("context-message").fill("Explique la version avant modification.");
	await selectOriginal(2, 2);
	// Annotation sources are frozen when the composer opens, even if another passage is selected.
	await expect(page.getByTestId("context-popover")).toContainText("L1–4");
	await expect(page.getByTestId("context-message")).toHaveValue("Explique la version avant modification.");
	await page.getByTestId("save-context").click();
	await expect(page.getByTestId("context-popover")).toHaveCount(0);
	expect(clipboard).toContain("oldFunction");
	expect(clipboard).toContain("export const amount");
	expect(clipboard).toContain("Avant");
	expect(clipboard).toContain(project.path);
	await selectOriginal(2, 2);
	await page.getByTestId("code-viewer").focus();
	await page.keyboard.press("Shift+F10");
	await page.getByRole("menuitem", { name: "Annoter", exact: true }).click();
	await page.getByTestId("context-message").fill("Keep the original source version");
	await page.getByTestId("add-context-collection").click();
	await expect.poll(() => collectionDraft?.items.length).toBe(2);
	await page.getByTestId("create-context").click();
	await page.getByTestId("context-file").click();
	await page.getByTestId("context-message").fill("Regarde le fichier entier");
	await page.getByTestId("save-context").click();
	expect(clipboard).toContain(`${directory}/sample.ts`);
	expect(clipboard).not.toContain("oldFunction");
	expect(exportsCreated).toBe(0);
	await expect(page.getByTestId("show-contexts")).toHaveCount(0);
	await page.getByTestId("create-context").click();
	await expect(page.getByTestId("context-message")).toHaveValue("");
	await page.getByTestId("close-contexts").click();

	const repositoryGrip = page.getByTestId("repository-resizer");
	await expect(repositoryGrip).toHaveAttribute("aria-orientation", "vertical");
	const repositoryWidth = await page.locator(".repo-list").evaluate((e) => e.clientWidth);
	await repositoryGrip.press("ArrowRight");
	expect(await page.locator(".repo-list").evaluate((e) => e.clientWidth)).toBeGreaterThan(repositoryWidth);
	const repositoryBounds = await repositoryGrip.boundingBox();
	if (!repositoryBounds) throw new Error("Repository splitter missing");
	await page.mouse.move(repositoryBounds.x + repositoryBounds.width / 2, repositoryBounds.y + 40);
	await page.mouse.down();
	await page.mouse.move(repositoryBounds.x + 70, repositoryBounds.y + 40);
	await page.mouse.up();
	const repositorySize = await repositoryGrip.getAttribute("aria-valuenow");
	await expect(page.getByTestId("git-changes-tab")).toHaveText(`Changements locaux ${repo.changes.length}`);
	await page.getByTestId(`repo-${nestedRepo.path}`).click();
	await expect(page.getByTestId("git-changes-tab")).toHaveText(
		`Changements locaux ${nestedRepo.changes.length}`,
	);
	await expect(page.getByTestId(`repo-${nestedRepo.path}`)).toContainText(".local/publication");
	for (const file of nestedRepo.changes)
		await expect(page.getByTestId(`change-${file.path}`)).toContainText("Non suivi");
	await page.getByTestId(`repo-${repo.path}`).click();
	await page.getByTestId("git-history-tab").click();
	await page.getByTestId(`commit-${hash}`).click();
	await expect(page.getByTestId("commit-details")).toContainText("Modifier le calcul");
	await expect(repositoryGrip).toHaveAttribute("aria-valuenow", repositorySize!);
	const historyGrip = page.getByTestId("history-resizer");
	await expect(historyGrip).toHaveAttribute("aria-orientation", "horizontal");
	const commitListHeight = await page.getByTestId("commit-list").evaluate((e) => e.clientHeight);
	await historyGrip.press("ArrowDown");
	expect(await page.getByTestId("commit-list").evaluate((e) => e.clientHeight)).toBeGreaterThan(
		commitListHeight,
	);
	const historyBounds = await historyGrip.boundingBox();
	if (!historyBounds) throw new Error("History splitter missing");
	const detailsHeight = await page.getByTestId("commit-details").evaluate((e) => e.clientHeight);
	await page.mouse.move(
		historyBounds.x + historyBounds.width / 2,
		historyBounds.y + historyBounds.height / 2,
	);
	await page.mouse.down();
	await page.mouse.move(historyBounds.x + historyBounds.width / 2, historyBounds.y - 70);
	await page.mouse.up();
	expect(await page.getByTestId("commit-details").evaluate((e) => e.clientHeight)).toBeGreaterThan(
		detailsHeight,
	);
	await expect(page.getByTestId("commit-file-count")).toContainText(`${commitChanges.length} fichiers`);
	await page.getByTestId("commit-grouping").selectOption("list");
	await expect(page.getByTestId("change-folder-Racine")).toHaveCount(0);
	await expect(page.locator(".commit-file-list .change-row")).toHaveCount(commitChanges.length);
	const lastCommitFile = commitChanges.at(-1)!;
	await page.getByTestId(`change-${lastCommitFile.path}`).scrollIntoViewIfNeeded();
	await expect(page.getByTestId(`change-${lastCommitFile.path}`)).toBeVisible();
	await page.getByTestId("change-sample.ts").click();
	await expect(page.locator(".code-viewer .view-line").filter({ hasText: "amount" }).first()).toBeVisible();
	if (process.env.BOA_GIT_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_GIT_QA_OUTPUT, "git-history.png") });
	await page.getByTestId("layout-split").click();
	await expect(historyGrip).toHaveAttribute("aria-orientation", "vertical");
	await expect(repositoryGrip).toHaveAttribute("aria-valuenow", repositorySize!);
	const detailsWidth = await page.getByTestId("commit-details").evaluate((e) => e.clientWidth);
	await historyGrip.press("ArrowLeft");
	expect(await page.getByTestId("commit-details").evaluate((e) => e.clientWidth)).toBeGreaterThan(
		detailsWidth,
	);
	if (process.env.BOA_GIT_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_GIT_QA_OUTPUT, "git-history-mixed.png") });
	await page.getByTestId("layout-git").click();

	await page.getByTestId("change-sample.ts").click();
	await expect(page.getByTestId("code-viewer")).toContainText(`Commit ${hash}`);
	await page.getByTestId(`commit-${hash}`).click();
	await expect(page.getByTestId("code-viewer")).toContainText(`Commit ${hash}`);
	await page.getByTestId("history-branch").selectOption("main");
	await expect(page.getByTestId("preview-empty")).toBeVisible();
	await expect(page.getByTestId(`commit-${otherHash}`)).toBeVisible();
	await page.getByTestId("change-sample.ts").click();
	await expect(page.getByTestId("code-viewer")).toContainText(`Commit ${otherHash}`);
	await expect(page.getByTestId("change-sample.ts")).toHaveClass(/selected/);

	await page.getByTestId("git-compare-tab").click();
	await page.getByTestId("compare-head").selectOption("feature/impact");
	await page.getByTestId("branch-change-sample.ts").click();
	await page.evaluate(
		(path) =>
			Reflect.get(
				window,
				"boaTestNavigate",
			)([`boa://open?file=${encodeURIComponent(`${path}/sample.ts`)}&line=2&endLine=3&source=Codex`]),
		directory,
	);
	await expect(page.getByTestId("guidance-toggle")).toContainText("Codex");
	await expect(page.getByTestId("layout-files")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("guidance-toggle").click();
	await expect(page.getByTestId("guidance-toggle")).toContainText("suspendu");
	await page.getByTestId("settings-nav").click();
	await page.getByTestId("choose-watch-directory").click();
	await expect(page.getByTestId("discovery-mode")).toHaveText("Automatique");
	automaticallyDiscovered = true;
	await page.getByTestId("dashboard-nav").click();
	await expect(page.getByTestId("project-card-Auto QA")).toHaveCount(0);
	await page.evaluate(() =>
		Reflect.get(window, "boaTestFilesystemChanged")({ discovery: true, settings: false, projects: [] }),
	);
	await expect(page.getByTestId("project-card-Auto QA")).toBeVisible();
	const beforeGitEvent = summaryCalls;
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect.poll(() => summaryCalls).toBe(beforeGitEvent + 1);
	await page.getByTestId("archive-project-Auto QA").click();
	await page.evaluate(() =>
		Reflect.get(window, "boaTestFilesystemChanged")({ discovery: true, settings: false, projects: [] }),
	);
	await expect(page.getByTestId("project-card-Auto QA")).toHaveCount(0);
	const beforeRestore = summaryCalls;
	await page.getByTestId("archives-nav").click();
	await page.getByTestId("restore-Auto QA").click();
	await expect.poll(() => summaryCalls).toBe(beforeRestore + 1);
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("archive-project-Auto QA").click();
	await page.evaluate(
		(project) =>
			window.dispatchEvent(
				new CustomEvent("boa:open-file", {
					detail: { project, path: "sample.ts", anchor: "", navigationId: crypto.randomUUID() },
				}),
			),
		`${directory}/auto`,
	);
	await expect(page.getByTestId("project-view")).toBeVisible();
	await expect(page.locator(".project-header")).toContainText("Auto QA");
	expect(registeredProjects.find((item) => item.name === "Auto QA")?.archived).toBe(false);
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("archive-project-Auto QA").click();
	await page.getByTestId("settings-nav").click();
	await page.getByTestId("interface-language").selectOption("en");
	await expect(page.getByTestId("image-wheel-settings").getByRole("heading")).toHaveText(
		"Image wheel navigation",
	);
	await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
	await expect(page.getByTestId("dashboard-nav")).toContainText("Overview");
	await expect(page.locator("html")).toHaveAttribute("lang", "en");

	await expect(page.locator(".integration-extension-grid")).toHaveCount(0);
	await page.getByTestId("integration-extensions").click();
	await expect(page.locator('[data-extension="tsx"]')).toBeChecked();
	await page.getByTestId("integration-select-all").click();
	await expect(page.locator('[data-extension="ts"]')).toBeChecked();
	await expect(page.getByTestId("integration-select-all")).toHaveText("Deselect all");
	await page.getByTestId("integration-select-all").click();
	await expect(page.locator('[data-extension="tsx"]')).not.toBeChecked();
	await expect(page.getByTestId("integration-select-all")).toHaveText("Select all");
	await page.getByTestId("integration-select-all").click();
	await expect(page.getByTestId("integration-status")).toBeEmpty();
	await expect(page.getByTestId("integration-extensions")).toHaveAttribute("aria-expanded", "true");
	if (process.env.BOA_QA_OUTPUT) {
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "extension-picker.png") });
	}
	await page.getByTestId("integration-system").click();
	await expect(page.getByTestId("integration-status")).toContainText("Already configured");
	await page.getByTestId("integration-extensions").click();
	await expect(page.getByTestId("integration-codex")).toBeEnabled();
	await page.getByTestId("integration-codex").click();
	await expect(page.getByTestId("integration-status")).toContainText("Restart Codex");
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "settings-en.png") });
	repo.path = `${directory}/nested-repo`;
	await page.reload();
	await expect(page.getByTestId("dashboard-nav")).toContainText("Overview");
	await page.getByTestId("archives-nav").click();
	await expect(page.getByRole("heading", { name: "Archives", exact: true })).toBeVisible();
	await expect(page.getByTestId("restore-Auto QA")).toContainText("Restore");
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("open-project-BOA QA").click();
	await page.getByTestId("layout-git").click();
	await page.getByTestId("git-history-tab").click();
	await expect(page.getByTestId(`commit-${hash}`)).toBeVisible();
	await expect(page.getByTestId("open-repository")).toContainText("Open repository");
	await page.getByTestId("open-repository").click();
	await expect.poll(() => openedRepositories.at(-1)).toBe(repo.path);
	const previousHistoryCalls = historyCalls;
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		directory,
	);
	await expect.poll(() => historyCalls).toBe(previousHistoryCalls + 1);
	await expect(page.getByTestId("layout-files")).toContainText("Files");
	await page.getByTestId("layout-files").click();
	await page.getByTestId("file-README.md").click();
	await page.getByTestId("create-context").click();
	await expect(page.getByTestId("context-popover")).toContainText("Annotation");
	await page.getByTestId("context-message").fill("Explain this file");
	await page.getByTestId("save-context").click();
	expect(clipboard).toContain("Project:");
	expect(clipboard).not.toContain("Projet :");
	await page.getByTestId("settings-nav").click();
	await page.getByTestId("interface-language").selectOption("fr");
	await expect(page.getByRole("heading", { name: "Réglages", exact: true })).toBeVisible();
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "settings-fr.png") });

	// File spaces and contextual search share the real tree/editor with project views.
	await page.getByRole("button", { name: "Nouvel espace", exact: true }).last().click();
	await page.getByLabel("Nom", { exact: true }).fill("Outils QA");
	await page.getByRole("button", { name: "Ajouter un dossier", exact: true }).click();
	await page.locator("form").getByRole("button", { name: "Enregistrer", exact: true }).click();
	await expect.poll(() => fileSpaces.length).toBe(1);
	await page.getByRole("button", { name: "Outils QA", exact: true }).click();
	await expect(page.getByTestId("file-space-view")).toBeVisible();
	await page.getByTestId("file-sample.ts").click();
	await expect(page.getByTestId("code-viewer")).toContainText("sample.ts");
	await page.getByRole("button", { name: "Épingler sample.ts", exact: true }).click();
	await expect.poll(() => filePreferences[directory]?.pins).toEqual(["sample.ts"]);
	await page.getByTestId("file-sample.ts").focus();
	await page.keyboard.press("Control+f");
	await expect(page.getByTestId("file-search-panel")).toBeVisible();
	await page.getByRole("textbox", { name: "Rechercher", exact: true }).fill("sample");
	await page.keyboard.press("Enter");
	await expect(page.getByTestId("file-search-panel")).toContainText("sample.ts");
	await page.keyboard.press("Escape");
	await expect(page.getByRole("textbox", { name: "Rechercher", exact: true })).toHaveValue("");
	await expect(page.getByTestId("file-search-panel")).toBeVisible();
	await expect(page.getByTestId("file-search-panel").locator(".search-results")).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("file-search-panel")).toHaveCount(0);
	await page.keyboard.press("Control+Shift+f");
	const globalSearch = page.getByRole("dialog", { name: "Recherche globale" });
	await expect(globalSearch).toBeVisible();
	await globalSearch.getByRole("textbox").fill("sample");
	await page.keyboard.press("Enter");
	await expect(globalSearch).toContainText("sample.ts");
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "search-clear.png") });
	await globalSearch.locator(".search-clear").click();
	await expect(globalSearch.getByRole("textbox")).toHaveValue("");
	await expect(globalSearch.getByRole("textbox")).toBeFocused();
	await expect(globalSearch.locator(".search-results")).toHaveCount(0);
	await globalSearch.getByRole("textbox").fill("sample");
	await page.keyboard.press("Escape");
	await expect(globalSearch).toBeVisible();
	await expect(globalSearch.getByRole("textbox")).toBeFocused();
	await expect(globalSearch.getByRole("textbox")).toHaveValue("");
	await page.keyboard.press("Escape");
	await expect(globalSearch).toHaveCount(0);
	await page.getByRole("button", { name: "Visibilité et tri", exact: true }).click();
	await page.getByRole("button", { name: "Choisir les éléments visibles", exact: true }).click();
	await expect(page.getByRole("checkbox", { name: "Choisir sample.ts", exact: true })).toBeVisible();
	expect(filePreferences[directory]?.filtered ?? false).toBe(false);
	await page.locator(".file-browser-options").getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page.getByTestId("file-config.json")).toBeVisible();
	await page.getByRole("button", { name: "Visibilité et tri", exact: true }).click();
	await page.getByRole("combobox", { name: "Trier par", exact: true }).selectOption("modified-asc");
	await expect.poll(() => filePreferences[directory]?.sort).toBe("modified-asc");
	await page.getByRole("button", { name: "Choisir les éléments visibles", exact: true }).click();
	await page.getByRole("button", { name: "Désépingler sample.ts", exact: true }).click();
	await expect.poll(() => filePreferences[directory]?.pins).toEqual([]);
	expect(filePreferences[directory]?.filtered).toBe(false);
	await page.getByRole("button", { name: "Épingler sample.ts", exact: true }).click();
	await expect.poll(() => filePreferences[directory]?.pins).toEqual(["sample.ts"]);
	expect(filePreferences[directory]?.filtered).toBe(false);
	const selectedItem = page.getByRole("checkbox", { name: "Choisir sample.ts", exact: true });
	await expect(selectedItem).not.toBeChecked();
	await expect(selectedItem).toBeEnabled();
	await selectedItem.check();
	await expect.poll(() => filePreferences[directory]?.included).toEqual(["sample.ts"]);
	await page.locator(".file-browser-options").getByRole("button", { name: "Fermer", exact: true }).click();
	await expect(page.getByTestId("file-config.json")).toHaveCount(0);
	await page.reload();
	await page.getByRole("button", { name: "Outils QA", exact: true }).click();
	await expect(page.locator(".tree-pins")).toContainText("sample.ts");
	await page.getByRole("button", { name: "Visibilité et tri", exact: true }).click();
	await expect(page.getByRole("combobox", { name: "Trier par", exact: true })).toHaveValue("modified-asc");
	await page.getByRole("checkbox", { name: "Sélection visible", exact: true }).uncheck();
	await expect.poll(() => filePreferences[directory]?.filtered).toBe(false);
	await page.getByRole("button", { name: "Choisir les éléments visibles", exact: true }).click();
	await expect(page.getByRole("checkbox", { name: "Choisir sample.ts", exact: true })).toBeChecked();
	await page.locator(".file-browser-options").getByRole("button", { name: "Fermer", exact: true }).click();
	filePreferences[directory] = { filtered: true, included: [], pins: ["sample.ts"], sort: "modified-asc" };
	await page.reload();
	await page.getByRole("button", { name: "Outils QA", exact: true }).click();
	await page.getByRole("button", { name: "Tout afficher", exact: true }).click();
	await expect.poll(() => filePreferences[directory]?.filtered).toBe(false);
	await expect(page.getByTestId("file-README.md")).toBeVisible();
	await page.evaluate(
		(project) =>
			window.dispatchEvent(
				new CustomEvent("boa:open-file", {
					detail: { project, path: "docs/", navigationId: crypto.randomUUID() },
				}),
			),
		directory,
	);
	await expect(page.locator('.file-browser button[data-hint="docs"]')).toBeVisible();
	await navigateHistory("back");
	await expect(page.locator('.file-browser button[data-hint="docs"]')).toHaveCount(0);
	await navigateHistory("forward");
	await expect(page.locator('.file-browser button[data-hint="docs"]')).toBeVisible();
	await page.getByRole("button", { name: "Outils QA", exact: true }).click();
	await page.getByTestId("settings-nav").click();
	await navigateHistory("back");
	await expect(page.locator('.file-browser button[data-hint="docs"]')).toBeVisible();
	await page.locator(".file-browser-root").click();
	await page.getByTestId("file-sample.ts").click();
	await page.getByTestId("read-only-toggle").click();
	const spaceEditor = page.getByTestId("code-viewer").getByRole("textbox");
	await spaceEditor.press("ControlOrMeta+End");
	await page.keyboard.insertText("// preserved space draft");
	await expect(page.getByTestId("edit-dirty")).toBeVisible();
	await page.getByTestId("file-README.md").click();
	await followMarkdown();
	await page.getByRole("tab", { name: "sample.ts •", exact: true }).click();
	await expect(page.getByTestId("edit-dirty")).toBeVisible();
	await expect(page.locator(".view-lines")).toContainText("// preserved space draft");
	await page.getByTestId("edit-cancel").click();
	await page.getByTestId("edit-discard").click();

	await page.getByTestId("settings-nav").click();
	await page.getByRole("textbox", { name: "Recherche contextuelle", exact: true }).press("Control+g");
	await expect.poll(() => searchShortcuts.contextual).toBe("Mod+G");
	await confirmRemoval(
		() =>
			page
				.locator(".space-settings-row")
				.getByRole("button", { name: "Retirer Outils QA", exact: true })
				.click(),
		"Outils QA",
		false,
	);
	expect(fileSpaces.some((s) => s.name === "Outils QA")).toBe(true);
	await page.getByRole("button", { name: "Modifier l’espace", exact: true }).click();
	folderChoice = `${directory}/second`;
	await page.getByRole("button", { name: "Ajouter un dossier", exact: true }).click();
	await page.locator("form").getByRole("button", { name: "Enregistrer", exact: true }).click();
	await expect.poll(() => fileSpaces[0].roots.length).toBe(2);
	await page.getByRole("button", { name: "Modifier l’espace", exact: true }).click();
	const entryRemoval = page
		.locator("form")
		.getByRole("button", { name: `Retirer ${directory}/second`, exact: true });
	await confirmRemoval(() => entryRemoval.click(), `${directory}/second`, false);
	await expect(entryRemoval).toBeVisible();
	await confirmRemoval(() => entryRemoval.click(), `${directory}/second`, true);
	await expect(entryRemoval).toHaveCount(0);
	// The accepted edit stays a draft until saved; cancelling the editor preserves the saved space.
	await page.locator("form").getByRole("button", { name: "Annuler", exact: true }).click();
	expect(fileSpaces[0].roots.length).toBe(2);
	await page.getByRole("button", { name: "Outils QA", exact: true }).click();
	const browsers = page.locator("[data-file-browser]");
	await browsers.nth(0).getByTestId("file-sample.ts").dblclick();
	await browsers.nth(1).getByTestId("file-sample.ts").dblclick();
	await expect(page.getByRole("tab", { name: "sample.ts", exact: true })).toHaveCount(2);
	// Files in separately registered folders can be compared without a Git repository.
	const rightSpaceTab = page.getByRole("tab", { name: "sample.ts", exact: true }).last();
	const neighboringPath = await rightSpaceTab.evaluate((tab) =>
		tab
			.closest(".file-tab")
			?.previousElementSibling?.querySelector('[role="tab"]')
			?.getAttribute("data-hint"),
	);
	expect(neighboringPath).toBeTruthy();
	await rightSpaceTab.click({ button: "right" });
	await page.getByTestId("compare-file-left").click();
	await expect(fileComparison.getByTestId("comparison-left-file")).toHaveAttribute(
		"title",
		neighboringPath ?? "",
	);
	await expect(fileComparison.getByTestId("comparison-right-file")).toHaveAttribute(
		"title",
		`${directory}/second/sample.ts`,
	);
	await expect(fileComparison.getByRole("button", { name: "Différence suivante" })).toBeEnabled();
	await fileComparison.getByRole("button", { name: "Fermer la comparaison" }).click();
	// Identically named tabs in a File Space must keep their own root when annotated.
	const firstSpaceTab = page.getByRole("tab", { name: "sample.ts", exact: true }).first();
	const referencedPath = await firstSpaceTab.getAttribute("data-hint");
	await firstSpaceTab.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Ajouter au contexte", exact: true }).click();
	await page.getByTestId("context-message").fill("File Space reference");
	await page.getByTestId("context-message").press("Enter");
	await expect.poll(() => collectionDraft?.items.length).toBe(3);
	const spaceReference = collectionDraft!.items[2];
	expect(spaceReference.kind === "text" && spaceReference.context.path).toBe(referencedPath);
	await page.getByTestId("collection-indicator").click();
	await page
		.getByTestId("collection-panel")
		.getByRole("button", { name: "Supprimer 3", exact: true })
		.click();
	await expect.poll(() => collectionDraft?.items.length).toBe(2);
	await page.getByTestId("collection-panel").getByRole("button", { name: "Fermer", exact: true }).click();
	await browsers.nth(1).getByTestId("file-sample.ts").focus();
	await page.keyboard.press("Control+g");
	await expect(page.getByTestId("file-search-panel")).toBeVisible();
	await page.keyboard.press("Escape");
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "file-space.png") });

	// Real layout and navigation: scoped gallery, multiword filter, lightbox and explicit file access.
	await browsers.nth(1).getByRole("button", { name: "Images de ce dossier", exact: true }).click();
	await expect(page.locator(".image-library")).toBeVisible();
	await expect
		.poll(() => page.locator(".image-library").evaluate((node) => node.getBoundingClientRect().height))
		.toBeGreaterThan(150);
	await expect(page.locator(".library-thumbnail img").first()).toBeVisible();
	const librarySort = page.locator('.image-library select[aria-label="Trier par"]');
	await librarySort.selectOption("added");
	await expect.poll(() => filePreferences[`${directory}/second`]?.sort).toBe("added");
	await expect(page.locator(".library-image").first()).toHaveAttribute("aria-label", "preview-second.png");
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "image-library-sorting.png") });
	await librarySort.selectOption("added-asc");
	await expect(page.locator(".library-image").first()).toHaveAttribute("aria-label", "preview.png");
	await librarySort.selectOption("name");
	await page.getByLabel("Format d’image", { exact: true }).selectOption("png");
	await page.getByRole("searchbox", { name: "Filtrer les images…", exact: true }).fill("preview + png");
	await expect(page.locator(".library-card")).toHaveCount(2);
	const libraryFilter = page.getByRole("searchbox", { name: "Filtrer les images…", exact: true });
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "image-library.png") });
	await page.locator(".image-library .search-clear").click();
	await expect(libraryFilter).toHaveValue("");
	await expect(libraryFilter).toBeFocused();
	await libraryFilter.fill("absent");
	await libraryFilter.press("Escape");
	await expect(libraryFilter).toHaveValue("");
	await expect(libraryFilter).toBeFocused();
	await libraryFilter.fill("preview + png");
	const libraryTile = page.locator(".library-image").first();
	const libraryPath = (await libraryTile.getAttribute("aria-label"))!;
	const nextLibraryPath = (await page.locator(".library-image").nth(1).getAttribute("aria-label"))!;
	await libraryTile.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Afficher dans Finder", exact: true }).click();
	await expect
		.poll(() => finderRequests.at(-1))
		.toEqual({ project: `${directory}/second`, path: libraryPath });
	await expect(page.locator(".image-library")).toBeVisible();
	await expect(libraryTile).toBeFocused();
	await libraryTile.press("Shift+F10");
	await expect(page.getByRole("menu", { name: "Actions du fichier", exact: true })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(libraryTile).toBeFocused();
	await libraryTile.click();
	const lightbox = page.getByRole("dialog", { name: "Prévisualisation des images", exact: true });
	await expect(lightbox).toBeVisible();
	await expect(page.locator(".workspace-reader")).toBeHidden();
	await expect(lightbox.locator("img")).toHaveAttribute("alt", libraryPath);
	const creation = lightbox.getByTestId("image-file-date-created");
	const fitImage = lightbox.getByTestId("image-fit");
	await expect(fitImage).toHaveAttribute("aria-pressed", "true");
	await fitImage.click();
	await expect(fitImage).toHaveAttribute("aria-pressed", "false");
	await fitImage.click();
	await expect(fitImage).toHaveAttribute("aria-pressed", "true");
	const modification = lightbox.getByTestId("image-file-date-modified");
	const expectImageDates = async (path: string) => {
		const unavailable = path === "preview-second.png";
		await expect(creation).toContainText("Création");
		if (unavailable) {
			await expect(creation).toHaveText("Création non renseignée");
			await expect(creation.locator("time")).toHaveCount(0);
		} else {
			await expect(creation.locator("time")).toHaveAttribute(
				"datetime",
				new Date(previewCreated).toISOString(),
			);
		}
		await expect(modification.locator("time")).toHaveAttribute(
			"datetime",
			new Date(unavailable ? secondPreviewModified : previewModified).toISOString(),
		);
	};
	await expectImageDates(libraryPath);
	await page.setViewportSize({ width: 880, height: 650 });
	await expect(creation).toBeInViewport();
	await expect(modification).toBeInViewport();
	expect(
		await lightbox.getByTestId("image-facts").evaluate((facts) => facts.scrollWidth <= facts.clientWidth),
	).toBe(true);
	if (process.env.BOA_QA_OUTPUT)
		await lightbox.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "image-file-details.png") });
	await page.setViewportSize({ width: 1440, height: 940 });
	await expect
		.poll(() => lightbox.locator(".image-viewport").evaluate((node) => node.getBoundingClientRect().height))
		.toBeGreaterThan(150);
	await lightbox.getByRole("button", { name: "Plein écran", exact: true }).click();
	await expect
		.poll(() => lightbox.evaluate((node) => Math.round(node.getBoundingClientRect().width)))
		.toBe(1440);
	await lightbox.getByRole("button", { name: "Taille réelle (100 %)", exact: true }).click();
	await lightbox.getByRole("button", { name: "Agrandir l’image", exact: true }).click();
	await expect(lightbox.locator("img")).toHaveCSS("width", "40px");
	// Horizontal navigation leaves vertical scrolling available on a zoomed image.
	await page.setViewportSize({ width: 1440, height: 500 });
	await lightbox.getByRole("slider", { name: "Niveau de zoom", exact: true }).evaluate((node) => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, "1600");
		node.dispatchEvent(new Event("input", { bubbles: true }));
	});
	await expect
		.poll(() => lightbox.locator(".image-viewport").evaluate((node) => node.scrollHeight > node.clientHeight))
		.toBe(true);
	await lightbox.locator(".image-viewport").hover();
	await page.mouse.wheel(0, 80);
	await expect
		.poll(() => lightbox.locator(".image-viewport").evaluate((node) => node.scrollTop))
		.toBeGreaterThan(0);
	await expect(lightbox.locator("img")).toHaveAttribute("alt", libraryPath);
	await page.mouse.wheel(1, 0);
	await expect(lightbox.locator("img")).toHaveAttribute("alt", nextLibraryPath);
	// Wait for the documented fixed navigation interval, rather than a quiet-period debounce.
	await page.waitForTimeout(210);
	await lightbox
		.locator(".image-viewport")
		.evaluate((viewport) =>
			viewport.dispatchEvent(new WheelEvent("wheel", { deltaX: -1, bubbles: true, cancelable: true })),
		);
	await expect(lightbox.locator("img")).toHaveAttribute("alt", libraryPath);
	await page.setViewportSize({ width: 1440, height: 940 });
	await lightbox.getByRole("button", { name: "Taille réelle (100 %)", exact: true }).click();
	await lightbox.getByRole("button", { name: "Agrandir l’image", exact: true }).click();
	await lightbox.evaluate((dialog) => {
		const first = dialog.querySelector("img")!;
		const ratio = first.getBoundingClientRect().width / first.naturalWidth;
		const violations: string[] = [];
		const sources = new Set<string>();
		let frame = 0;
		const sample = () => {
			const image = dialog.querySelector("img");
			if (image && getComputedStyle(image).visibility === "visible" && image.naturalWidth) {
				sources.add(image.src);
				if (Math.abs(image.getBoundingClientRect().width - image.naturalWidth * ratio) > 0.5)
					violations.push(image.style.width);
			}
			frame = requestAnimationFrame(sample);
		};
		sample();
		Reflect.set(window, "boaScaleFrames", { violations, sources, stop: () => cancelAnimationFrame(frame) });
	});
	await page.keyboard.press("ArrowRight");
	await expect(lightbox.locator("img")).toHaveAttribute("alt", nextLibraryPath);
	await expectImageDates(nextLibraryPath);
	await expect(lightbox).toHaveClass(/fullscreen/);
	await expect(lightbox.locator("img")).toHaveCSS("width", "40px");
	await page.evaluate(
		() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
	);
	await page.keyboard.press("PageUp");
	await expect(lightbox.locator("img")).toHaveAttribute("alt", libraryPath);
	await expect(lightbox.locator("img")).toHaveCSS("width", "40px");
	await expect(lightbox.getByTestId("image-facts")).toContainText("32 × 32 px · 100 o");
	await expectImageDates(libraryPath);
	const frames = await page.evaluate(async () => {
		await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
		const frames = Reflect.get(window, "boaScaleFrames");
		frames.stop();
		return { violations: frames.violations, sources: frames.sources.size };
	});
	expect(frames.violations).toEqual([]);
	expect(frames.sources).toBeGreaterThan(1);
	await lightbox.getByTestId("library-image-actions").press("ArrowDown");
	const imageMenu = lightbox.getByRole("menu", { name: "Actions sur l’image", exact: true });
	await expect(imageMenu).toBeVisible();
	await expect(imageMenu.getByRole("menuitem").first()).toBeFocused();
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "library-image-actions.png") });
	await page.keyboard.press("Escape");
	await expect(lightbox.getByTestId("library-image-actions")).toBeFocused();
	await expect(imageMenu).toHaveCount(0);
	await lightbox.getByTestId("library-image-actions").click();
	await imageMenu.getByRole("menuitem", { name: "Copier le chemin complet", exact: true }).click();
	await expect.poll(() => clipboard).toBe(`${directory}/second/${libraryPath}`);
	await lightbox.locator(".image-viewport").click({ button: "right" });
	await expect(lightbox.getByRole("menuitem", { name: "Afficher dans Finder", exact: true })).toBeVisible();
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "library-finder-menu.png") });
	await lightbox.getByRole("menuitem", { name: "Afficher dans Finder", exact: true }).click();
	await expect
		.poll(() => finderRequests.at(-1))
		.toEqual({ project: `${directory}/second`, path: libraryPath });
	await expect(lightbox).toBeVisible();
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "image-scale.png") });
	await lightbox.getByLabel("Fond de l’image", { exact: true }).selectOption("checkerboard");
	await expect(lightbox.locator(".image-canvas")).toHaveCSS("background-image", /conic-gradient/);
	await lightbox.getByRole("slider", { name: "Niveau de zoom", exact: true }).evaluate((node) => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, "800");
		node.dispatchEvent(new Event("input", { bubbles: true }));
	});
	await lightbox.getByRole("button", { name: "Grille de pixels", exact: true }).click();
	await expect(lightbox.locator(".image-pixel-grid")).toHaveCSS("background-size", "8px 8px, 8px 8px");
	await lightbox.getByRole("button", { name: "Pipette · copier une couleur", exact: true }).click();
	await lightbox.locator(".image-pixel-surface img").click({ position: { x: 128, y: 128 } });
	await expect.poll(() => clipboard).toMatch(/^#[0-9A-F]{6}([0-9A-F]{2})?$/);
	await expect(lightbox.locator(".image-sample")).toContainText("Couleur copiée");
	await lightbox.getByRole("button", { name: "Comparer deux images", exact: true }).click();
	const comparison = page.getByRole("dialog", { name: "Comparer deux images", exact: true });
	await expect(comparison).toBeVisible();
	await comparison.getByRole("button", { name: "Choisir une deuxième image", exact: true }).click();
	await expect
		.poll(() => comparisonRequests.at(-1))
		.toEqual({ project: `${directory}/second`, directory: "" });
	await expect(comparison.locator(".image-comparison-canvas img")).toHaveCount(2);
	await comparison.getByRole("button", { name: "Superposition", exact: true }).click();
	await comparison.getByRole("slider", { name: "Part visible de la deuxième image", exact: true }).focus();
	await page.keyboard.press("Home");
	await page.keyboard.press("ArrowRight");
	await expect(comparison.locator(".image-comparison-overlay")).toHaveCSS("clip-path", /99%/);
	await expect(lightbox.locator(".image-pixel-surface img")).toHaveAttribute("alt", libraryPath);
	await page.keyboard.press("Escape");
	await expect(comparison).toHaveCount(0);
	await expect(lightbox).toBeVisible();
	// Selecting annotation must replace the sampler without changing the clipboard.
	const pipette = lightbox.getByRole("button", { name: "Pipette · copier une couleur", exact: true });
	await pipette.click();
	await expect(pipette).toHaveAttribute("aria-pressed", "true");
	await lightbox.getByTestId("image-annotate").click();
	await expect(pipette).toHaveAttribute("aria-pressed", "false");
	const sampledClipboard = clipboard;
	// Annotate distinct images, retain normalized positions through zoom/navigation, then export once.
	const annotateAt = async (x: number, y: number, message: string) => {
		const img = lightbox.locator(".image-pixel-surface img");
		const bounds = await img.boundingBox();
		if (!bounds) throw new Error("Annotation source missing");
		await img.click({ position: { x: bounds.width * x, y: bounds.height * y } });
		await lightbox.getByTestId("image-context-message").fill(message);
		await expect(lightbox.getByTestId("image-context-add")).toBeEnabled();
		await lightbox.getByTestId("image-context-add").click();
		await expect(lightbox.getByTestId("image-context-form")).toHaveCount(0);
	};
	await annotateAt(0.25, 0.75, "Move the primary control");
	expect(clipboard).toBe(sampledClipboard);
	await expect(lightbox.locator(".image-context-marker")).toHaveCSS("background-color", "rgb(51, 156, 255)");
	const firstPin = lightbox.getByRole("button", { name: "Annotation 1", exact: true });
	await firstPin.hover();
	await expect(lightbox.getByRole("tooltip")).toHaveText("Move the primary control");
	await expect(firstPin).not.toHaveAttribute("title");
	const dragPinTo = async (x: number, y: number) => {
		const pin = await firstPin.boundingBox();
		const image = await lightbox.locator(".image-pixel-surface img").boundingBox();
		if (!pin || !image) throw new Error("Missing drag surface");
		await page.mouse.move(pin.x + pin.width / 2, pin.y + pin.height / 2);
		await page.mouse.down();
		await page.mouse.move(image.x + image.width * x, image.y + image.height * y, { steps: 4 });
		await page.mouse.up();
	};
	await dragPinTo(0.5, 0.5);
	await expect
		.poll(() => {
			const image = collectionDraft?.items.find((item) => item.kind === "image");
			return image?.kind === "image" ? image.annotations[0].point : null;
		})
		.toEqual({ x: 0.5, y: 0.5 });
	await dragPinTo(0.25, 0.75);
	await expect
		.poll(() => {
			const image = collectionDraft?.items.find((item) => item.kind === "image");
			return image?.kind === "image" ? image.annotations[0].point : null;
		})
		.toEqual({ x: 0.25, y: 0.75 });
	await lightbox.getByRole("button", { name: "Taille réelle (100 %)", exact: true }).click();
	await annotateAt(0.625, 0.25, "Increase this spacing");
	await lightbox.getByRole("button", { name: "Annotation 2", exact: true }).click();
	await expect(lightbox.getByTestId("image-context-message")).toHaveValue("Increase this spacing");
	await expect(lightbox.getByTestId("image-context-form").locator("input[type=number]")).toHaveCount(0);
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "image-annotation-pill.png") });
	await lightbox.getByTestId("image-context-add").click();
	await expect(lightbox.locator(".image-viewport")).toBeFocused();
	await expect(lightbox.locator(".image-context-marker")).toHaveCount(2);
	await lightbox.getByRole("button", { name: "Image suivante", exact: true }).click();
	await expect(lightbox.getByTestId("image-annotate")).toHaveAttribute("aria-pressed", "true");
	await annotateAt(0.75, 0.5, "Change the second image");
	await expect.poll(() => collectionDraft?.items.length).toBe(4);
	const collectedImages = collectionDraft!.items.filter((item) => item.kind === "image");
	expect(collectedImages).toHaveLength(2);
	expect(collectedImages[0].path).toBe(libraryPath);
	expect(collectedImages[1].path).toBe(nextLibraryPath);
	expect(collectedImages[0].annotations.map((a) => a.point)).toEqual([
		{ x: 0.25, y: 0.75 },
		{ x: 0.625, y: 0.25 },
	]);
	await lightbox.getByRole("button", { name: /Relire le contexte/ }).click();
	const collectionPanel = page.getByTestId("collection-panel");
	await expect(collectionPanel.getByTestId("collection-item")).toHaveCount(4);
	await collectionPanel.getByTestId("collection-clear").click();
	await expect(collectionPanel.getByText("Vider ce contexte ?", { exact: true })).toBeVisible();
	await expect(collectionPanel.getByTestId("collection-clear-cancel")).toHaveCSS("border-top-style", "solid");
	await expect(collectionPanel.getByTestId("collection-clear-confirm")).toHaveCSS(
		"border-top-style",
		"solid",
	);
	if (process.env.BOA_QA_OUTPUT)
		await collectionPanel
			.locator(".collection-footer")
			.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "context-clear-buttons.png") });
	await collectionPanel.getByTestId("collection-clear-cancel").click();
	await expect(collectionPanel.getByTestId("collection-item")).toHaveCount(4);
	await collectionPanel.getByTestId("collection-copy").click();
	expect(clipboard).toContain("lecture claire");
	expect(clipboard).toContain("oldFunction");
	expect(clipboard).toContain("Avant");
	expect(clipboard).toContain("Move the primary control");
	expect(clipboard).toContain("Change the second image");
	expect(clipboard).toContain("Review files and image annotations together");
	await expect(collectionPanel.getByTestId("collection-item")).toHaveCount(0);
	await collectionPanel.getByRole("button", { name: "Restaurer", exact: true }).click();
	await expect.poll(() => collectionDraft?.items.length).toBe(4);
	cancelCollectionExport = true;
	await collectionPanel.getByTestId("collection-export").click();
	await expect(collectionPanel.getByTestId("collection-export")).toBeEnabled();
	expect(collectionExport).toBeNull();
	cancelCollectionExport = false;
	await collectionPanel.getByTestId("collection-export").click();
	await expect(collectionPanel.getByTestId("collection-notice")).toContainText(directory);
	const exportedCollection = collectionExport as unknown as NonNullable<typeof collectionExport>;
	expect(exportedCollection.images).toHaveLength(2);
	expect(readFileSync(join(directory, "collection-context.md"), "utf8")).toBe(clipboard);
	for (const exported of exportedCollection.images) {
		expect(exportedCollection.prompt).toContain(`](${exported.name})`);
		const png = readFileSync(join(directory, exported.name));
		expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
		const source = collectedImages[exportedCollection.images.indexOf(exported)];
		expect(png.readUInt32BE(16)).toBe(source.width);
		expect(png.readUInt32BE(20)).toBe(source.height);
		expect(exported.dataUrl).not.toBe(source.dataUrl);
	}
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "context-collection.png") });
	if (process.env.BOA_QA_OUTPUT) {
		await collectionPanel.getByTestId("collection-item").nth(2).scrollIntoViewIfNeeded();
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "context-collection-images.png") });
	}
	await collectionPanel.getByRole("button", { name: "Supprimer l’annotation 2", exact: true }).click();
	await expect
		.poll(() => {
			const item = collectionDraft?.items[2];
			return item?.kind === "image" ? item.annotations.length : 0;
		})
		.toBe(1);
	await collectionPanel.getByRole("button", { name: "Supprimer 2", exact: true }).click();
	await expect.poll(() => collectionDraft?.items.length).toBe(3);
	await collectionPanel
		.getByTestId("collection-item")
		.first()
		.getByRole("textbox")
		.fill("Edited collection comment");
	await expect
		.poll(() => {
			const item = collectionDraft?.items[0];
			return item?.kind === "text" ? item.message : "";
		})
		.toBe("Edited collection comment");
	await collectionPanel.getByRole("button", { name: "Fermer", exact: true }).click();
	await lightbox.getByRole("button", { name: "Image précédente", exact: true }).click();
	await expect(lightbox.locator(".image-context-marker")).toHaveCount(1);
	await lightbox.getByTestId("image-annotate").click();
	await lightbox.getByRole("button", { name: "Image suivante", exact: true }).focus();
	await expect(lightbox.getByRole("tooltip")).toHaveText("Image suivante · → Page ↓");
	await page.keyboard.press("Escape");
	await expect(lightbox).toHaveCount(0);
	await expect(page.locator(".image-library")).toBeVisible();
	await expect(page.getByRole("searchbox", { name: "Filtrer les images…", exact: true })).toHaveValue(
		"preview + png",
	);
	await page.getByTestId("settings-nav").click();
	await page.getByTestId("image-wheel-axis").selectOption("tabs");

	if (process.env.BOA_QA_OUTPUT)
		await page
			.getByTestId("image-wheel-settings")
			.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "image-tab-navigation.png") });
	await navigateHistory("back");
	await page.locator(".library-image").first().click();
	await expect(lightbox.locator("img")).toHaveAttribute("alt", libraryPath);
	await expect(lightbox.getByRole("button", { name: "Image suivante", exact: true })).toBeEnabled();
	await page.keyboard.press("Control+Tab");
	await expect(lightbox.locator("img")).toHaveAttribute("alt", nextLibraryPath);
	await page.waitForTimeout(210);
	await page.keyboard.press("Control+Shift+Tab");
	await expect(lightbox.locator("img")).toHaveAttribute("alt", libraryPath);
	await lightbox.getByTestId("image-annotate").click();
	await lightbox.getByRole("button", { name: "Annotation 1", exact: true }).click();
	await lightbox.getByTestId("image-context-message").focus();
	await page.keyboard.press("Control+Tab");
	await expect(lightbox.getByTestId("image-context-form")).toBeVisible();
	await expect(lightbox.locator("img")).toHaveAttribute("alt", libraryPath);
	await page.keyboard.press("Escape");
	await lightbox.getByTestId("image-annotate").click();
	await lightbox.getByTestId("library-image-actions").click();
	await lightbox.getByRole("menuitem", { name: "Ouvrir dans Fichiers", exact: true }).click();
	await expect(page.locator(".workspace-reader")).toBeVisible();
	await browsers.nth(1).getByTestId("file-preview.png").click({ button: "right" });
	await page.getByRole("menuitem", { name: "Plein écran", exact: true }).click();
	const fullscreenImage = page.getByRole("dialog", { name: "preview.png", exact: true });
	await expect(fullscreenImage).toBeVisible();
	const fullscreenCreation = fullscreenImage.getByTestId("image-file-date-created");
	await expect(fullscreenCreation.locator("time")).toHaveAttribute(
		"datetime",
		new Date(previewCreated).toISOString(),
	);
	await page.evaluate(async () => (await import("/src/i18n.ts")).setInterfaceLanguage("en"));
	await expect(fullscreenCreation).toContainText("Created");
	await expect(fullscreenImage.getByTestId("image-file-date-modified")).toContainText("Modified");
	await page.evaluate(async () => (await import("/src/i18n.ts")).setInterfaceLanguage("fr"));
	await fullscreenImage.getByRole("button", { name: "Taille réelle (100 %)", exact: true }).click();
	await fullscreenImage.getByRole("button", { name: "Agrandir l’image", exact: true }).click();
	await expect(fullscreenImage.locator("img")).toHaveCSS("width", "40px");
	// Refresh a changed timestamp with the same image bytes while the expanded view stays open.
	previewModified += 3_600_000;
	await page.evaluate(
		(project) =>
			Reflect.get(
				window,
				"boaTestFilesystemChanged",
			)({ discovery: false, settings: false, projects: [project] }),
		`${directory}/second`,
	);
	await expect(fullscreenImage.getByTestId("image-file-date-modified").locator("time")).toHaveAttribute(
		"datetime",
		new Date(previewModified).toISOString(),
	);
	await expect(fullscreenImage.locator("img")).toHaveCSS("width", "40px");
	await page.keyboard.press("Escape");
	await expect(fullscreenImage).toHaveCount(0);
	await page.getByRole("button", { name: "Bibliothèque", exact: true }).click();
	await page
		.getByRole("button", { name: "Retrouver dans l’arborescence : preview.png", exact: true })
		.click();
	await expect(browsers.nth(1).getByTestId("file-preview.png")).toBeFocused();
	await page.getByTestId("toggle-file-tree").focus();
	await expect(browsers.nth(1).getByTestId("file-preview.png")).toHaveClass(/selected/);
	await expect(browsers.nth(1).getByTestId("file-preview.png")).toHaveCSS(
		"background-color",
		"rgb(48, 62, 96)",
	);

	const imageRow = browsers.nth(1).getByTestId("file-preview.png");
	await imageRow.click({ button: "right" });
	await expect(page.getByRole("menu", { name: "Actions du fichier" })).toBeVisible();
	await page.getByRole("menuitem", { name: "Afficher dans Finder", exact: true }).click();
	await expect
		.poll(() => finderRequests.at(-1))
		.toEqual({ project: `${directory}/second`, path: "preview.png" });
	await imageRow.focus();
	await page.keyboard.press("Shift+F10");
	await page.getByRole("menuitem", { name: "Copier le nom", exact: true }).click();
	await expect.poll(() => clipboard).toBe("preview.png");
	await expect(imageRow).toHaveClass(/selected/);
	await imageRow.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Comparer deux images", exact: true }).click();
	await expect(comparison).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(comparison).toHaveCount(0);

	await imageRow.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Ajouter à un espace de fichiers…", exact: true }).click();
	const addSpace = page.getByRole("dialog", { name: "Ajouter à un espace de fichiers…", exact: true });
	await expect(addSpace.getByLabel("Nom", { exact: true })).toHaveValue("preview.png");
	await expect(addSpace.getByLabel("Chemin de l’élément", { exact: true })).toHaveValue(
		`${directory}/second/preview.png`,
	);
	await addSpace.getByRole("button", { name: "Créer un espace…", exact: true }).click();
	await expect(addSpace).toHaveCount(0);
	await expect
		.poll(() => fileSpaces.find((s) => s.name === "preview.png")?.files)
		.toEqual([`${directory}/second/preview.png`]);
	await imageRow.click({ button: "right" });
	await page.getByRole("menuitem", { name: "Ajouter à un espace de fichiers…", exact: true }).click();
	await addSpace
		.getByLabel("Espace de fichiers", { exact: true })
		.selectOption(fileSpaces.find((s) => s.name === "preview.png")!.id);
	await expect(addSpace.getByRole("status")).toHaveText("Déjà ajouté à cet espace");
	await expect(addSpace.getByRole("button", { name: "Ajouter", exact: true })).toBeDisabled();
	await addSpace.getByRole("button", { name: "Annuler", exact: true }).click();
	await page.locator(".navigation").getByRole("button", { name: "preview.png", exact: true }).click();
	const isolated = page.getByTestId("file-space-view");
	await expect(isolated.locator(".tree-row")).toHaveCount(1);
	await isolated.getByTestId("file-preview.png").click();
	await expect(isolated.locator(".file-asset-preview img")).toBeVisible();

	const removeIsolated = page
		.locator(".navigation")
		.getByRole("button", { name: "Retirer preview.png", exact: true });
	rejectNextConfirmation = true;
	await removeIsolated.click();
	await expect(page.getByTestId("app-notice")).toContainText("Confirmation unavailable");
	expect(fileSpaces.some((s) => s.name === "preview.png")).toBe(true);
	await page.getByTestId("dismiss-notice").click();
	await confirmRemoval(() => removeIsolated.click(), "preview.png", false);
	await expect(isolated).toBeVisible();
	expect(fileSpaces.some((s) => s.name === "preview.png")).toBe(true);
	await confirmRemoval(() => removeIsolated.click(), "preview.png", true);
	await expect.poll(() => fileSpaces.some((s) => s.name === "preview.png")).toBe(false);
	await expect(page.getByTestId("file-space-view")).toHaveCount(0);
	await expect(
		page.locator(".navigation").getByRole("button", { name: "Outils QA", exact: true }),
	).toBeVisible();

	// Exercise real Monaco keyboard navigation and guided display receipts, with only IPC mocked.
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("open-project-BOA QA").click();
	await page.getByTestId("layout-files").click();
	await page.getByTestId("file-sample.ts").dblclick();
	await expect(page.getByTestId("read-only-toggle")).toHaveAttribute("aria-pressed", "false");
	const readerInput = page.locator('.code-viewer .monaco-editor [role="textbox"]').first();
	const source = savedContent ?? after;
	await readerInput.focus();
	await page.keyboard.type("AMOUNT");
	await expect(page.getByTestId("reader-query")).toHaveValue("AMOUNT");
	await expect(page.locator(".reader-navigation")).toContainText(
		`/ ${source.match(/amount/gi)?.length ?? 0}`,
	);
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("reader-query")).toHaveCount(0);
	const line = source.split("\n").findIndex((value) => value.includes("newFunction")) + 1;
	const lastLine = source.split("\n").length;
	await readerInput.focus();
	await page.keyboard.type(String(line));
	await expect(page.getByTestId("reader-query")).toHaveValue(String(line));
	await expect(page.getByTestId("reader-position")).toHaveText(`Ln ${line}`);
	await page.getByTestId("reader-query").fill(String(lastLine + 50));
	await expect(page.getByTestId("reader-query")).toHaveAttribute("aria-invalid", "true");
	await expect(page.getByTestId("reader-position")).toHaveText(`Ln ${line}`);
	await page.keyboard.press("Escape");
	await page.keyboard.type(` ${line}`);
	await expect(page.getByTestId("reader-query")).toHaveValue(String(line));
	await expect(page.locator(".reader-navigation button").filter({ hasText: "Texte" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.keyboard.press("Escape");
	await readerInput.press("Control+l");
	await page.getByTestId("reader-query").fill(String(lastLine));
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("reader-position")).toHaveText(`Ln ${lastLine}`);
	const view: ContextView = {
		id: crypto.randomUUID(),
		project: directory,
		title: "Follow the calculation",
		description: "A test walkthrough",
		kind: "walkthrough",
		revision: 1,
		updatedAt: Date.now(),
		steps: [
			{
				id: "input",
				title: "Input value",
				description: "The input to the calculation.",
				passages: [
					{
						id: "value",
						path: "sample.ts",
						startLine: line,
						endLine: line,
						text: source.split("\n")[line - 1],
					},
				],
			},
			{
				id: "result",
				title: "Returned result",
				description: "The returned expression.",
				passages: [
					{
						id: "return",
						path: "sample.ts",
						startLine: line + 1,
						endLine: line + 1,
						text: source.split("\n")[line],
					},
				],
			},
		],
	};
	contextViews = [view];
	await page.evaluate(() => Reflect.get(window, "boaTestEmit")("boa:contexts-changed", null));
	await page.getByTestId("toggle-context-views").click();
	await page
		.getByTestId("context-sidebar")
		.getByRole("button", { name: /Follow the calculation/ })
		.click();
	await page.getByTestId("context-step").first().click();
	await expect(page.getByTestId("context-explanation")).toContainText("Input value");
	await expect.poll(() => [...readerReceipts.values()].at(-1)?.status).toBe("displayed");
	await page.getByTestId("context-explanation").getByRole("button", { name: "Suivant", exact: true }).click();
	await expect(page.getByTestId("context-explanation")).toContainText("Returned result");
	await expect.poll(() => [...readerReceipts.values()].at(-1)?.status).toBe("displayed");
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "guided-reading.png") });
	await page
		.getByTestId("context-explanation")
		.getByRole("button", { name: "Revenir à ma lecture", exact: true })
		.click();
	await expect(page.getByTestId("context-explanation")).toHaveCount(0);
	await expect(page.getByTestId("reader-position")).toHaveText(`Ln ${lastLine}`);
	await page.getByTestId("read-only-toggle").click();
	await expect(readerInput).toBeEditable();
	await readerInput.focus();
	await page.keyboard.type("x");
	await expect(page.getByTestId("edit-dirty")).toBeVisible();
	await expect(page.getByTestId("reader-navigation")).toHaveCount(0);
	await readerInput.press("Control+f");
	await expect(page.getByTestId("reader-query")).toBeVisible();
	await page.keyboard.press("Escape");
	await page.getByTestId("context-step").first().click();
	await expect.poll(() => [...readerReceipts.values()].at(-1)?.status).toBe("paused");
	await expect(page.getByTestId("edit-dirty")).toBeVisible();
	await page.getByTestId("edit-cancel").click();
	await page.getByTestId("edit-discard").click();
	view.steps[0].passages[0].text = "A passage removed from this source";
	view.revision++;
	await page.evaluate(() => Reflect.get(window, "boaTestEmit")("boa:contexts-changed", null));
	await page.getByTestId("context-step").first().click();
	await expect.poll(() => [...readerReceipts.values()].at(-1)?.status).toBe("needs-review");
	await page
		.getByTestId("context-explanation")
		.getByRole("button", { name: "Revenir à ma lecture", exact: true })
		.click();
	page.once("dialog", (dialog) => void dialog.accept("A retained passage"));
	await page.getByTestId("create-bookmark").click();
	await expect.poll(() => contextViews.find((v) => v.id === "bookmarks")?.steps.length).toBe(1);
	await expect(page.getByTestId("context-sidebar")).toContainText("A retained passage");
	// A guided passage must also return to the scrolled rendered document, not just Monaco.
	await page.locator(".context-sidebar-tabs").getByRole("button", { name: "Fichiers", exact: true }).click();
	await page.getByTestId("file-README.md").first().click();
	await expect(page.getByTestId("markdown-preview")).toBeVisible();
	const markdownScroll = await page.getByTestId("markdown-preview").evaluate((element) => {
		element.scrollTop = Math.floor((element.scrollHeight - element.clientHeight) / 2);
		return element.scrollTop;
	});
	view.steps[0].passages[0].text = source.split("\n")[line - 1];
	await page.evaluate(
		async ({ project, id, stepId }) => {
			const module = await import("/src/context-api.ts");
			await module.contextApi.open(project, id, stepId);
		},
		{ project: directory, id: view.id, stepId: view.steps[0].id },
	);
	await expect(page.getByTestId("context-explanation")).toBeVisible();
	await page
		.getByTestId("context-explanation")
		.getByRole("button", { name: "Revenir à ma lecture", exact: true })
		.click();
	await expect(page.getByTestId("markdown-preview")).toBeVisible();
	await expect
		.poll(() => page.getByTestId("markdown-preview").evaluate((element) => element.scrollTop))
		.toBeCloseTo(markdownScroll, 0);
	// Run fake time last: Playwright's Performance mock lacks User Timing entries used by Monaco.
	await page.getByTestId("dashboard-nav").click();
	await page.reload();
	await page.getByTestId("collection-indicator").click();
	await expect(page.getByTestId("collection-item")).toHaveCount(3);
	await expect(page.getByTestId("collection-instruction")).toHaveValue(
		"Review files and image annotations together",
	);
	await expect(page.getByTestId("collection-item").first().getByRole("textbox")).toHaveValue(
		"Edited collection comment",
	);
	await page.getByTestId("collection-copy").click();
	expect(clipboard).toContain("Edited collection comment");
	expect(clipboard).not.toContain("Increase this spacing");
	await page.setViewportSize({ width: 820, height: 700 });
	await expect(page.getByTestId("collection-copy")).toBeInViewport();
	await expect(page.getByTestId("collection-export")).toBeInViewport();
	expect(
		await page
			.getByTestId("collection-panel")
			.evaluate((element) => element.scrollWidth <= element.clientWidth),
	).toBe(true);
	await page.setViewportSize({ width: 1440, height: 940 });
	await page.getByTestId("collection-panel").getByRole("button", { name: "Fermer", exact: true }).click();
	await page.getByTestId("settings-nav").click();
	await expect(page.getByTestId("image-wheel-axis")).toHaveValue("tabs");
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("project-card-BOA QA").click();
	await page.evaluate(
		(project) =>
			window.dispatchEvent(
				new CustomEvent("boa:open-file", { detail: { project, path: "folder-links.md" } }),
			),
		directory,
	);
	for (const name of ["Captures", "Dossier sans suffixe"]) {
		await page.getByTestId("markdown-preview").getByRole("link", { name, exact: true }).click();
		await expect(page.getByTestId("directory-captures")).toBeVisible();
		await expect(page.getByTestId("file-captures/capture.png")).toBeVisible();
		await expect(page.getByTestId("tab-captures/")).toHaveCount(0);
		await expect(page.getByTestId("tab-captures")).toHaveCount(0);
		await expect(
			page.getByTestId("markdown-preview").getByRole("heading", { name: "Folder links" }),
		).toBeVisible();
	}
	if (process.env.BOA_QA_OUTPUT)
		await page.screenshot({ path: join(process.env.BOA_QA_OUTPUT, "markdown-folder-link.png") });
	// Restore the root tree so subsequent reader contracts start in their original scope.
	await page.evaluate(
		(root) => window.dispatchEvent(new CustomEvent("boa:library-folder", { detail: { root, folder: "" } })),
		directory,
	);
	// A readable file must remain openable even when its parent exceeds the tree listing limit.
	await page.getByTestId("markdown-preview").getByRole("link", { name: "Notes hors listing" }).click();
	await expect(page.getByRole("tab", { name: "notes.md", exact: true })).toBeVisible();
	// A native drop processes all files, keeps both tabs, and bypasses paused assistant guidance.
	await page.evaluate(
		(project) =>
			Reflect.get(window, "boaTestEmit")("tauri://drag-drop", {
				paths: [`${project}/config.json`, `${project}/config.xml`],
				position: { x: 200, y: 200 },
			}),
		directory,
	);
	await expect(page.getByRole("tab", { name: "config.json", exact: true })).toBeVisible();
	await expect(page.getByRole("tab", { name: "config.xml", exact: true })).toBeVisible();
	await page.evaluate(() =>
		Reflect.get(window, "boaTestEmit")("tauri://drag-drop", {
			paths: ["/external/captures"],
			position: { x: 200, y: 200 },
		}),
	);
	await expect(page.getByTestId("file-space-view")).toBeVisible();
	await expect(page.locator(".file-tabs").getByRole("tab")).toHaveCount(0);
	await expect(page.getByTestId("directory-root")).toBeVisible();
	expect(fileSpaces.find((space) => space.roots.includes("/external/captures"))?.roots).toEqual([
		"/external/captures",
	]);
	await page.evaluate(() =>
		Reflect.get(window, "boaTestEmit")("tauri://drag-drop", {
			paths: ["/external/report.md"],
			position: { x: 200, y: 200 },
		}),
	);
	await expect(page.getByTestId("code-viewer")).toContainText("report.md");
	expect(fileSpaces.find((space) => space.files?.includes("/external/report.md"))?.files).toEqual([
		"/external/report.md",
	]);
	// Acknowledged Codex openings retain the preceding preview too.
	await page.getByTestId("dashboard-nav").click();
	await page.getByTestId("open-project-BOA QA").click();
	for (const path of ["config.json", "config.xml"]) {
		const request: ReaderOpenRequest = {
			requestId: crypto.randomUUID(),
			file: join(directory, path),
			line: 1,
			endLine: 1,
			source: "Codex",
		};
		readerReceipts.set(request.requestId, { request, status: "pending" });
		await page.evaluate((request) => Reflect.get(window, "boaTestEmit")("boa:reader-open", request), request);
		await expect.poll(() => readerReceipts.get(request.requestId)?.status).toBe("displayed");
	}
	await expect(page.getByRole("tab", { name: "config.json", exact: true })).toBeVisible();
	await expect(page.getByRole("tab", { name: "config.xml", exact: true })).toBeVisible();
	// Switch back to the external space and add another file without losing its first tab.
	const externalSpace = fileSpaces.find((space) => space.files?.includes("/external/report.md"))!;
	await page.getByRole("button", { name: externalSpace.name, exact: true }).click();
	await expect(page.getByRole("tab", { name: "report.md", exact: true })).toBeVisible();
	await page.evaluate(() =>
		Reflect.get(window, "boaTestEmit")("tauri://drag-drop", { paths: ["/external/another.md"] }),
	);
	await expect(page.getByRole("tab", { name: "report.md", exact: true })).toBeVisible();
	await expect(page.getByRole("tab", { name: "another.md", exact: true })).toBeVisible();
	// The registered file space owns this root, so external openings return there.
	const projectSpace = fileSpaces.find((space) => space.roots.includes(directory))!;
	await page.getByRole("button", { name: projectSpace.name, exact: true }).click();
	await expect(page.getByRole("tab", { name: "config.json", exact: true })).toBeVisible();
	await expect(page.getByRole("tab", { name: "config.xml", exact: true })).toBeVisible();

	await checkExternalFallback();

	await page.getByTestId("dashboard-nav").click();
	const idleSummaries = summaryCalls;
	const idleLists = projectListCalls;
	await page.clock.install();
	await page.clock.fastForward(120_000);
	expect(summaryCalls).toBe(idleSummaries);
	expect(projectListCalls).toBe(idleLists);
	await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
	await page.clock.fastForward(1_000);
	expect(summaryCalls).toBe(idleSummaries);
	expect(projectListCalls).toBe(idleLists);
	expect(errors).toEqual([]);
	console.log(
		"PASS: fichiers, Git, contexte, navigation, réglages, événements natifs, aucun polling, archives/restauration, FR/EN et langue persistée au rechargement. Transport Tauri mocké.",
	);
}
