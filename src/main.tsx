import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import SemechkiChristmasTree from "./SemechkiChristmasTree";

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<SemechkiChristmasTree />
	</StrictMode>
);
