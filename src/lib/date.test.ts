import { describe, expect, it } from "vitest";
import {
	REVEAL_ISO,
	getCountdownParts,
	isRevealed,
	validateDisplayName,
	validateWish
} from "./date";

describe("reveal timing", () => {
	const revealTime = Date.parse(REVEAL_ISO);

	it("is not revealed one millisecond before the deadline", () => {
		expect(isRevealed(REVEAL_ISO, revealTime - 1)).toBe(false);
	});

	it("is revealed exactly at the deadline", () => {
		expect(isRevealed(REVEAL_ISO, revealTime)).toBe(true);
	});

	it("returns zero countdown after the deadline", () => {
		expect(getCountdownParts(REVEAL_ISO, revealTime + 1)).toEqual({
			days: 0,
			hours: 0,
			minutes: 0,
			seconds: 0
		});
	});

	it("calculates a one-day countdown", () => {
		expect(getCountdownParts(REVEAL_ISO, revealTime - 86_400_000)).toEqual({
			days: 1,
			hours: 0,
			minutes: 0,
			seconds: 0
		});
	});
});

describe("display name validation", () => {
	it("accepts a normal name", () => {
		expect(validateDisplayName("Quincy")).toBe(true);
	});

	it("trims surrounding whitespace", () => {
		expect(validateDisplayName("  Quincy  ")).toBe(true);
	});

	it("rejects empty and whitespace-only names", () => {
		expect(validateDisplayName("")).toBe(false);
		expect(validateDisplayName("   ")).toBe(false);
	});

	it("trims ECMAScript whitespace, including tabs, line breaks, and Unicode spaces", () => {
		const whitespace =
			"\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680" +
			"\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a" +
			"\u2028\u2029\u202f\u205f\u3000\ufeff";
		expect(validateDisplayName(whitespace)).toBe(false);
		expect(validateDisplayName(`${whitespace}A${whitespace}`)).toBe(true);
	});

	it("accepts 32 Unicode code points", () => {
		expect(validateDisplayName("😀".repeat(32))).toBe(true);
	});

	it("rejects 33 Unicode code points", () => {
		expect(validateDisplayName("😀".repeat(33))).toBe(false);
	});
});

describe("wish validation", () => {
	it("accepts a normal wish", () => {
		expect(validateWish("Merry Christmas!")).toBe(true);
	});

	it("rejects empty and whitespace-only wishes", () => {
		expect(validateWish("")).toBe(false);
		expect(validateWish("   ")).toBe(false);
	});

	it("trims ECMAScript whitespace, including tabs, line breaks, and Unicode spaces", () => {
		const whitespace =
			"\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680" +
			"\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a" +
			"\u2028\u2029\u202f\u205f\u3000\ufeff";
		expect(validateWish(whitespace)).toBe(false);
		expect(validateWish(`${whitespace}A${whitespace}`)).toBe(true);
	});

	it("accepts 1024 Unicode code points", () => {
		expect(validateWish("🎄".repeat(1024))).toBe(true);
	});

	it("rejects 1025 Unicode code points", () => {
		expect(validateWish("🎄".repeat(1025))).toBe(false);
	});
});
