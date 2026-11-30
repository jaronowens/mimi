/** One entry from the Express `GET /media` endpoint. */
export interface Media {
	id: number;
	name: string;
	width: number;
	height: number;
	extension: string;
	is_video: number;
	source: string;
	tags: string[] | null;
	imageURL: string;
	imageHash: string;
	previewURL: string;
}
