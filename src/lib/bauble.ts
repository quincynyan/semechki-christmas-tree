export type BaublePosition = {
	col: number;
	row: number;
};

export function getBaublePosition(index: number): BaublePosition {
	return {
		col: index % 7,
		row: Math.floor(index / 7)
	};
}

export function getBaubleImageNumber(col: number, row: number) {
	return col + row * 7 + 1;
}
