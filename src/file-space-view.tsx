import { FileCode2, Folder, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { HistoryRestoration, RecordVisit } from "./app-history";
import { CodeViewer, disposeReaderModel } from "./code-viewer";
import { useContextLabels } from "./context-labels";
import { ContextExplanation, ContextSidebar } from "./context-views";
import { requestFileOpen } from "./file-asset-preview";
import { FileBrowser } from "./file-browser";
import { FileComparisonReader, useFileComparison } from "./file-comparison";
import { useFileEditing } from "./file-editing";
import { FileWorkspace } from "./file-workspace";
import { type FileSpace, spaceEntries } from "./file-workspace-api";
import { useFileLabels } from "./file-workspace-labels";
import { useGuidedReading } from "./guided-reading";
import type { Selection } from "./models";
import { type ReaderSession, useReaderSession } from "./use-reader-session";

const key = (s: Selection) => JSON.stringify([s.project, s.path]);
export function FileSpaceView({
	space,
	navigation,
	onVisit,
	restoration,
	readerSeed,
}: {
	space: FileSpace;
	navigation: Selection | null;
	onVisit?: RecordVisit;
	restoration?: HistoryRestoration | null;
	readerSeed?: ReaderSession;
}) {
	const l = useFileLabels();
	const contextLabels = useContextLabels();
	const entries = spaceEntries(space);
	const editing = useFileEditing();
	const allowedReader = (reader: ReaderSession): ReaderSession => {
		const tabs = reader.tabs.filter((tab) => entries.includes(tab.project));
		const selection =
			reader.selection && entries.includes(reader.selection.project) ? reader.selection : null;
		return {
			tabs,
			selection,
			preview: tabs.some((tab) => key(tab) === reader.preview) ? reader.preview : null,
		};
	};
	const [state, setState, replaceState, reportView] = useReaderSession(
		`space:${space.id}`,
		readerSeed && allowedReader(readerSeed),
	);
	const comparison = useFileComparison(state.tabs, state.selection);
	const opened = useRef<Selection[]>([]);
	useEffect(() => {
		const previous = opened.current;
		opened.current = state.tabs;
		queueMicrotask(() => {
			for (const tab of previous)
				if (!state.tabs.some((t) => key(t) === key(tab))) disposeReaderModel(tab.project, tab.path);
		});
	}, [state.tabs]);
	const [folders, setFolders] = useState<Record<string, { path: string; requestId: string }>>({});
	const [contextRoot, setContextRoot] = useState(space.roots[0] ?? entries[0] ?? "");
	const open = (selection: Selection, keep = false, record = true) => {
		if (record) selection = requestFileOpen(selection);
		const value = space.files?.includes(selection.project)
			? { ...selection, absolutePath: selection.project }
			: selection;
		if (record) onVisit?.({ selection: value, library: null });
		setState((current) => {
			const id = key(value);
			const exists = current.tabs.some((t) => key(t) === id);
			return {
				tabs: exists
					? current.tabs.map((t) => (key(t) === id ? value : t))
					: [
							...current.tabs.filter(
								(t) => keep || key(t) !== current.preview || !!editing.draft(t.project, t.path),
							),
							value,
						],
				preview: keep || editing.draft(value.project, value.path) ? null : exists ? current.preview : id,
				selection: value,
			};
		});
	};
	const guided = useGuidedReading({
		project: state.selection?.project ?? contextRoot,
		selection: state.selection,
		navigation: restoration ? null : navigation,
		onRestore: (value, keep) => open(value, keep, false),
		restoredPanel: restoration?.reader ? restoration.workspace.contextPanel : undefined,
	});
	useLayoutEffect(() => {
		reportView({ contextRoot, contextPanel: guided.contextPanel });
	}, [contextRoot, guided.contextPanel, reportView]);
	useEffect(() => {
		if (navigation && !restoration) {
			if (navigation.path.endsWith("/")) {
				setFolders((p) => ({
					...p,
					[navigation.project]: {
						path: navigation.path.slice(0, -1),
						requestId: navigation.navigationId ?? crypto.randomUUID(),
					},
				}));
			} else open(navigation, Boolean(navigation.keepOpen || navigation.contextRef), false);
			if (navigation.contextRef) setContextRoot(navigation.project);
		}
	}, [navigation]);
	useEffect(() => {
		const bookmark = (event: Event) => {
			const detail = (event as CustomEvent<{ project: string }>).detail;
			if (detail && entries.includes(detail.project)) setContextRoot(detail.project);
		};
		window.addEventListener("boa:bookmark-saved", bookmark);
		return () => window.removeEventListener("boa:bookmark-saved", bookmark);
	}, [space]);
	useEffect(() => {
		if (!restoration) return;
		const visit = restoration.workspace;
		if (restoration.reader) replaceState(allowedReader(restoration.reader));
		else if (visit.selection) open(visit.selection, true, false);
		else setState((current) => ({ ...current, selection: null }));
		const root = visit.contextRoot ?? visit.selection?.contextRef?.project;
		if (root && entries.includes(root)) setContextRoot(root);
		setFolders(
			Object.fromEntries(
				entries.map((root) => [
					root,
					{
						path: visit.folders?.[root] ?? (visit.folder?.root === root ? visit.folder.folder : ""),
						requestId: String(restoration.id),
					},
				]),
			),
		);
	}, [restoration]);
	useEffect(
		() => () => {
			for (const tab of opened.current) disposeReaderModel(tab.project, tab.path);
		},
		[],
	);
	const close = (value: Selection) => {
		const draft = editing.draft(value.project, value.path);
		if (draft && draft.content !== draft.original && !window.confirm(l.discardChanges)) return;
		editing.cancel(value.project, value.path);
		const id = key(value);
		if (state.selection && key(state.selection) === id)
			onVisit?.({ selection: state.tabs.filter((tab) => key(tab) !== id).at(-1) ?? null, library: null });
		setState((current) => {
			const tabs = current.tabs.filter((t) => key(t) !== id);
			return {
				...current,
				tabs,
				selection:
					current.selection && key(current.selection) === id ? (tabs.at(-1) ?? null) : current.selection,
				preview: current.preview === id ? null : current.preview,
			};
		});
		disposeReaderModel(value.project, value.path);
	};
	return (
		<div className="project-view layout-files file-space-view" data-testid="file-space-view">
			<header className="project-header">
				<strong>
					<Folder size={16} /> {space.name}
				</strong>
				<span className="muted">
					{entries.length} {l.entries.toLowerCase()}
				</span>
			</header>
			{guided.error && (
				<div className="operation-banner error" role="alert">
					{guided.error}
				</div>
			)}
			<FileWorkspace
				libraryRoot={entries[0]}
				fileRoots={space.files}
				onVisit={onVisit}
				reportView={reportView}
				restoration={restoration}
				onOpen={(value) => open(value)}
				navigationKey={navigation?.navigationId}
				context={
					<>
						{entries.length > 1 && (
							<label className="context-root-selector">
								{l.entries}
								<select
									value={contextRoot}
									onChange={(event) => {
										setContextRoot(event.target.value);
										onVisit?.({ contextRoot: event.target.value }, true);
									}}
								>
									{entries.map((root) => (
										<option key={root} value={root}>
											{root}
										</option>
									))}
								</select>
							</label>
						)}
						<ContextSidebar
							project={contextRoot}
							active={guided.active?.project === contextRoot ? guided.active : null}
							onOpen={guided.open}
							selectedViewId={guided.preparedViewId}
						/>
					</>
				}
				contextVisible={guided.contextPanel}
				onContextVisibleChange={guided.setContextPanel}
				tree={
					<>
						{entries.map((root) => (
							<FileBrowser
								key={root}
								root={root}
								singleFile={space.files?.includes(root)}
								folder={folders[root]?.path ?? ""}
								folderRequestId={folders[root]?.requestId}
								selected={state.selection?.project === root ? state.selection.path : undefined}
								onOpen={(value) => open(value)}
								onKeepOpen={(value) => open(value, true)}
							/>
						))}
					</>
				}
			>
				<div className="file-editor">
					{comparison.menu}
					{!!state.tabs.length && (
						<div className="file-tabs" role="tablist" aria-label={l.files}>
							{state.tabs.map((tab) => (
								<div
									className={`file-tab ${state.selection && key(state.selection) === key(tab) ? "active" : ""}`}
									key={key(tab)}
								>
									<button
										type="button"
										role="tab"
										aria-haspopup="menu"
										onContextMenu={(event) => comparison.openMenu(event, tab)}
										onKeyDown={(event) => {
											if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu")
												comparison.openMenu(event, tab);
										}}
										aria-selected={!!state.selection && key(state.selection) === key(tab)}
										data-hint={`${tab.project}/${tab.path}`}
										className={state.preview === key(tab) ? "preview-tab" : ""}
										onClick={() => {
											comparison.close();
											setState((s) => ({ ...s, selection: tab }));
											onVisit?.({ selection: tab, library: null });
										}}
										onDoubleClick={() => open(tab, true)}
									>
										<FileCode2 size={13} />
										{tab.path.split("/").pop()}
										{editing.draft(tab.project, tab.path)?.content !== undefined &&
										editing.draft(tab.project, tab.path)?.content !==
											editing.draft(tab.project, tab.path)?.original
											? " •"
											: ""}
									</button>
									<button type="button" className="tab-close" aria-label={l.close} onClick={() => close(tab)}>
										<X size={12} />
									</button>
								</div>
							))}
						</div>
					)}
					{guided.view && guided.step && (
						<ContextExplanation
							view={guided.view}
							step={guided.step}
							passageId={guided.active?.passageId}
							onOpen={guided.open}
							onPrevious={guided.previous}
							onNext={guided.next}
							onReturn={guided.returnToReading}
							status={state.selection?.anchorStatus}
							onRevealFiles={() =>
								window.dispatchEvent(
									new CustomEvent("boa:reveal-file", {
										detail: { root: state.selection?.project, path: state.selection?.path },
									}),
								)
							}
						/>
					)}
					{guided.active && (!guided.view || !guided.step) && (
						<div className="context-unavailable">
							<span>{contextLabels.needsReview}</span>
							<button type="button" className="quiet-button" onClick={guided.returnToReading}>
								{contextLabels.return}
							</button>
						</div>
					)}
					<FileComparisonReader comparison={comparison.pair} onClose={comparison.close}>
						<CodeViewer
							selection={state.selection}
							visible={!comparison.pair}
							onOpen={(value) => {
								if (entries.includes(value.project)) open(value, true);
								else window.dispatchEvent(new CustomEvent("boa:open-file", { detail: value }));
							}}
						/>
					</FileComparisonReader>
				</div>
			</FileWorkspace>
		</div>
	);
}
