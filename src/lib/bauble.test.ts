import { describe, expect, it } from "vitest";
import { getBaubleImageNumber, getBaublePosition } from "./bauble";

describe("bauble sprite mapping", () => {
	it("maps all eight choices to the matching PNG numbers", () => {
		for (let index = 0; index < 8; index++) {
			const position = getBaublePosition(index);
			expect(getBaubleImageNumber(position.col, position.row)).toBe(
				index + 1
			);
		}
	});

	it("maps the eighth bauble into valid database sprite coordinates", () => {
		expect(getBaublePosition(7)).toEqual({ col: 0, row: 1 });
	});
});
