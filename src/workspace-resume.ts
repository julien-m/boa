import { useCallback, useRef, useState } from "react";
import type { AppLocation } from "./app-history";
import type { Selection } from "./models";
import type { LiveWorkspace, ReaderSession } from "./use-reader-session";

export interface WorkspaceResume {
	id: string;
	time: number;
	location: AppLocation;
	reader: ReaderSession;
}

const STORAGE_KEY = "boa-workspace-resume-v1";
const LEGACY_KEY = "boa-reading-history-v1";
const WORKSPACE_LIMIT = 100;

export function workspaceId(location: AppLocation): string | undefined {
	if (location.view === "project" && typeof location.root === "string" && location.root)
		return `project:${location.root}`;
	if (location.view === "space" && typeof location.space === "string" && location.space)
		return `space:${location.space}`;
	return undefined;
}

export function sameReaderFile(left: Selection | null, right: Selection | null): boolean {
	return Boolean(
		left && right && left.project === right.project && left.path === right.path && left.repo === right.repo,
	);
}

/** Apply a visible position without carrying a stale request or jumping back to its original anchor. */
export function restoreSelection(selection: Selection, position?: Selection | null): Selection {
	const positioned = position?.restorePosition || position?.markdownRestore;
	return {
		...selection,
		...(positioned && {
			restorePosition: position.restorePosition,
			markdownRestore: position.markdownRestore,
			anchor: undefined,
		}),
		receiptId: undefined,
		externalOpenRequest: undefined,
		navigationId: crypto.randomUUID(),
	};
}

export function restoreReaderSession(reader: ReaderSession): ReaderSession {
	const tabs = reader.tabs.map((tab) => restoreSelection(tab));
	return {
		tabs,
		selection:
			tabs.find((tab) => sameReaderFile(tab, reader.selection)) ??
			(reader.selection && restoreSelection(reader.selection)),
		preview: reader.preview,
	};
}

function storedSelection(selection: Selection): Selection {
	const {
		navigationId: _navigationId,
		receiptId: _receiptId,
		externalOpenRequest: _externalOpenRequest,
		...rest
	} = selection;
	// Very large Markdown blocks still restore by scroll offset.
	if (rest.markdownRestore && rest.markdownRestore.text.length > 2048)
		rest.markdownRestore = { ...rest.markdownRestore, tag: "", text: "" };
	return rest;
}

function isSelection(value: unknown): value is Selection {
	return Boolean(
		value &&
			typeof value === "object" &&
			"project" in value &&
			"path" in value &&
			typeof value.project === "string" &&
			typeof value.path === "string",
	);
}

function readEntries(): WorkspaceResume[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
		if (!Array.isArray(value)) return [];
		const seen = new Set<string>();
		return value
			.filter((row): row is WorkspaceResume => {
				if (
					!row?.location ||
					!row.reader ||
					!Number.isFinite(row.time) ||
					Math.abs(row.time) > 8.64e15 ||
					!Array.isArray(row.reader.tabs) ||
					!row.reader.tabs.every(isSelection) ||
					(row.reader.selection !== null && !isSelection(row.reader.selection))
				)
					return false;
				const id = workspaceId(row.location);
				if (!id || id !== row.id || seen.has(id)) return false;
				seen.add(id);
				return true;
			})
			.slice(0, WORKSPACE_LIMIT);
	} catch {
		return [];
	}
}

export function useWorkspaceResume(captureReader: (id: string) => LiveWorkspace | undefined) {
	const [entries, setEntries] = useState(readEntries);
	const saved = useRef(entries);
	const armed = useRef(new Set<string>());
	const write = useCallback((next: WorkspaceResume[]) => {
		saved.current = next;
		setEntries(next);
		try {
			if (next.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
			else localStorage.removeItem(STORAGE_KEY);
		} catch {
			// Keep the current app session usable when webview storage is unavailable.
		}
	}, []);
	const arm = useCallback(
		(location: AppLocation) => {
			const id = workspaceId(location);
			if (!id) return undefined;
			armed.current.add(id);
			return captureReader(id) ? undefined : saved.current.find((entry) => entry.id === id)?.reader;
		},
		[captureReader],
	);
	const capture = useCallback(
		(location: AppLocation) => {
			const id = workspaceId(location);
			if (!id || !armed.current.has(id)) return;
			const workspace = captureReader(id);
			if (!workspace) return;
			const { reader: actual, view } = workspace;
			const previous = saved.current.find((entry) => entry.id === id);
			if (!previous && !actual.tabs.length && !actual.selection && !location.workspace?.folder) return;
			const reader = {
				tabs: actual.tabs.map(storedSelection),
				selection: actual.selection && storedSelection(actual.selection),
				preview: actual.preview,
			};
			const snapshot: AppLocation = {
				view: location.view,
				root: location.view === "project" ? location.root : undefined,
				space: location.space,
				workspace: {
					...location.workspace,
					...view,
					selection: reader.selection,
				},
			};
			if (
				previous &&
				JSON.stringify([previous.location, previous.reader]) === JSON.stringify([snapshot, reader])
			)
				return;
			const next = [
				{ id, time: Date.now(), location: snapshot, reader },
				...saved.current.filter((entry) => entry.id !== id),
			];
			for (const entry of next.slice(WORKSPACE_LIMIT)) armed.current.delete(entry.id);
			write(next.slice(0, WORKSPACE_LIMIT));
		},
		[captureReader, write],
	);
	const open = useCallback((id: string) => {
		const entry = saved.current.find((row) => row.id === id);
		if (entry) armed.current.add(id);
		return entry;
	}, []);
	const forget = useCallback(
		(id?: string) => {
			if (id) {
				armed.current.delete(id);
				write(saved.current.filter((entry) => entry.id !== id));
			} else {
				armed.current.clear();
				write([]);
				try {
					localStorage.removeItem(LEGACY_KEY);
				} catch {
					// Local storage can be disabled.
				}
			}
		},
		[write],
	);
	return { entries, arm, capture, open, forget };
}
