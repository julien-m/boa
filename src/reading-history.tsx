import { History, Info, X } from "lucide-react";
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { AppLocation } from "./app-history";
import type { WorkspaceResume } from "./workspace-resume";

const FILE_PREVIEW_LIMIT = 5;

export function ReadingHistory({
	visits,
	onOpen,
	onForget,
	workspaceName,
}: {
	visits: WorkspaceResume[];
	onOpen: (id: string) => void;
	onForget: (id?: string) => void;
	workspaceName: (location: AppLocation) => string | undefined;
}) {
	const { t, i18n } = useTranslation("dashboard");
	const id = useId();
	const trigger = useRef<HTMLButtonElement>(null);
	const panel = useRef<HTMLElement>(null);
	const fallback = useRef<HTMLDetailsElement>(null);
	const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
	const label = t("readingHistory");
	const focusTrigger = () => (trigger.current ?? fallback.current?.querySelector("summary"))?.focus();
	const content = (
		<>
			<div className="reading-history-heading">
				<h2>{label}</h2>
				{visits.length > 0 && (
					<button
						type="button"
						className="quiet-button"
						onClick={() => {
							focusTrigger();
							onForget();
						}}
					>
						{t("readingHistoryClear")}
					</button>
				)}
			</div>
			{visits.length === 0 ? (
				<p>{t("readingHistoryEmpty")}</p>
			) : (
				<ol>
					{visits.map(({ id, location, reader, time }) => {
						const name = workspaceName(location);
						const title =
							name ??
							(location.view === "project" ? location.root?.split("/").at(-1) : undefined) ??
							t("readingHistoryUnavailable");
						const file = reader.selection?.path.split("/").at(-1);
						const remaining = reader.tabs.length - FILE_PREVIEW_LIMIT;
						const preview = [
							t("readingHistoryFiles"),
							...reader.tabs.slice(0, FILE_PREVIEW_LIMIT).map((tab) => tab.path),
							remaining > 0 ? t("readingHistoryMoreFiles", { count: remaining }) : "",
						]
							.filter(Boolean)
							.join("\n");
						return (
							<li key={id}>
								<button
									type="button"
									className="reading-history-visit"
									disabled={!name}
									data-hint={reader.tabs.length ? preview : undefined}
									onClick={() => {
										panel.current?.hidePopover();
										if (fallback.current) fallback.current.open = false;
										focusTrigger();
										onOpen(id);
									}}
								>
									<strong className="reading-history-name">
										{title}
										{reader.tabs.length > 0 && <Info size={13} aria-hidden="true" />}
									</strong>
									<span>
										{name
											? t("readingHistoryTabs", { count: reader.tabs.length })
											: t("readingHistoryUnavailable")}
										{file && ` · ${file}`} · {date.format(time)}
									</span>
								</button>
								<button
									type="button"
									className="icon-button"
									aria-label={t("readingHistoryForget", { name: title })}
									title={t("readingHistoryForget", { name: title })}
									onClick={() => {
										focusTrigger();
										onForget(id);
									}}
								>
									<X size={14} aria-hidden="true" />
								</button>
							</li>
						);
					})}
				</ol>
			)}
		</>
	);
	if (typeof HTMLElement.prototype.showPopover !== "function") {
		return (
			<details ref={fallback} className="reading-history-fallback">
				<summary className="icon-button" aria-label={label} title={label}>
					<History size={16} aria-hidden="true" />
				</summary>
				<section className="reading-history-panel" aria-label={label}>
					{content}
				</section>
			</details>
		);
	}
	return (
		<>
			<button
				ref={trigger}
				type="button"
				className="icon-button"
				popoverTarget={id}
				aria-label={label}
				data-hint={label}
				data-testid="reading-history"
			>
				<History size={16} aria-hidden="true" />
			</button>
			<section ref={panel} id={id} popover="auto" className="reading-history-panel" aria-label={label}>
				{content}
			</section>
		</>
	);
}
