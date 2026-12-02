/** Bounded native image data with a one-time macOS handoff for a deliberate file open. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "./api";
import { ImageFileDatesContext, ImageViewer, ImageZoom } from "./image-viewer";
import { MarkdownExpandButton, MarkdownExpansion } from "./markdown-expand";
import type { Preview, Selection } from "./models";

type OpenRequest = NonNullable<Selection["externalOpenRequest"]>;
type HandoffStatus = { opening?: boolean; opened?: boolean; error?: string };
const handoffs = new WeakMap<OpenRequest, { preview: WeakRef<Preview> | null; operation?: Promise<void> }>();

export function requestFileOpen(selection: Selection): Selection {
	if (selection.externalOpenRequest) return selection;
	return { ...selection, externalOpenRequest: { id: crypto.randomUUID() } };
}

export function recordFirstFilePreview(request: OpenRequest | undefined, preview: Preview | null) {
	if (request && !handoffs.has(request)) handoffs.set(request, { preview: preview && new WeakRef(preview) });
}

export function FileAssetPreview({
	preview,
	selection,
	visible,
	ready,
}: {
	preview: Preview;
	selection: Selection;
	visible: boolean;
	ready: boolean;
}) {
	const { t } = useTranslation("workspace");
	const [failed, setFailed] = useState<string | null>(null);
	const [status, setStatus] = useState<HandoffStatus & { request?: OpenRequest }>({});
	const image = preview.kind === "image" && preview.dataUrl && failed !== preview.dataUrl;
	const { externalOpenRequest, project, path } = selection;
	const handoff = status.request === externalOpenRequest ? status : {};
	useEffect(() => {
		if (!externalOpenRequest || !visible || !ready || image) return;
		const attempt = handoffs.get(externalOpenRequest);
		if (attempt?.preview?.deref() !== preview) return;
		let cancelled = false;
		const operation = (attempt.operation ??= api.openFile(project, path, true));
		setStatus({ request: externalOpenRequest, opening: true });
		void operation.then(
			() => {
				if (!cancelled) setStatus({ request: externalOpenRequest, opened: true });
			},
			(reason: unknown) => {
				if (!cancelled) setStatus({ request: externalOpenRequest, error: String(reason) });
			},
		);
		return () => {
			cancelled = true;
		};
	}, [externalOpenRequest, image, path, preview, project, ready, visible]);
	const label = selection.path.split("/").pop() ?? "";
	return (
		<div className="file-asset-preview" data-testid="file-asset-preview">
			{image ? (
				<ImageFileDatesContext.Provider value={preview.imageFileDates}>
					<ImageZoom key={preview.dataUrl!}>
						<MarkdownExpansion
							key={JSON.stringify([selection.project, selection.path])}
							revision={preview.dataUrl!}
						>
							<ImageViewer
								src={preview.dataUrl!}
								location={selection}
								alt={label}
								onError={() => setFailed(preview.dataUrl ?? null)}
								actions={
									<MarkdownExpandButton
										toolbar
										label={label}
										content={
											<ImageViewer
												src={preview.dataUrl!}
												location={selection}
												alt={label}
												onError={() => {}}
											/>
										}
									/>
								}
							/>
						</MarkdownExpansion>
					</ImageZoom>
				</ImageFileDatesContext.Provider>
			) : (
				<div className="file-asset-message" role="status">
					<h2>
						{t(handoff.opening ? "asset.opening" : handoff.opened ? "asset.opened" : "asset.unavailable")}
					</h2>
					{!handoff.opening && !handoff.opened && (
						<>
							<p>{preview.kind === "image" ? t("asset.imageFailed") : t("asset.externalHint")}</p>
							{preview.reason && <p>{preview.reason}</p>}
						</>
					)}
				</div>
			)}
			<div className="file-asset-actions">
				<button
					type="button"
					data-testid="open-external-file"
					disabled={handoff.opening}
					onClick={() => {
						setStatus({ request: externalOpenRequest, opening: true });
						const complete = (result: HandoffStatus) =>
							setStatus((current) =>
								current.request === externalOpenRequest
									? { request: externalOpenRequest, ...result }
									: current,
							);
						void api.openFile(project, path).then(
							() => complete({ opened: true }),
							(reason: unknown) => complete({ error: String(reason) }),
						);
					}}
				>
					{t("asset.openExternal")}
				</button>
				{handoff.error && <p role="alert">{handoff.error}</p>}
			</div>
		</div>
	);
}
