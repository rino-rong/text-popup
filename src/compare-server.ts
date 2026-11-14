// PlantUML's URL codec: raw DEFLATE, then six-bit digits in PlantUML order.
const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
export async function serverDiagramUrl(base: string, source: string, dark: boolean): Promise<string> {
 const url = new URL(base);
 if (!['https:', 'http:'].includes(url.protocol)) throw new Error('PlantUML 服务器地址无效');
 const compressed = new Blob([source]).stream().pipeThrough(new CompressionStream('deflate-raw'));
 const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
 let data = '';
 for (let i = 0; i < bytes.length; i += 3) {
  const n = (bytes[i]! << 16) | ((bytes[i+1] ?? 0) << 8) | (bytes[i+2] ?? 0);
  data += digits[(n >>> 18) & 63]! + digits[(n >>> 12) & 63]! + digits[(n >>> 6) & 63]! + digits[n & 63]!;
 }
 url.pathname = url.pathname.replace(/\/+$/, '') + '/' + (dark ? 'dsvg' : 'svg') + '/' + data;
 url.hash = '';
 return url.toString();
}

export function serverResponseError(status: number, headers: Record<string,string>): string | null {
 for (const [key,value] of Object.entries(headers)) {
  if (key.toLowerCase() === 'x-plantuml-diagram-error' && value.trim()) return 'PlantUML：' + value;
 }
 return status >= 200 && status < 300 ? null : 'PlantUML 服务器返回 HTTP ' + status;
}
