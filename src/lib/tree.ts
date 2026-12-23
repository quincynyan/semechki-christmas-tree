export function isInsideTree(x: number, y: number): boolean {
	// Tree silhouette: tighter toward the star, wider near the base.
	if (
		!Number.isFinite(x) ||
		!Number.isFinite(y) ||
		x < 0.1 ||
		x > 0.9 ||
		y < 0.08 ||
		y > 0.91
	) {
		return false;
	}

	const normalizedHeight = (y - 0.08) / 0.83;
	const halfWidth = 0.1 + normalizedHeight * 0.39;

	return x >= 0.5 - halfWidth && x <= 0.5 + halfWidth;
}
