// Stored positions map to the sprite-cell plane, not viewport-sized pixels.
export const TREE_LOGICAL_WIDTH = 256;
export const TREE_LOGICAL_HEIGHT = 384;
export const MIN_ORNAMENT_SEPARATION = 28.5;

type TreePosition = {
	position_x: number;
	position_y: number;
};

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

export function hasOrnamentCollision(
	x: number,
	y: number,
	ornaments: TreePosition[]
): boolean {
	const minimumDistanceSquared = MIN_ORNAMENT_SEPARATION ** 2;

	return ornaments.some((ornament) => {
		const deltaX =
			(x - ornament.position_x) * TREE_LOGICAL_WIDTH;
		const deltaY =
			(y - ornament.position_y) * TREE_LOGICAL_HEIGHT;

		return deltaX ** 2 + deltaY ** 2 < minimumDistanceSquared;
	});
}
