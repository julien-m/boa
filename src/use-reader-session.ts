/** Keep lightweight tab lists across workspace navigation; inactive readers remain unmounted. */
import { type SetStateAction, useCallback, useLayoutEffect, useRef, useState } from "react";
import type { WorkspaceVisit } from "./app-history";
import { captureReadingHistoryPosition } from "./code-viewer";
import type { Selection } from "./models";
import { restoreReaderSession, sameReaderFile } from "./workspace-resume";

export interface ReaderSession {
	tabs: Selection[];
	preview: string | null;
	selection: Selection | null;
}
export interface LiveWorkspace {
	reader: ReaderSession;
	view: WorkspaceVisit;
}
const sessions = new Map<string, ReaderSession>();
const mounted = new Map<string, () => LiveWorkspace>();
const notifyWorkspaceChange = () => window.dispatchEvent(new Event("boa:reader-session"));

export function captureWorkspaceReader(id: string): LiveWorkspace | undefined {
	return mounted.get(id)?.();
}

function currentPosition(selection: Selection | null): Selection | null {
	const position = selection && captureReadingHistoryPosition(selection, true);
	if (!position || !selection) return null;
	return {
		...selection,
		restorePosition: position.restorePosition,
		markdownRestore: position.markdownRestore,
		anchor: undefined,
	};
}

function withPosition(session: ReaderSession, captured: Selection): ReaderSession {
	return {
		...session,
		tabs: session.tabs.map((tab) => (sameReaderFile(tab, captured) ? captured : tab)),
		selection: sameReaderFile(session.selection, captured) ? captured : session.selection,
	};
}

export function useReaderSession(id: string, seed?: ReaderSession) {
	const [state, setState] = useState<ReaderSession>(
		() =>
			sessions.get(id) ?? (seed ? restoreReaderSession(seed) : { tabs: [], preview: null, selection: null }),
	);
	const latest = useRef(state);
	const view = useRef<WorkspaceVisit>({});
	latest.current = state;
	useLayoutEffect(() => {
		const capture = () => {
			const session = latest.current;
			const position = currentPosition(session.selection);
			return { reader: position ? withPosition(session, position) : session, view: view.current };
		};
		mounted.set(id, capture);
		return () => {
			sessions.set(id, restoreReaderSession(capture().reader));
			mounted.delete(id);
		};
	}, [id]);
	useLayoutEffect(() => {
		notifyWorkspaceChange();
	}, [state]);
	const update = useCallback((action: SetStateAction<ReaderSession>) => {
		const captured = currentPosition(latest.current.selection);
		setState((current) => {
			const next = typeof action === "function" ? action(current) : action;
			if (!captured || sameReaderFile(next.selection, captured)) return next;
			return withPosition(next, captured);
		});
	}, []);
	const reportView = useCallback((workspace: WorkspaceVisit) => {
		view.current = { ...view.current, ...workspace };
		notifyWorkspaceChange();
	}, []);
	return [state, update, setState, reportView] as const;
}
