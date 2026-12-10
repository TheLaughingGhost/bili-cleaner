(() => {
	const KEY = "bc-theme-mode";
	const apply = (mode, darkMode) => {
		const prefersDark =
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-color-scheme: dark)").matches;
		const effective =
			mode === "light"
				? "light"
				: mode === "dark"
					? "dark"
					: mode === "system"
						? prefersDark
							? "dark"
							: "light"
						: darkMode === false
							? "light"
							: prefersDark
								? "dark"
								: "light";
		const root = document.documentElement;
		if (root) {
			root.setAttribute("data-theme", effective);
			root.style.colorScheme = effective;
		}
	};

	let cached = null;
	try {
		cached = window.localStorage.getItem(KEY);
	} catch {
		// Ignore storage access errors in restricted contexts
	}

	if (cached === "light" || cached === "dark" || cached === "system") {
		apply(cached, undefined);
		return;
	}

	apply("system", undefined);

	// First open on a fresh profile: reconcile from chrome.storage.sync as early as possible
	try {
		if (typeof chrome !== "undefined" && chrome.storage?.sync?.get) {
			chrome.storage.sync.get(["themeMode", "darkMode"], (res) => {
				if (!res) return;
				const mode =
					res.themeMode === "light" || res.themeMode === "dark" || res.themeMode === "system"
						? res.themeMode
						: res.darkMode === false
							? "light"
							: "system";
				try {
					window.localStorage.setItem(KEY, mode);
				} catch {
					// Ignore storage errors
				}
				apply(mode, res.darkMode);
			});
		}
	} catch {
		// Ignore storage access errors
	}
})();
