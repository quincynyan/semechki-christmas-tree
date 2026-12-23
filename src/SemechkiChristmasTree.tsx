import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { submitWish } from "./lib/api";
import { useTree } from "./hooks/useTree";
import {
	getCountdownParts,
	REVEAL_ISO,
	validateDisplayName,
	validateWish
} from "./lib/date";
import type { Ornament } from "./types";
import "./App.css";
import { hasOrnamentCollision, isInsideTree } from "./lib/tree";
import { getBaubleImageNumber, getBaublePosition } from "./lib/bauble";

const BACKGROUND_SNOW = Array.from({ length: 72 }, (_, i) => ({
	x: `${(i * 43 + 13) % 100}%`,
	size: `${8 + ((i * 7) % 5)}px`,
	opacity: 0.45 + ((i * 13) % 40) / 100,
	duration: `${18 + ((i * 11) % 11)}s`,
	delay: `${-((i * 7) % 28)}s`,
	drift: `${((i * 17) % 101) - 50}px`
}));

const FOREGROUND_SNOW = Array.from({ length: 175 }, (_, i) => ({
	x: `${(i * 29 + 7) % 100}%`,
	size: `${2 + ((i * 3) % 3)}px`,
	opacity: 0.55 + ((i * 11) % 35) / 100,
	duration: `${8 + ((i * 5) % 9)}s`,
	delay: `${-((i * 3) % 16)}s`,
	drift: `${((i * 19) % 71) - 35}px`
}));

type WishDialogProps = {
	open: boolean;
	onClose: () => void;
	onSubmitted: () => Promise<boolean>;
	submissionsOpen: boolean;
	ornaments: Ornament[];
};

const BAUBLE_CHOICES = Array.from({ length: 8 }, (_, index) =>
	getBaublePosition(index)
);

const PRESENTS = [
	{ col: 1, row: 1, left: 10, bottom: 43, size: 12, zIndex: 1 },
	{ col: 4, row: 2, left: 26, bottom: 55, size: 13, zIndex: 1 },
	{ col: 3, row: 0, left: 32, bottom: 0.08, size: 17, zIndex: 1 },
	{ col: 2, row: 3, left: 56, bottom: 57, size: 12, zIndex: 1 },
	{ col: 5, row: 1, left: 71, bottom: 45, size: 13, zIndex: 1 },
	{ col: 6, row: 2, left: 84, bottom: 54, size: 12, zIndex: 1 },
	{ col: 0, row: 0, left: 0, bottom: 23, size: 17, zIndex: 2 },
	{ col: 5, row: 2, left: 14, bottom: 31, size: 15, zIndex: 2 },
	{ col: 2, row: 1, left: 28, bottom: 19, size: 16, zIndex: 2 },
	{ col: 1, row: 3, left: 50, bottom: 0.4, size: 18, zIndex: 4 },
	{ col: 6, row: 0, left: 56, bottom: 21, size: 15, zIndex: 2 },
	{ col: 3, row: 2, left: 70, bottom: 29, size: 16, zIndex: 2 },
	{ col: 4, row: 1, left: 84, bottom: 20, size: 15, zIndex: 2 },
	{ col: 4, row: 3, left: 7, bottom: 1, size: 20, zIndex: 3 },
	{ col: 0, row: 2, left: 24, bottom: 6, size: 19, zIndex: 3 },
	{ col: 5, row: 3, left: 41, bottom: 0, size: 21, zIndex: 3 },
	{ col: 2, row: 0, left: 59, bottom: 9, size: 19, zIndex: 3 },
	{ col: 1, row: 2, left: 77, bottom: 2, size: 20, zIndex: 3 }
];
const TREE_CENTER_PERCENT = 50;
const FRONT_PRESENT_THRESHOLD_PERCENT = 10;

function isForegroundPresent(present: (typeof PRESENTS)[number]) {
	const horizontalCenter = present.left + present.size / 2;
	return (
		Math.abs(horizontalCenter - TREE_CENTER_PERCENT) <=
		FRONT_PRESENT_THRESHOLD_PERCENT
	);
}

function BaubleSprite({
	col,
	row,
	className = ""
}: {
	col: number;
	row: number;
	className?: string;
}) {
	return (
		<img
			className={`bauble-sprite ${className}`}
			src={`/assets/baubles/bauble${getBaubleImageNumber(col, row)}.png`}
			alt=""
			aria-hidden="true"
			draggable={false}
		/>
	);
}

function Countdown({
	revealAt,
	serverOffset
}: {
	revealAt: string;
	serverOffset: number | null;
}) {
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, []);

	const estimatedServerNow = now + (serverOffset ?? 0);
	const parts = getCountdownParts(revealAt, estimatedServerNow);
	return (
		<div
			className="countdown"
			aria-label={`Countdown: ${parts.days} days, ${parts.hours} hours, ${parts.minutes} minutes, ${parts.seconds} seconds`}
		>
			{(["days", "hours", "minutes", "seconds"] as const).map((unit) => (
				<div className="countdown-unit" key={unit}>
					<strong>{String(parts[unit]).padStart(2, "0")}</strong>
					<span>{unit}</span>
				</div>
			))}
		</div>
	);
}

function TreeLayer({
	col,
	row = 0,
	className = ""
}: {
	col: number;
	row?: number;
	className?: string;
}) {
	return (
		<span
			className={`tree-sprite ${className}`}
			style={
				{
					"--col": col,
					"--row": row
				} as React.CSSProperties
			}
			aria-hidden="true"
		/>
	);
}

function PresentSprite({
	col,
	row,
	left,
	bottom,
	size,
	zIndex
}: {
	col: number;
	row: number;
	left: number;
	bottom: number;
	size: number;
	zIndex: number;
}) {
	return (
		<span
			className="present-sprite"
			style={
				{
					"--col": col,
					"--row": row,
					left: `${left}%`,
					bottom: `${bottom}%`,
					width: `${size}%`,
					zIndex
				} as React.CSSProperties
			}
		/>
	);
}

function WishDialog({
	open,
	onClose,
	onSubmitted,
	submissionsOpen,
	ornaments
}: WishDialogProps) {
	const [step, setStep] = useState<1 | 2>(1);
	const [displayName, setDisplayName] = useState("");
	const [wish, setWish] = useState("");
	const [selectedBauble, setSelectedBauble] = useState(BAUBLE_CHOICES[0]);
	const [position, setPosition] = useState<{ x: number; y: number } | null>(
		null
	);
	const [error, setError] = useState("");
	const [status, setStatus] = useState("");
	const [loading, setLoading] = useState(false);
	const [saved, setSaved] = useState(false);
	const [refreshingPlacement, setRefreshingPlacement] = useState(false);
	const [placementRefreshError, setPlacementRefreshError] = useState(false);
	const dialogRef = useRef<HTMLDialogElement>(null);
	const onCloseRef = useRef(onClose);

	useLayoutEffect(() => {
		onCloseRef.current = onClose;
	}, [onClose]);

	useLayoutEffect(() => {
		if (!open) return;
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (!dialog.open) dialog.showModal();
		const onCancel = (event: Event) => {
			event.preventDefault();
			onCloseRef.current();
		};
		dialog.addEventListener("cancel", onCancel);
		return () => {
			dialog.removeEventListener("cancel", onCancel);
			if (dialog.open) dialog.close();
		};
	}, [open]);

	useEffect(() => {
		if (!open || step !== 2) return;

		let active = true;
		void onSubmitted().then(
			(success) => {
				if (!active) return;
				setRefreshingPlacement(false);
				setPlacementRefreshError(!success);
			},
			() => {
				if (!active) return;
				setRefreshingPlacement(false);
				setPlacementRefreshError(true);
			}
		);

		return () => {
			active = false;
		};
	}, [open, step, onSubmitted]);

	const submit = async () => {
		setError("");
		setStatus("");
		if (saved) return;
		if (!validateDisplayName(displayName)) {
			setError("Display name must be 1–32 characters.");
			return;
		}
		if (!validateWish(wish)) {
			setError("Wish must be 1–1024 characters.");
			return;
		}
		if (!position) {
			setError("Choose a spot on the tree.");
			return;
		}
		if (hasOrnamentCollision(position.x, position.y, ornaments)) {
			setPosition(null);
			setError(
				"That spot is too close to another bauble. Choose a different spot."
			);
			return;
		}

		setLoading(true);
		try {
			await submitWish({
				displayName: displayName.trim(),
				message: wish.trim(),
				spriteCol: selectedBauble.col,
				spriteRow: selectedBauble.row,
				positionX: position.x,
				positionY: position.y
			});
		} catch (caught) {
			setError(
				caught instanceof Error
					? caught.message
					: "Could not save the wish."
			);
			setLoading(false);
			return;
		}

		setSaved(true);
		try {
			if (await onSubmitted()) {
				onClose();
			} else {
				setStatus(
					"Your wish was saved, but the tree could not be refreshed. Reload the page to see it."
				);
			}
		} catch {
			setStatus(
				"Your wish was saved, but the tree could not be refreshed. Reload the page to see it."
			);
		} finally {
			setLoading(false);
		}
	};

	const choosePosition = (x: number, y: number) => {
		if (refreshingPlacement || placementRefreshError) return;
		if (!isInsideTree(x, y)) {
			setPosition(null);
			setError("That spot is outside the tree.");
			return;
		}
		if (hasOrnamentCollision(x, y, ornaments)) {
			setPosition(null);
			setError(
				"That spot is too close to another bauble. Choose a different spot."
			);
			return;
		}

		setPosition({ x, y });
		setError("");
	};

	if (!open) return null;

	return (
		<dialog
			id="wish-dialog"
			ref={dialogRef}
			className="wish-dialog"
			aria-labelledby="wish-title"
			aria-modal="true"
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					onCloseRef.current();
				}
			}}
			onClick={(event) => {
				if (event.target === event.currentTarget) onClose();
			}}
		>
			<div className="dialog-shell">
				<header className="dialog-header">
					<div>
						<h2 id="wish-title">
							{step === 1 ? "Write a wish" : "Hang your ornament"}
						</h2>
					</div>
					<button
						className="icon-button"
						type="button"
						onClick={onClose}
						aria-label="Close dialog"
					>
						×
					</button>
				</header>

				{step === 1 ? (
					<div className="dialog-body">
						<label>
							<span>Display name</span>
							<input
								value={displayName}
								onChange={(event) =>
									setDisplayName(event.target.value)
								}
								placeholder="How should we know you?"
							/>
							<small>
								{Array.from(displayName.trim()).length}/32
							</small>
						</label>
						<label>
							<span>Your Christmas wish</span>
							<textarea
								value={wish}
								onChange={(event) =>
									setWish(event.target.value)
								}
								rows={5}
								placeholder="Write something from the heart..."
							/>
							<small>{Array.from(wish.trim()).length}/1024</small>
						</label>
						<fieldset>
							<legend>Choose a bauble</legend>
							<div className="bauble-grid">
								{BAUBLE_CHOICES.map((bauble) => {
									const imageNumber = getBaubleImageNumber(
										bauble.col,
										bauble.row
									);
									const isSelected =
										selectedBauble.col === bauble.col &&
										selectedBauble.row === bauble.row;
									return (
										<button
											key={imageNumber}
											type="button"
											className={`bauble-choice ${isSelected ? "selected" : ""}`}
											onClick={() =>
												setSelectedBauble(bauble)
											}
											aria-label={`Bauble ${imageNumber}`}
											aria-pressed={isSelected}
										>
											<BaubleSprite
												col={bauble.col}
												row={bauble.row}
											/>
										</button>
									);
								})}
							</div>
						</fieldset>
						{error && (
							<p className="form-error" role="alert">
								{error}
							</p>
						)}
						<div className="dialog-actions">
							<button
								className="secondary-button"
								type="button"
								onClick={onClose}
							>
								Cancel
							</button>
							<button
								className="primary-button"
								type="button"
								onClick={() => {
									setError("");
									if (!validateDisplayName(displayName)) {
										setError(
											"Display name must be 1–32 characters."
										);
										return;
									}
									if (!validateWish(wish)) {
										setError(
											"Wish must be 1–1024 characters."
										);
										return;
									}
									setRefreshingPlacement(true);
									setPlacementRefreshError(false);
									setStep(2);
								}}
								disabled={!submissionsOpen}
							>
								Choose a spot
							</button>
						</div>
					</div>
				) : (
					<div className="dialog-body placement-body">
						<p className="placement-help">
							Tap or click inside the tree to place your bauble.
						</p>
						<div
							className="placement-tree"
							aria-disabled={
								refreshingPlacement || placementRefreshError
							}
							onClick={(event) => {
								const rect =
									event.currentTarget.getBoundingClientRect();
								const x =
									(event.clientX - rect.left) / rect.width;
								const y =
									(event.clientY - rect.top) / rect.height;
								choosePosition(x, y);
							}}
							role="button"
							tabIndex={0}
							aria-label="Choose a position on the Christmas tree"
							onKeyDown={(event) => {
								if (
									event.key === "Enter" ||
									event.key === " "
								) {
									event.preventDefault();
									choosePosition(0.5, 0.5);
								}
							}}
						>
							<TreeLayer col={1} />
							<TreeLayer col={2} />
							<TreeLayer col={5} />
							{ornaments.map((ornament) => (
								<PlacementOrnament
									key={ornament.id}
									ornament={ornament}
								/>
							))}
							{position && (
								<span
									className="placement-preview"
									style={{
										left: `${position.x * 100}%`,
										top: `${position.y * 100}%`
									}}
								>
									<BaubleSprite
										col={selectedBauble.col}
										row={selectedBauble.row}
									/>
								</span>
							)}
						</div>
						{refreshingPlacement && (
							<p className="placement-help" role="status">
								Refreshing shared ornaments…
							</p>
						)}
						{placementRefreshError && (
							<p className="form-error" role="alert">
								Could not refresh the shared tree. Close and
								reopen this dialog to try again.
							</p>
						)}
						{error && (
							<p className="form-error" role="alert">
								{error}
							</p>
						)}
						{status && <p role="status">{status}</p>}
						<div className="dialog-actions">
							<button
								className="secondary-button"
								type="button"
								onClick={() => (saved ? onClose() : setStep(1))}
							>
								{saved ? "Close" : "Back"}
							</button>
							<button
								className="primary-button"
								type="button"
								onClick={submit}
								disabled={
									loading ||
									refreshingPlacement ||
									placementRefreshError ||
									!position ||
									saved
								}
							>
								{loading
									? "Hanging…"
									: saved
										? "Saved"
										: "Hang ornament"}
							</button>
						</div>
					</div>
				)}
			</div>
		</dialog>
	);
}

function Ornament({
	ornament,
	onOpen
}: {
	ornament: Ornament;
	onOpen: (ornament: Ornament) => void;
}) {
	const tooltipId = `ornament-tooltip-${ornament.id}`;
	const authorLabel = ornament.author;

	return (
		<button
			type="button"
			className="ornament"
			style={{
				left: `${ornament.position_x * 100}%`,
				top: `${ornament.position_y * 100}%`
			}}
			onClick={() => onOpen(ornament)}
			aria-label={
				authorLabel
					? `Open wish from ${authorLabel}`
					: "Mystery Christmas ornament"
			}
			aria-describedby={authorLabel ? tooltipId : undefined}
		>
			<BaubleSprite col={ornament.sprite_col} row={ornament.sprite_row} />
			{authorLabel && (
				<span
					className="ornament-tooltip"
					id={tooltipId}
					role="tooltip"
				>
					{authorLabel}
				</span>
			)}
		</button>
	);
}

function PlacementOrnament({ ornament }: { ornament: Ornament }) {
	const tooltipId = `placement-tooltip-${ornament.id}`;

	return (
		<span
			className="ornament placement-ornament"
			role="img"
			tabIndex={0}
			style={{
				left: `${ornament.position_x * 100}%`,
				top: `${ornament.position_y * 100}%`
			}}
			aria-label={`Existing bauble from ${ornament.author}`}
			aria-describedby={tooltipId}
			onKeyDown={(event) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					event.stopPropagation();
				}
			}}
		>
			<BaubleSprite col={ornament.sprite_col} row={ornament.sprite_row} />
			<span className="ornament-tooltip" id={tooltipId} role="tooltip">
				{ornament.author}
			</span>
		</span>
	);
}

function Archive({
	ornaments,
	revealed
}: {
	ornaments: Ornament[];
	revealed: boolean;
}) {
	if (!revealed) return null;
	if (ornaments.length === 0)
		return (
			<section className="archive" aria-labelledby="archive-title">
				<header className="archive-header">
					<p className="eyebrow">Christmas archive</p>
					<h2 id="archive-title">Everyone's wishes</h2>
				</header>
				<p className="archive-empty">
					No wishes are in the archive yet.
				</p>
			</section>
		);
	return (
		<section className="archive" aria-labelledby="archive-title">
			<header className="archive-header">
				<p className="eyebrow">Christmas archive</p>
				<h2 id="archive-title">Everyone's wishes</h2>
			</header>
			<div className="wish-grid">
				{ornaments.map((ornament) => (
					<article className="wish-card" key={ornament.id}>
						<BaubleSprite
							col={ornament.sprite_col}
							row={ornament.sprite_row}
						/>
						<div>
							<h3>{ornament.author ?? "Семечки friend"}</h3>
							<p>{ornament.message ?? ""}</p>
						</div>
					</article>
				))}
			</div>
		</section>
	);
}

function SemechkiChristmasTree() {
	const {
		ornaments,
		revealed,
		loading,
		error,
		refresh,
		submissionsOpen,
		serverOffset,
		revealAt
	} = useTree();
	const [dialogOpen, setDialogOpen] = useState(false);
	const [openedId, setOpenedId] = useState<string | null>(null);
	const revealDialogRef = useRef<HTMLDialogElement>(null);
	const opened = openedId
		? (ornaments.find((ornament) => ornament.id === openedId) ?? null)
		: null;
	const hasOpenedOrnament = opened !== null;
	const ornamentCount = useMemo(() => ornaments.length, [ornaments]);
	const modalOpen = dialogOpen || hasOpenedOrnament;

	useLayoutEffect(() => {
		const dialog = revealDialogRef.current;
		if (!hasOpenedOrnament || !dialog) return;
		const previouslyFocused = document.activeElement;
		if (!dialog.open) dialog.showModal();
		return () => {
			if (dialog?.open) dialog.close();
			if (
				previouslyFocused instanceof HTMLElement &&
				previouslyFocused.isConnected
			) {
				previouslyFocused.focus();
			}
		};
	}, [hasOpenedOrnament]);

	return (
		<main
			className={`christmas-page${revealed ? " is-revealed" : ""}${modalOpen ? " has-open-dialog" : ""}`}
		>
			<div className="aurora" aria-hidden="true" />
			<div className="snow snow-background" aria-hidden="true">
				{BACKGROUND_SNOW.slice(0, revealed ? 48 : 24).map(
					(flake, i) => (
						<span
							key={i}
							style={
								{
									"--snow-x": flake.x,
									"--snow-size": flake.size,
									"--snow-opacity": flake.opacity,
									"--snow-duration": flake.duration,
									"--snow-delay": flake.delay,
									"--snow-drift": flake.drift
								} as React.CSSProperties
							}
						/>
					)
				)}
			</div>
			<div className="snow snow-foreground" aria-hidden="true">
				{FOREGROUND_SNOW.slice(0, revealed ? 110 : 65).map(
					(flake, i) => (
						<span
							key={i}
							style={
								{
									"--snow-x": flake.x,
									"--snow-size": flake.size,
									"--snow-opacity": flake.opacity,
									"--snow-duration": flake.duration,
									"--snow-delay": flake.delay,
									"--snow-drift": flake.drift
								} as React.CSSProperties
							}
						/>
					)
				)}
			</div>

			<header className="topbar">
				<button
					className="archive-link"
					type="button"
					onClick={() =>
						document
							.getElementById("archive-title")
							?.scrollIntoView({ behavior: "smooth" })
					}
					disabled={!revealed}
				>
					Archive
				</button>
			</header>

			<section className="hero-section">
				<div className="title-section">
					<div className="title-block">
						<h1>
							<span>Семечки</span>
							<span className="title-latin">X-Mas Tree</span>
						</h1>
					</div>
				</div>

				<div
					className="tree-stage"
					aria-label={`Shared Christmas tree with ${ornamentCount} ornaments`}
				>
					<div className="tree-composition">
						<div className="tree-wrap">
							<div
								className="presents-under-tree"
								aria-hidden="true"
							>
								{PRESENTS.map((present, index) =>
									isForegroundPresent(present) ? null : (
										<PresentSprite
											key={`${present.col}-${present.row}-${index}`}
											{...present}
										/>
									)
								)}
							</div>
							<div className="tree-art">
								<TreeLayer col={1} />
								<TreeLayer col={2} />
								<TreeLayer col={5} />
							</div>
							<div
								className="presents-in-front"
								aria-hidden="true"
							>
								{PRESENTS.map((present, index) =>
									isForegroundPresent(present) ? (
										<PresentSprite
											key={`${present.col}-${present.row}-${index}`}
											{...present}
										/>
									) : null
								)}
							</div>
							<div className="ornament-layer">
								{ornaments.map((ornament) => (
									<Ornament
										key={ornament.id}
										ornament={ornament}
										onOpen={(selected) =>
											setOpenedId(selected.id)
										}
									/>
								))}
							</div>
							{loading && (
								<div className="tree-loading">
									Loading the tree…
								</div>
							)}
						</div>
					</div>
				</div>

				<div className="action-section">
					<div className="countdown-wrap">
						<p>
							{revealed
								? "The wishes are open"
								: "Until Christmas morning"}
						</p>
						{revealed ? (
							<div className="revealed-label">
								<span>✦</span> Merry Christmas <span>✦</span>
							</div>
						) : (
							<Countdown
								revealAt={revealAt ?? REVEAL_ISO}
								serverOffset={serverOffset}
							/>
						)}
					</div>

					{!revealed && (
						<button
							className="add-wish-button"
							type="button"
							onClick={() => setDialogOpen(true)}
							disabled={!submissionsOpen}
						>
							<span aria-hidden="true">✦</span>
							Add your wish
						</button>
					)}
					{revealed && (
						<button
							className="add-wish-button"
							type="button"
							onClick={() =>
								document
									.getElementById("archive-title")
									?.scrollIntoView({ behavior: "smooth" })
							}
						>
							Read the wishes
						</button>
					)}
				</div>

				{error && (
					<p className="connection-error" role="status">
						{error}
					</p>
				)}
			</section>

			<Archive ornaments={ornaments} revealed={revealed} />

			<footer>
				<p className="footer-credit">
					Made with{" "}
					<span className="footer-heart" aria-label="love">
						❤️
					</span>{" "}
					by{" "}
					<a
						href="https://github.com/quincynyan"
						target="_blank"
						rel="noopener noreferrer"
					>
						Quincy Nyan
					</a>{" "}
					on{" "}
					<a
						href="https://github.com/quincynyan/semechki-christmas-tree"
						target="_blank"
						rel="noopener noreferrer"
					>
						GitHub
					</a>
				</p>
				<p>
					Tree and present art by{" "}
					<a
						href="https://aliendrakon.itch.io/isometric-christmas-tree-and-presents"
						target="_blank"
						rel="noreferrer"
					>
						Alien Drakon
					</a>
					,{" "}
					<a
						href="https://creativecommons.org/licenses/by/4.0/"
						target="_blank"
						rel="noreferrer"
					>
						CC BY 4.0
					</a>
				</p>
			</footer>

			{dialogOpen && (
				<WishDialog
					open
					onClose={() => setDialogOpen(false)}
					onSubmitted={refresh}
					submissionsOpen={submissionsOpen}
					ornaments={ornaments}
				/>
			)}

			{opened && (
				<dialog
					ref={revealDialogRef}
					className="wish-dialog reveal-dialog"
					aria-modal="true"
					onKeyDown={(event) => {
						if (event.key === "Escape") {
							event.preventDefault();
							setOpenedId(null);
						}
					}}
					onCancel={(event) => {
						event.preventDefault();
						setOpenedId(null);
					}}
					onClick={(event) => {
						if (event.target === event.currentTarget) {
							setOpenedId(null);
						}
					}}
				>
					<div className="dialog-shell">
						<header className="dialog-header">
							<p className="eyebrow">
								{revealed
									? "A Christmas wish"
									: "Mystery ornament"}
							</p>
							<button
								className="icon-button"
								type="button"
								onClick={() => setOpenedId(null)}
								aria-label="Close wish"
							>
								×
							</button>
						</header>
						<div className="revealed-wish">
							<BaubleSprite
								col={opened.sprite_col}
								row={opened.sprite_row}
							/>
							{revealed ? (
								<>
									<h2>{opened.author ?? "Семечки friend"}</h2>
									<p>{opened.message ?? ""}</p>
								</>
							) : (
								<div className="tsundere-message">
									<h2>No peeking! Naughty!</h2>
									<p>
										It's not like I want you reading this
										before Christmas, baka!
									</p>
								</div>
							)}
						</div>
					</div>
				</dialog>
			)}
		</main>
	);
}

export default SemechkiChristmasTree;
