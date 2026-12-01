/** Thrown for invalid content, settings or presets. The display is left unchanged. */
export class DotMatrixError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DotMatrixError';
	}
}
