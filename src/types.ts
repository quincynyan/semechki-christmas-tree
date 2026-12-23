export type Ornament = {
	id: string;
	sprite_col: number;
	sprite_row: number;
	position_x: number;
	position_y: number;
	author?: string | null;
	message?: string | null;
	created_at?: string;
};

export type TreeResponse = {
	server_time: string;
	revealed: boolean;
	reveal_at: string;
	submissions_open: boolean;
	ornaments: Ornament[];
};
