import { useCallback, useEffect, useRef, useState } from "react";
import type { Layout, Selection } from "./models";
import type { LiveWorkspace, ReaderSession } from "./use-reader-session";
import { restoreReaderSession, restoreSelection, useWorkspaceResume, workspaceId } from "./workspace-resume";

export interface WorkspaceVisit {
	selection?: Selection | null;
	layout?: Layout;
	tool?: "git" | "sessions";
	treeVisible?: boolean;
	contextPanel?: boolean;
	contextRoot?: string;
	guidedGitExpanded?: boolean;
	folders?: Record<string, string>;
	folder?: { root: string; folder: string };
	library?: { root: string; folder: string } | null;
}
export interface AppLocation {
	view: "overview" | "project" | "space" | "settings" | "archives" | "sessions";
	root?: string;
	space?: string;
	workspace?: WorkspaceVisit;
	request?: Selection;
	readerSeed?: ReaderSession;
}
export interface HistoryRestoration {
	id: number;
	workspace: WorkspaceVisit;
	reader?: ReaderSession;
}
export function navigationVisit(selection: Selection): WorkspaceVisit {
	return selection.path.endsWith("/")
		? {
				selection: null,
				folder: { root: selection.project, folder: selection.path.slice(0, -1) },
				library: null,
				layout: "files",
			}
		: { selection, library: null, layout: "files" };
}
export type RecordVisit = (visit: WorkspaceVisit, replace?: boolean) => void;
export interface HistoryState {
	entries: AppLocation[];
	index: number;
}
const HISTORY_LIMIT = 100;
const identity = (value: AppLocation) =>
	JSON.stringify(value, (key, item) =>
		[
			"navigationId",
			"request",
			"readerSeed",
			"restorePosition",
			"markdownRestore",
			"externalOpenRequest",
		].includes(key)
			? undefined
			: item,
	);
export function visitLocation(state: HistoryState, location: AppLocation, force = false): HistoryState {
	if (!force && identity(state.entries[state.index]) === identity(location)) return state;
	const entries = [...state.entries.slice(0, state.index + 1), location].slice(-HISTORY_LIMIT);
	return { entries, index: entries.length - 1 };
}
/** Mouse and keyboard back/forward remain a separate, in-memory navigation stack. */
export function useAppHistory(
	capturePosition: (selection: Selection) => Selection | null,
	captureReader: (id: string) => LiveWorkspace | undefined,
) {
	const [state, setState] = useState<HistoryState>({ entries: [{ view: "overview" }], index: 0 });
	const current = useRef(state);
	const positions = useRef(new WeakMap<AppLocation, Selection>());
	const [restoration, setRestoration] = useState<HistoryRestoration | null>(null);
	const revision = useRef(0);
	const resumes = useWorkspaceResume(captureReader);
	const { arm, capture: captureWorkspace } = resumes;
	const capture = useCallback(() => {
		const location = current.current.entries[current.current.index];
		const selection = location.workspace?.selection;
		const captured = selection && capturePosition(selection);
		if (captured) positions.current.set(location, captured);
		captureWorkspace(location);
	}, [capturePosition, captureWorkspace]);
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const schedule = () => {
			if (timer !== undefined) return;
			timer = setTimeout(() => {
				timer = undefined;
				capture();
			}, 250);
		};
		const scroll = (event: Event) => {
			if (event.target instanceof HTMLElement && event.target.dataset.testid === "markdown-preview")
				schedule();
		};
		const hidden = () => {
			if (document.visibilityState === "hidden") capture();
		};
		window.addEventListener("scroll", scroll, true);
		window.addEventListener("boa:reader-position", schedule);
		window.addEventListener("boa:reader-session", schedule);
		window.addEventListener("pagehide", capture);
		document.addEventListener("visibilitychange", hidden);
		schedule();
		return () => {
			clearTimeout(timer);
			window.removeEventListener("scroll", scroll, true);
			window.removeEventListener("boa:reader-position", schedule);
			window.removeEventListener("boa:reader-session", schedule);
			window.removeEventListener("pagehide", capture);
			document.removeEventListener("visibilitychange", hidden);
		};
	}, [capture, state]);
	const visit = useCallback(
		(location: AppLocation, remember = false) => {
			capture();
			const selection = location.workspace?.selection;
			const request = location.request;
			if (request && selection?.project === request.project && selection.path === request.path) {
				location = {
					...location,
					workspace: {
						...location.workspace,
						selection: { ...selection, navigationId: request.navigationId },
					},
				};
			}
			const previous = current.current.entries[current.current.index];
			if (request && workspaceId(previous) === workspaceId(location))
				location = { ...location, workspace: { ...previous.workspace, ...location.workspace } };
			const folder = location.workspace?.folder;
			if (request?.path.endsWith("/") && folder)
				location = {
					...location,
					workspace: {
						...location.workspace,
						folders: { ...location.workspace?.folders, [folder.root]: folder.folder },
					},
				};
			if (remember) location = { ...location, readerSeed: arm(location) };
			let next = visitLocation(current.current, location);
			if (next === current.current) {
				if (!request || request === previous.request) return;
				next = {
					...next,
					entries: next.entries.map((entry, index) => (index === next.index ? location : entry)),
				};
			}
			current.current = next;
			setState(next);
			setRestoration(null);
		},
		[arm, capture],
	);
	const record = useCallback<RecordVisit>(
		(workspace, replace = false) => {
			const location = current.current.entries[current.current.index];
			if (!workspaceId(location)) return;
			const { folder } = workspace;
			const updated = {
				...location,
				request: undefined,
				readerSeed: undefined,
				workspace: {
					...location.workspace,
					...workspace,
					...(folder && { folders: { ...location.workspace?.folders, [folder.root]: folder.folder } }),
				},
			};
			if (replace) {
				capture();
				const position = positions.current.get(location);
				if (
					position &&
					updated.workspace.selection?.project === position.project &&
					updated.workspace.selection.path === position.path
				)
					positions.current.set(updated, position);
				const next = {
					...current.current,
					entries: current.current.entries.map((entry, index) =>
						index === current.current.index ? updated : entry,
					),
				};
				current.current = next;
				setState(next);
			} else visit(updated);
		},
		[capture, visit],
	);
	const activate = useCallback((value: HistoryState, location: AppLocation, reader?: ReaderSession) => {
		const selection = location.workspace?.selection;
		const position = positions.current.get(location);
		const restoredReader = reader && restoreReaderSession(reader);
		const workspace = {
			selection: null,
			library: null,
			...location.workspace,
			...(restoredReader
				? { selection: restoredReader.selection }
				: selection && { selection: restoreSelection(selection, position) }),
		};
		const next = {
			...value,
			entries: value.entries.map((entry, index) =>
				index === value.index ? { ...location, request: undefined, readerSeed: undefined, workspace } : entry,
			),
		};
		current.current = next;
		setState(next);
		setRestoration({ id: ++revision.current, workspace, reader: restoredReader });
	}, []);
	const go = useCallback(
		(direction: -1 | 1) => {
			const next = current.current.index + direction;
			if (next < 0 || next >= current.current.entries.length) return;
			capture();
			const value = { ...current.current, index: next };
			activate(value, value.entries[next]);
		},
		[activate, capture],
	);
	const openReading = (id: string) => {
		capture();
		const entry = resumes.open(id);
		if (!entry) return;
		activate(visitLocation(current.current, entry.location, true), entry.location, entry.reader);
	};
	return {
		location: state.entries[state.index],
		visit,
		record,
		go,
		readingVisits: resumes.entries,
		openReading,
		forgetReading: resumes.forget,
		restoration,
	};
}
