import { useCallback, useEffect, useRef, useState } from "react";
import { getTree, isBackendConfigured } from "../lib/api";
import type { Ornament } from "../types";

export function useTree() {
	const [ornaments, setOrnaments] = useState<Ornament[]>([]);
	const [revealed, setRevealed] = useState(false);
	const [submissionsOpen, setSubmissionsOpen] = useState(false);
	const [serverOffset, setServerOffset] = useState<number | null>(null);
	const [revealAt, setRevealAt] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [initialized, setInitialized] = useState(false);

	const requestId = useRef(0);

	const refresh = useCallback(async (): Promise<boolean> => {
		const currentRequest = ++requestId.current;
		const isInitialLoad = !initialized;

		if (!isBackendConfigured()) {
			setLoading(false);
			setError(
				"Shared tree connection required: add Supabase environment variables."
			);
			setInitialized(true);
			setRevealed(false);
			setSubmissionsOpen(false);
			setOrnaments([]);
			return false;
		}

		if (isInitialLoad) setLoading(true);
		setError("");

		try {
			const response = await getTree();

			if (currentRequest !== requestId.current) return false;

			const serverNow = Date.parse(response.server_time);
			const revealTimestamp = Date.parse(response.reveal_at);

			if (
				!Number.isFinite(serverNow) ||
				!Number.isFinite(revealTimestamp)
			) {
				throw new Error("The server returned an invalid timestamp.");
			}

			setOrnaments(response.ornaments ?? []);
			setRevealed(response.revealed);
			setSubmissionsOpen(response.submissions_open);
			setServerOffset(serverNow - Date.now());
			setRevealAt(response.reveal_at);
			setInitialized(true);
			return true;
		} catch (caught) {
			if (currentRequest !== requestId.current) return false;
			setError(
				caught instanceof Error
					? caught.message
					: "Could not load the shared tree."
			);
			return false;
		} finally {
			if (currentRequest === requestId.current) {
				setLoading(false);
			}
		}
	}, [initialized]);

	const invalidatePendingRequest = useCallback(() => {
		requestId.current++;
	}, []);

	useEffect(() => {
		const initial = window.setTimeout(() => void refresh(), 0);
		const poll = window.setInterval(() => void refresh(), 30_000);

		return () => {
			window.clearTimeout(initial);
			window.clearInterval(poll);
			invalidatePendingRequest();
		};
	}, [refresh, invalidatePendingRequest]);

	useEffect(() => {
		if (!revealAt || revealed || serverOffset === null) return;

		const revealTimestamp = Date.parse(revealAt);
		if (!Number.isFinite(revealTimestamp)) return;

		const estimatedServerNow = Date.now() + serverOffset;
		const delay = Math.max(0, revealTimestamp - estimatedServerNow);
		const revealTimer = window.setTimeout(() => {
			void refresh();
		}, Math.min(delay + 100, 2_147_000_000));

		return () => window.clearTimeout(revealTimer);
	}, [revealAt, revealed, serverOffset, refresh]);

	return {
		ornaments,
		revealed,
		submissionsOpen,
		serverOffset,
		revealAt,
		loading,
		error,
		refresh
	};
}
