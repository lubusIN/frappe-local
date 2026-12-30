import { createApp } from 'vue';
import 'frappe-ui/style.css';

const renderFatalScreen = (title: string, detail: unknown): void => {
	const target = document.getElementById('app');
	if (!target) {
		return;
	}

	const detailText = detail instanceof Error ? `${detail.message}\n\n${detail.stack ?? ''}` : String(detail);

	const section = document.createElement('section');
	section.className = 'max-w-[860px] mx-auto my-10 p-5 rounded-6 border border-outline-red-3 bg-surface-red-2 text-ink-red-7 font-sans';

	const heading = document.createElement('h1');
	heading.className = 'm-0 mb-2.5 text-lg-semibold';
	heading.textContent = title;

	const description = document.createElement('p');
	description.className = 'm-0 mb-3.5 text-[13px] leading-relaxed';
	description.textContent = 'The renderer crashed before it could render the app shell.';

	const pre = document.createElement('pre');
	pre.className = 'select-text m-0 p-3 rounded-6 bg-surface-base border border-outline-red-3 whitespace-pre-wrap break-words text-xs leading-snug';
	pre.textContent = detailText;

	section.append(heading, description, pre);
	target.replaceChildren(section);
};

const bootstrapRenderer = async (): Promise<void> => {
	let mounted = false;
	let fatalShown = false;
	let app: ReturnType<typeof createApp> | null = null;

	const showStartupFatal = (title: string, error: unknown): void => {
		if (fatalShown) return;
		fatalShown = true;
		if (mounted && app) {
			try {
				app.unmount();
			} catch {
				// Best-effort teardown before replacing the mount node
			}
			mounted = false;
		}
		renderFatalScreen(title, error);
	};

	try {
		const [{ default: App }, { default: router }] = await Promise.all([
			import('@frappe-local/renderer/App.vue'),
			import('@frappe-local/renderer/router'),
		]);

		app = createApp(App);

		app.config.errorHandler = (error) => {
			console.error('[renderer] vue error', error);
			if (!mounted) {
				showStartupFatal('Renderer Runtime Error', error);
			}
		};

		window.addEventListener('error', (event) => {
			console.error('[renderer] window error', event.error ?? event.message);
			if (!mounted) {
				showStartupFatal('Renderer Window Error', event.error ?? event.message);
			}
		});

		window.addEventListener('unhandledrejection', (event) => {
			console.error('[renderer] unhandled rejection', event.reason);
			if (!mounted) {
				showStartupFatal('Renderer Promise Rejection', event.reason);
			}
		});

		app.use(router).mount('#app');
		mounted = true;
	} catch (error) {
		console.error('[renderer] bootstrap failed', error);
		showStartupFatal('Renderer Startup Failure', error);
	}
};

void bootstrapRenderer();
