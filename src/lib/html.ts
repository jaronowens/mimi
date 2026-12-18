const ENTITIES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};

/* Escapes text for use inside HTML or a quoted attribute. GLightbox inserts captions as HTML, so names go through this. */
export const escapeHTML = (text: string): string => text.replace(/[&<>"']/g, (c) => ENTITIES[c]);
