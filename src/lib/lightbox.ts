import type { Attachment } from 'svelte/attachments';
import type GLightboxFactory from 'glightbox';
// A relative path, because plyr's package exports don't list its sprite. Vite serves it in dev and bundles it in builds.
import plyrSprite from '../../node_modules/plyr/dist/plyr.svg?url';

type GLightboxInstance = ReturnType<typeof GLightboxFactory>;
type GLightboxPlyrOptions = NonNullable<Parameters<typeof GLightboxFactory>[0]['plyr']>;

/*
 * GLightbox and Plyr, loaded once, when the first grid mounts. GLightbox plays videos with Plyr and, by default, fetches
 * it from cdn.plyr.io. Before fetching, it checks for window.Plyr, so Plyr is bundled from the plyr package instead and
 * set there: GLightbox then never requests anything. Its CSS is imported here for the same reason (GLightbox skips its
 * CSS too once window.Plyr exists).
 */
let loading: Promise<typeof GLightboxFactory> | undefined;
const load = () =>
	(loading ??= Promise.all([
		import('glightbox'),
		import('plyr'),
		import('glightbox/dist/css/glightbox.min.css'),
		import('plyr/dist/plyr.css')
	]).then(([glightbox, plyr]) => {
		(window as unknown as { Plyr: unknown }).Plyr = plyr.default;
		return glightbox.default;
	}));

/*
 * GLightbox's plyr option. js and css: GLightbox calls its asset loader with these before checking window.Plyr, and
 * logs an error if they're missing; they are never fetched. config: Plyr's own defaults also point at cdn.plyr.io, for
 * its icon sprite and for the blank video it loads to stop a download when a player is destroyed (on closing the
 * lightbox). An empty data: URL stops the download just as well, without a request.
 */
const PLYR_OPTIONS = {
	js: 'bundled:plyr.js',
	css: 'bundled:plyr.css',
	config: { iconUrl: plyrSprite, blankVideo: 'data:,' }
};

/*
 * One GLightbox gallery for the links marked `.glightbox` with `data-gallery="<galleryID>"`. GLightbox builds slides only
 * when one is opened, so nothing is rendered for it before a click.
 *
 *   const lb = createLightbox(id);
 *   <div {@attach lb.attach(() => items)}>   (re-creates the gallery when the items change)
 *   beforeNavigate(lb.close)
 */
export function createLightbox(galleryID: string) {
	let current: GLightboxInstance | null = null;

	const attach =
		(track: () => unknown): Attachment =>
		() => {
			// Reading the items here makes Svelte tear the gallery down and build it again when they change. Re-creating is
			// as cheap as reload(): no slides exist until a click.
			track();
			let instance: GLightboxInstance | null = null;
			let torndown = false;

			load().then((GLightbox) => {
				if (torndown) return;
				instance = GLightbox({
					selector: `.glightbox[data-gallery="${galleryID}"]`,
					touchNavigation: true,
					// Stops at the ends of the current grid page
					loop: false,
					// GLightbox's types list only some Plyr settings, but it hands config to Plyr as-is
					plyr: PLYR_OPTIONS as GLightboxPlyrOptions
				});
				current = instance;
			});

			return () => {
				torndown = true;
				if (instance) {
					instance.destroy();
					if (current === instance) current = null;
				}
			};
		};

	return {
		attach,
		/** Closes the lightbox if it is open. */
		close: () => {
			current?.close();
		}
	};
}
