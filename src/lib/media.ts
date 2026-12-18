import type { MediaNode, MediaNodeWithFile } from '@mimi/api-types';

/* Whether a media node has a file, local or loaned from Hydrus. Narrows its file fields to non-null. */
export const hasFile = (node: MediaNode): node is MediaNodeWithFile => node.fileSource !== null;
