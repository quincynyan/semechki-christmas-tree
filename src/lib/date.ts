export const REVEAL_ISO = "2026-12-25T09:00:00+01:00";

export function isRevealed(revealIso: string, nowMs: number = Date.now()) {
	return nowMs >= Date.parse(revealIso);
}

export function getCountdownParts(revealIso: string, nowMs: number = Date.now()) {
	const remaining = Math.max(0, Date.parse(revealIso) - nowMs);
	const totalSeconds = Math.floor(remaining / 1000);
	return {
		days: Math.floor(totalSeconds / 86400),
		hours: Math.floor((totalSeconds % 86400) / 3600),
		minutes: Math.floor((totalSeconds % 3600) / 60),
		seconds: totalSeconds % 60,
	};
}

function characterCount(value: string) {
	return Array.from(value.trim()).length;
}

export function validateDisplayName(value: string) {
	const length = characterCount(value);
	return length >= 1 && length <= 32;
}

export function validateWish(value: string) {
	const length = characterCount(value);
	return length >= 1 && length <= 1024;
}
