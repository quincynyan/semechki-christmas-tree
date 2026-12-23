import { describe, expect, it } from "vitest";
import { isInsideTree } from "./tree";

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
});
