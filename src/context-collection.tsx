/** One app-scoped draft; native saves are serialized and coalesce obsolete revisions. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ContextBubbles } from "./context-bubbles";
import { collectionApi } from "./context-collection-api";
import { useCollectionLabels } from "./context-collection-labels";
import {
	type CodeContext,
	type CollectionDocument,
	type CollectionDraft,
	type CopiedContext,
	collectionHistoryLimit,
	collectionLimits,
	emptyCollection,
	isCollectionDocument,
	isCollectionDraft,
} from "./context-collection-model";
import { CollectionPanel } from "./context-collection-panel";
import { type Collection, CollectionContext, useContextCollection } from "./context-collection-state";
import { useWindowCloseGuard } from "./window-close";
import "./context-collection.css";

export { useContextCollection } from "./context-collection-state";

export function ContextCollectionProvider({ children }: { children: ReactNode }) {
	const l = useCollectionLabels();
	const [draft, setDraft] = useState(emptyCollection);
	const current = useRef(draft);
	const [history, setHistory] = useState<CopiedContext[]>([]);
	const currentHistory = useRef(history);
	const [ready, setReady] = useState(false);
	const [loadError, setLoadError] = useState(false);
	const [error, setError] = useState("");
	const [saving, setSaving] = useState(false);
	const [open, setOpen] = useState(false);
	const [annotating, setAnnotating] = useState(false);
	const [annotationRequest, setAnnotationRequest] = useState<{
		id: string;
		context: CodeContext;
		anchor?: { top: number; right: number };
	}>();
	const [loadAttempt, setLoadAttempt] = useState(0);
	const revision = useRef(0);
	const unsaved = useRef(false);
	const queue = useRef(Promise.resolve());
	useEffect(() => {
		let cancelled = false;
		setLoadError(false);
		void collectionApi
			.load()
			.then((value) => {
				if (cancelled) return;
				if (value !== null && !isCollectionDocument(value)) throw new Error("Invalid collection document");
				const document: CollectionDocument = value ?? emptyCollection();
				const { history: savedHistory = [], ...savedDraft } = document;
				current.current = savedDraft;
				currentHistory.current = savedHistory;
				setDraft(current.current);
				setHistory(savedHistory);
				setReady(true);
				setError("");
			})
			.catch((reason: unknown) => {
				if (!cancelled) {
					setLoadError(true);
					setError(String(reason));
				}
			});
		return () => {
			cancelled = true;
		};
	}, [loadAttempt]);
	const persist = (next: CollectionDraft) => {
		const historySnapshot = currentHistory.current;
		const document = historySnapshot.length ? { ...next, history: historySnapshot } : next;
		const savingRevision = ++revision.current;
		unsaved.current = true;
		setSaving(true);
		queue.current = queue.current
			.catch(() => {})
			.then(async () => {
				if (savingRevision !== revision.current) return;
				try {
					await collectionApi.save(document);
					if (savingRevision === revision.current) {
						unsaved.current = false;
						setError("");
					}
				} catch (reason) {
					if (savingRevision === revision.current) setError(String(reason));
				} finally {
					if (savingRevision === revision.current) setSaving(false);
				}
			});
	};
	const change: Collection["change"] = (update) => {
		if (!ready) throw new Error(l.loadFailed);
		const next = update(current.current);
		if (
			!isCollectionDraft(next) ||
			new TextEncoder().encode(JSON.stringify(next)).length > collectionLimits.bytes
		)
			throw new Error(l.limit);
		current.current = next;
		setDraft(next);
		persist(next);
	};
	useWindowCloseGuard((event) => {
		if (unsaved.current) {
			event.preventDefault();
			setOpen(true);
		}
	});
	useEffect(() => {
		const unload = (event: BeforeUnloadEvent) => {
			if (unsaved.current) {
				event.preventDefault();
				event.returnValue = "";
			}
		};
		window.addEventListener("beforeunload", unload);
		return () => {
			window.removeEventListener("beforeunload", unload);
		};
	}, []);
	const value: Collection = {
		draft,
		history,
		ready,
		saving,
		error,
		loadError,
		annotating,
		setAnnotating,
		show: () => setOpen(true),
		annotate: (context, anchor) =>
			setAnnotationRequest({ id: crypto.randomUUID(), context: { ...context }, anchor }),
		change,
		archiveCopy: (copied) => {
			// A copy can complete after another control has edited the draft.
			const next = current.current === copied ? emptyCollection() : current.current;
			currentHistory.current = [
				{ id: crypto.randomUUID(), time: Date.now(), draft: copied },
				...currentHistory.current.slice(0, collectionHistoryLimit - 1),
			];
			current.current = next;
			setDraft(next);
			setHistory(currentHistory.current);
			persist(next);
		},
		clearHistory: () => {
			currentHistory.current = [];
			setHistory(currentHistory.current);
			persist(current.current);
		},
		retry: () => (ready ? persist(current.current) : setLoadAttempt((n) => n + 1)),
		addText: (context, message, wholeFile) =>
			change((all) => ({
				...all,
				active: true,
				items: [
					...all.items,
					{
						id: crypto.randomUUID(),
						kind: "text",
						context: wholeFile ? { ...context, code: "", startLine: null, endLine: null } : { ...context },
						message,
						wholeFile,
					},
				],
			})),
		addImage: (image, annotation) =>
			change((all) => {
				const existing = all.items.find(
					(item) =>
						item.kind === "image" &&
						item.project === image.project &&
						item.path === image.path &&
						item.sourceKey === image.sourceKey,
				);
				return {
					...all,
					active: true,
					items: existing
						? all.items.map((item) =>
								item === existing && item.kind === "image"
									? { ...item, annotations: [...item.annotations, annotation] }
									: item,
							)
						: [...all.items, { ...image, id: crypto.randomUUID(), kind: "image", annotations: [annotation] }],
				};
			}),
		patchItem: (id, update) =>
			change((all) => ({ ...all, items: all.items.map((item) => (item.id === id ? update(item) : item)) })),
	};
	return (
		<CollectionContext.Provider value={value}>
			{children}
			<ContextBubbles capture={() => null} context={null} externalRequest={annotationRequest} hideTrigger />
			{open && <CollectionPanel onClose={() => setOpen(false)} />}
		</CollectionContext.Provider>
	);
}

export function CollectionIndicator() {
	const c = useContextCollection();
	const l = useCollectionLabels();
	if (!c) return null;
	return (
		<button
			type="button"
			className="quiet-button collection-indicator"
			data-testid="collection-indicator"
			onClick={c.show}
			title={c.error ? l.unsaved : c.saving ? l.saving : l.saved}
		>
			{c.draft.items.length ? `${l.title} · ${c.draft.items.length}` : l.title}
			{c.error ? " !" : c.saving ? " …" : ""}
		</button>
	);
}
