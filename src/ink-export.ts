// Capture screen geometry before the asynchronous content renderer runs.
// Pan and zoom affect both the ink and its target, so subtract the target
// origin and convert screen pixels to the actual exported pixel dimensions.
type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
type Matrix = Pick<DOMMatrix, 'a' | 'b' | 'c' | 'd' | 'e' | 'f'>;

export interface InkSnapshot {
	bounds: Box;
	strokes: {
		transform: Matrix;
		points: ReadonlyArray<readonly [number, number]>;
		color: string;
		weight: number;
	}[];
}

export function inkTransform(bounds: Box, transform: Matrix, width: number, height: number) {
	if (!bounds.width || !bounds.height || !width || !height) throw new Error('Empty export area');
	const sx = width / bounds.width;
	const sy = height / bounds.height;
	const { a, b, c, d, e, f } = transform;
	return [a * sx, b * sy, c * sx, d * sy, (e - bounds.left) * sx, (f - bounds.top) * sy] as const;
}

export function drawInk(canvas: HTMLCanvasElement, ink: InkSnapshot): void {
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas unavailable');
	ctx.save();
	try {
		ctx.lineCap = ctx.lineJoin = 'round';
		for (const stroke of ink.strokes) {
			ctx.setTransform(...inkTransform(ink.bounds, stroke.transform, canvas.width, canvas.height));
			ctx.strokeStyle = stroke.color;
			ctx.lineWidth = stroke.weight;
			ctx.beginPath();
			for (const [x, y] of stroke.points) ctx.lineTo(x, y);
			ctx.stroke();
		}
	} finally {
		ctx.restore();
	}
}
