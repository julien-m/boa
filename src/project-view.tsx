/** WebStorm-inspired workspace with persisted Files/Git/combined layouts. */
import {
	ChevronDown,
	Columns2,
	FileCode2,
	FolderOpen,
	GitBranch,
	GitFork,
	MessagesSquare,
	RefreshCw,
	X,
} from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "./api";
import type { HistoryRestoration, RecordVisit } from "./app-history";
import { CodeViewer, disposeReaderModel } from "./code-viewer";
import { useContextLabels } from "./context-labels";
import { ContextExplanation, ContextSidebar } from "./context-views";
import { requestFileOpen } from "./file-asset-preview";
import { FileBrowser } from "./file-browser";
import { FileComparisonReader, useFileComparison } from "./file-comparison";
import { useFileEditing } from "./file-editing";
import { FileWorkspace } from "./file-workspace";
import { GitPanel } from "./git-panel";
import { useGuidedReading } from "./guided-reading";
import type { Layout, Project, Selection, Summary } from "./models";
import { PanelResizer } from "./panel-resizer";
import { SessionsView } from "./sessions/sessions-view";
import { type ReaderSession, useReaderSession } from "./use-reader-session";

const PROJECT_TOOLS = ["git", "sessions"] as const;
type ProjectTool = (typeof PROJECT_TOOLS)[number];

export function ProjectView({
	project,
	summary,
	error,
	pending,
	onRefresh,
	navigation,
	onVisit,
	restoration,
	readerSeed,
}: {
	onVisit?: RecordVisit;
	restoration?: HistoryRestoration | null;
	readerSeed?: ReaderSession;
	navigation: Selection | null;
	project: Project;
	summary?: Summary;
	error?: string;
	pending: boolean;
	onRefresh: () => void;
}) {
	const { t } = useTranslation("workspace");
	const { t: sessionText } = useTranslation("sessions");
	const toolsId = useId();
	const [tool, setTool] = useState<ProjectTool>("git");
	const sessionProjects = useMemo(
		() => [{ path: project.path, name: project.name }],
		[project.path, project.name],
	);
	const contextLabels = useContextLabels();
	const editing = useFileEditing();
	const [layout, setLayout] = useState<Layout>(() => {
		const stored = localStorage.getItem("boa-layout");
		return stored === "git" || stored === "files" ? stored : "split";
	});
	const layoutRef = useRef(layout);
	layoutRef.current = layout;
	const [treeFolder, setTreeFolder] = useState({ path: "", requestId: "" });
	const [folderError, setFolderError] = useState("");
	const [expandGuidedGit, setExpandGuidedGit] = useState(false);
	const [forceContextFiles, setForceContextFiles] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);
	const [files, setFiles, replaceFiles, reportView] = useReaderSession(`project:${project.path}`, readerSeed);
	const { tabs, preview, selection } = files;
	const comparison = useFileComparison(tabs, selection);
	const openPaths = useRef(new Set<string>());
	useEffect(() => {
		const previous = openPaths.current;
		const next = new Set(tabs.map((tab) => tab.path));
		openPaths.current = next;
		queueMicrotask(() => {
			for (const path of previous) if (!next.has(path)) disposeReaderModel(project.path, path);
		});
	}, [tabs, project.path]);
	useEffect(
		() => () => {
			const paths = openPaths.current;
			queueMicrotask(() => {
				for (const path of paths) disposeReaderModel(project.path, path);
			});
		},
		[project.path],
	);
	useEffect(() => {
		if (preview && editing.drafts[JSON.stringify([project.path, preview])])
			setFiles((current) => ({ ...current, preview: null }));
	}, [editing.drafts, preview, project.path]);
	const setSelection = useCallback(
		(value: Selection | null): void => {
			setFiles((current) => ({ ...current, selection: value }));
			onVisit?.({ selection: value, library: null, layout: layoutRef.current });
		},
		[onVisit],
	);
	const autoSelection = useCallback(
		(value: Selection) => {
			setFiles((current) => ({ ...current, selection: value }));
			onVisit?.({ selection: value, library: null, layout: layoutRef.current }, true);
		},
		[onVisit],
	);
	const openFile = useCallback(
		(value: Selection, keep = false, record = true): void => {
			if (record) value = requestFileOpen(value);
			if (record) onVisit?.({ selection: value, library: null, layout: layoutRef.current });
			setFiles((current) => {
				const existing = current.tabs.some((tab) => tab.path === value.path);
				const next = existing
					? current.tabs.map((tab) => (tab.path === value.path ? value : tab))
					: [...current.tabs.filter((tab) => keep || tab.path !== current.preview), value];
				return {
					tabs: next,
					selection: value,
					preview: keep
						? current.preview === value.path || !existing
							? null
							: current.preview
						: existing
							? current.preview
							: value.path,
				};
			});
		},
		[onVisit],
	);
	const guided = useGuidedReading({
		project: project.path,
		selection,
		navigation: restoration ? null : navigation,
		onRestore: (value, keep) => openFile(value, keep, false),
		restoredPanel: restoration?.reader ? restoration.workspace.contextPanel : undefined,
	});
	const guiding = Boolean(guided.active);
	useLayoutEffect(() => {
		reportView({ layout, tool, contextPanel: guided.contextPanel, guidedGitExpanded: expandGuidedGit });
	}, [layout, tool, guided.contextPanel, expandGuidedGit, reportView]);
	const effectiveLayout = forceContextFiles && guiding && layout === "git" ? "split" : layout;
	const dockGit = guiding && effectiveLayout === "split" && !expandGuidedGit;
	const showGit = tool === "git" && effectiveLayout !== "files" && !dockGit;
	const showSessions = tool === "sessions";
	const showTools = showGit || showSessions;
	const closeFile = (path: string): void => {
		if (!selection?.repo && selection?.path === path) {
			const next = tabs.filter((tab) => tab.path !== path);
			onVisit?.({
				selection:
					next[
						Math.min(
							tabs.findIndex((tab) => tab.path === path),
							next.length - 1,
						)
					] ?? null,
				library: null,
				layout,
			});
		}
		setFiles((current) => {
			const index = current.tabs.findIndex((tab) => tab.path === path);
			const next = current.tabs.filter((tab) => tab.path !== path);
			return {
				tabs: next,
				preview: current.preview === path ? null : current.preview,
				selection:
					!current.selection?.repo && current.selection?.path === path
						? (next[Math.min(index, next.length - 1)] ?? null)
						: current.selection,
			};
		});
	};

	useEffect(() => {
		if (navigation && !restoration) {
			if (navigation.path.endsWith("/"))
				setTreeFolder({
					path: navigation.path.slice(0, -1),
					requestId: navigation.navigationId ?? crypto.randomUUID(),
				});
			else openFile(navigation, Boolean(navigation.keepOpen || navigation.contextRef), false);
			setForceContextFiles(Boolean(navigation.contextRef));
			if (!navigation.contextRef) setLayout("files");
		}
	}, [navigation, openFile]);
	useEffect(() => {
		if (!restoration) return;
		const visit = restoration.workspace;
		setForceContextFiles(Boolean(visit.selection?.contextRef && visit.layout === "git"));
		if (restoration.reader) replaceFiles(restoration.reader);
		else if (visit.selection && !visit.selection.repo) openFile(visit.selection, true, false);
		else setFiles((current) => ({ ...current, selection: visit.selection ?? null }));
		if (visit.tool) setTool(visit.tool);
		if (visit.guidedGitExpanded !== undefined) setExpandGuidedGit(visit.guidedGitExpanded);
		setLayout(visit.layout ?? (visit.selection?.repo ? "split" : "files"));
		setTreeFolder({ path: visit.folder?.folder ?? "", requestId: String(restoration.id) });
	}, [restoration, openFile]);
	const repos = summary?.repos ?? [];
	const root = repos.find((repo) => repo.path === project.path) ?? repos[0];
	const handleLayout = (value: Layout): void => {
		setTool("git");
		setForceContextFiles(false);
		setLayout(value);
		onVisit?.({ layout: value, tool: "git" });
		localStorage.setItem("boa-layout", value);
	};
	const openTool = (next: ProjectTool): void => {
		if (next === "git") {
			if (effectiveLayout === "files") handleLayout("split");
			if (dockGit) setExpandGuidedGit(true);
		}
		setTool(next);
		onVisit?.({ tool: next }, true);
	};
	return (
		<div
			ref={containerRef}
			className={`project-view layout-${effectiveLayout} ${showSessions ? "project-sessions-open" : ""}`}
			data-testid="project-view"
		>
			<header className="project-header">
				<div className="project-identity">
					<strong>{project.name}</strong>
					{root && (
						<span className="branch">
							<GitBranch size={13} />
							{root.branch}
						</span>
					)}
					<span className="project-path" title={project.path}>
						{project.path.replace(/^\/Users\/[^/]+/, "~")}
					</span>
				</div>
				<div className="view-switcher" role="group" aria-label={t("project.layout")}>
					<button
						type="button"
						data-testid="open-project-folder"
						data-hint={t("project.openFolder")}
						aria-label={t("project.openFolder")}
						onClick={() => {
							setFolderError("");
							void api.openProjectFolder(project.path).catch((error) => setFolderError(String(error)));
						}}
					>
						<FolderOpen size={14} />
						<span>Finder</span>
					</button>
					<button
						type="button"
						data-testid="layout-split"
						className={layout === "split" ? "active" : ""}
						aria-pressed={layout === "split"}
						onClick={() => handleLayout("split")}
						data-hint={t("project.filesAndGit")}
					>
						<Columns2 size={14} />
						<span>{t("project.mixed")}</span>
					</button>
					<button
						type="button"
						data-testid="layout-files"
						className={layout === "files" ? "active" : ""}
						aria-pressed={layout === "files"}
						onClick={() => handleLayout("files")}
					>
						<FileCode2 size={14} />
						<span>{t("project.files")}</span>
					</button>
					<button
						type="button"
						data-testid="layout-git"
						className={layout === "git" ? "active" : ""}
						aria-pressed={layout === "git"}
						onClick={() => handleLayout("git")}
					>
						<GitFork size={14} />
						<span>{t("project.git")}</span>
					</button>
					<button
						type="button"
						className="icon-button"
						data-testid="project-refresh"
						onClick={onRefresh}
						data-hint={t("project.refresh")}
						aria-label={t("project.refresh")}
					>
						<RefreshCw size={14} className={pending ? "spin" : ""} />
					</button>
				</div>
			</header>
			{folderError && (
				<div className="operation-banner error" role="alert">
					{folderError}
				</div>
			)}
			{error && (
				<div className="operation-banner error" data-testid="project-error">
					{error}
				</div>
			)}
			{summary?.scanLimited && <div className="scan-note">{t("project.scanLimited")}</div>}
			{guided.error && (
				<div className="operation-banner error" role="alert">
					{guided.error}
				</div>
			)}
			{effectiveLayout !== "git" && (
				<FileWorkspace
					libraryRoot={project.path}
					onVisit={onVisit}
					reportView={reportView}
					restoration={restoration}
					onOpen={openFile}
					navigationKey={navigation?.navigationId}
					context={
						<ContextSidebar
							project={project.path}
							active={guided.active}
							onOpen={guided.open}
							selectedViewId={guided.preparedViewId}
						/>
					}
					contextVisible={guided.contextPanel}
					onContextVisibleChange={guided.setContextPanel}
					tree={
						<FileBrowser
							root={project.path}
							folder={treeFolder.path}
							folderRequestId={treeFolder.requestId}
							repos={repos}
							selected={!selection?.repo ? selection?.path : undefined}
							onOpen={openFile}
							onKeepOpen={(value) => openFile(value, true)}
						/>
					}
				>
					<div className="file-editor">
						{comparison.menu}
						{tabs.length > 0 && (
							<div className="file-tabs" role="tablist" aria-label={t("tabs.label")}>
								{tabs.map((tab) => (
									<div
										key={tab.path}
										className={`file-tab ${!selection?.repo && selection?.path === tab.path ? "active" : ""}`}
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
											aria-selected={!selection?.repo && selection?.path === tab.path}
											className={preview === tab.path ? "preview-tab" : ""}
											data-hint={tab.path}
											data-testid={`tab-${tab.path}`}
											onClick={() => {
												comparison.close();
												setSelection(tab);
											}}
											onDoubleClick={() => openFile(tab, true)}
										>
											<FileCode2 size={13} />
											{tab.path.split("/").pop()}
											{editing.draft(tab.project, tab.path)?.content !== undefined &&
												editing.draft(tab.project, tab.path)?.content !==
													editing.draft(tab.project, tab.path)?.original &&
												" •"}
										</button>
										<button
											type="button"
											className="tab-close"
											data-testid={`close-tab-${tab.path}`}
											aria-label={t("tabs.close", { path: tab.path })}
											data-hint={t("tabs.close", { path: tab.path })}
											onClick={() => closeFile(tab.path)}
										>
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
								status={selection?.anchorStatus}
								onRevealFiles={() =>
									window.dispatchEvent(
										new CustomEvent("boa:reveal-file", {
											detail: { root: project.path, path: selection?.path },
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
								selection={selection}
								visible={!comparison.pair}
								onOpen={(value) => {
									if (value.project === project.path) {
										setLayout("files");
										setForceContextFiles(false);
										openFile(value, true);
									} else window.dispatchEvent(new CustomEvent("boa:open-file", { detail: value }));
								}}
							/>
						</FileComparisonReader>
					</div>
				</FileWorkspace>
			)}
			{showTools && effectiveLayout !== "git" && <PanelResizer container={containerRef} />}
			<section
				className={`project-tools ${showTools ? "open" : ""} ${effectiveLayout === "git" ? "expanded" : ""}`}
			>
				<div className="project-tools-bar">
					<div className="project-tools-tabs" role="tablist" aria-label={t("project.tools")}>
						{PROJECT_TOOLS.map((item, index) => {
							const Icon = item === "git" ? GitFork : MessagesSquare;
							return (
								<button
									key={item}
									id={`${toolsId}-${item}`}
									className="git-tab"
									type="button"
									role="tab"
									tabIndex={item === tool ? 0 : -1}
									aria-selected={item === "git" ? showGit : showSessions}
									onClick={() => openTool(item)}
									onKeyDown={(event) => {
										const target =
											event.key === "Home"
												? PROJECT_TOOLS[0]
												: event.key === "End"
													? PROJECT_TOOLS[1]
													: event.key === "ArrowLeft" || event.key === "ArrowRight"
														? PROJECT_TOOLS[1 - index]
														: undefined;
										if (!target) return;
										event.preventDefault();
										document.getElementById(`${toolsId}-${target}`)?.focus();
									}}
								>
									<Icon size={14} aria-hidden="true" />
									{item === "git" ? t("project.git") : sessionText("title")}
								</button>
							);
						})}
					</div>
					{guiding && effectiveLayout === "split" && showGit && (
						<button
							type="button"
							className="icon-button"
							aria-label={t("project.collapseGit")}
							data-hint={t("project.collapseGit")}
							onClick={() => {
								setExpandGuidedGit(false);
								document.getElementById(`${toolsId}-git`)?.focus();
							}}
						>
							<ChevronDown size={14} aria-hidden="true" />
						</button>
					)}
				</div>
				<div
					className="project-tool-pane"
					role="tabpanel"
					aria-labelledby={`${toolsId}-git`}
					hidden={!showGit}
				>
					{effectiveLayout !== "files" && !dockGit && (
						<GitPanel
							project={project}
							repos={repos}
							expanded={effectiveLayout === "git"}
							selection={selection}
							onSelect={setSelection}
							onAutoSelect={autoSelection}
							autoSelect={showGit && !restoration}
						/>
					)}
				</div>
				<div
					className="project-tool-pane"
					role="tabpanel"
					aria-labelledby={`${toolsId}-sessions`}
					tabIndex={showSessions ? 0 : undefined}
					hidden={!showSessions}
				>
					{showSessions && <SessionsView projects={sessionProjects} projectPath={project.path} />}
				</div>
			</section>
		</div>
	);
}
