import type { TreeResponse } from "../types";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isBackendConfigured() {
	return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

async function rpc<T>(functionName: string, body: Record<string, unknown> = {}): Promise<T> {
	if (!isBackendConfigured()) {
		throw new Error("The shared tree is not connected yet. Supabase setup is still required.");
	}

	const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${functionName}`, {
		method: "POST",
		headers: {
			apikey: SUPABASE_ANON_KEY!,
			Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
	});

	if (!response.ok) {
		let message = "The server could not complete that request.";
		try {
			const payload = await response.json() as { message?: string; error?: string };
			message = payload.message ?? payload.error ?? message;
		} catch {
			// Keep the stable fallback message.
		}
		throw new Error(message);
	}

	return response.json() as Promise<T>;
}

export async function getTree(): Promise<TreeResponse> {
	const response = await rpc<TreeResponse | TreeResponse[]>("get_tree_ornaments");
	return Array.isArray(response) ? response[0] : response;
}

export async function submitWish(input: {
	displayName: string;
	message: string;
	spriteCol: number;
	spriteRow: number;
	positionX: number;
	positionY: number;
}) {
	return rpc<{ id: string }>("submit_wish", {
		p_display_name: input.displayName,
		p_message: input.message,
		p_sprite_col: input.spriteCol,
		p_sprite_row: input.spriteRow,
		p_position_x: input.positionX,
		p_position_y: input.positionY,
	});
}
