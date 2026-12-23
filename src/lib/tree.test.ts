import { describe, expect, it } from "vitest";
import {
	hasOrnamentCollision,
	isInsideTree,
	MIN_ORNAMENT_SEPARATION,
	TREE_LOGICAL_HEIGHT,
	TREE_LOGICAL_WIDTH
} from "./tree";

describe("tree placement validation", () => {
	it("accepts the centre of the tree", () => {
		expect(isInsideTree(0.5, 0.5)).toBe(true);
	});

	it("accepts points near both sides of the crown", () => {
		expect(isInsideTree(0.4, 0.08)).toBe(true);
		expect(isInsideTree(0.6, 0.08)).toBe(true);
	});

	it("rejects points outside the vertical range", () => {
		expect(isInsideTree(0.5, 0.079)).toBe(false);
		expect(isInsideTree(0.5, 0.911)).toBe(false);
	});

	it("rejects points outside the horizontal bounds", () => {
		expect(isInsideTree(0.09, 0.5)).toBe(false);
		expect(isInsideTree(0.91, 0.5)).toBe(false);
	});

	it("rejects points outside the sloping silhouette", () => {
		expect(isInsideTree(0.2, 0.08)).toBe(false);
		expect(isInsideTree(0.85, 0.2)).toBe(false);
	});

	it("accepts points on the calculated silhouette boundary", () => {
		const y = 0.5;
		const normalizedHeight = (y - 0.08) / 0.83;
		const halfWidth = 0.1 + normalizedHeight * 0.39;

		expect(isInsideTree(0.5 - halfWidth, y)).toBe(true);
		expect(isInsideTree(0.5 + halfWidth, y)).toBe(true);
	});

	it("rejects non-finite coordinates", () => {
		expect(isInsideTree(Number.NaN, 0.5)).toBe(false);
		expect(isInsideTree(0.5, Number.NaN)).toBe(false);
		expect(isInsideTree(Infinity, 0.5)).toBe(false);
		expect(isInsideTree(0.5, -Infinity)).toBe(false);
	});

	it("rejects overlapping ornament footprints", () => {
		expect(
			hasOrnamentCollision(0.52, 0.5, [
				{ position_x: 0.5, position_y: 0.5 }
			])
		).toBe(true);
	});

	it("accepts ornaments at the minimum logical separation", () => {
		expect(
			hasOrnamentCollision(
				0.5 + MIN_ORNAMENT_SEPARATION / TREE_LOGICAL_WIDTH,
				0.5,
				[{ position_x: 0.5, position_y: 0.5 }]
			)
		).toBe(false);
	});

	it("measures normalized positions in the tree artwork's aspect ratio", () => {
		const existing = [{ position_x: 0.5, position_y: 0.5 }];

		expect(hasOrnamentCollision(0.6, 0.5, existing)).toBe(true);
		expect(hasOrnamentCollision(0.5, 0.6, existing)).toBe(false);
		expect(TREE_LOGICAL_HEIGHT / TREE_LOGICAL_WIDTH).toBe(1.5);
	});

	it("keeps tree-boundary positions valid while rejecting points beyond it", () => {
		const y = 0.5;
		const halfWidth = 0.1 + ((y - 0.08) / 0.83) * 0.39;
		const edgeX = 0.5 - halfWidth;

		expect(isInsideTree(edgeX, y)).toBe(true);
		expect(isInsideTree(edgeX - 0.001, y)).toBe(false);
		expect(
			hasOrnamentCollision(edgeX, y, [
				{ position_x: 0.5, position_y: 0.5 }
			])
		).toBe(false);
	});
});
