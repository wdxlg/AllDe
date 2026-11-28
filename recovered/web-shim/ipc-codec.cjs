// OpenCode web-shim: VS Code IPC wire codec (src/vs/base/parts/ipc/common/ipc.ts, 1.136.1).
// Re-implemented from the documented format (MIT-licensed VS Code); idea from netsnek/cursor-web (MIT).
'use strict';

const T = { Undefined: 0, String: 1, Buffer: 2, VSBuffer: 3, Array: 4, Object: 5, Int: 6 };

function vql(n) {
	if (n === 0) { return Buffer.from([0]); }
	const out = [];
	while (n !== 0) {
		let b = n & 0x7f;
		n = n >>> 7;
		if (n !== 0) { b |= 0x80; }
		out.push(b);
	}
	return Buffer.from(out);
}

function ser(parts, v) {
	if (v === undefined) {
		parts.push(Buffer.from([T.Undefined]));
	} else if (typeof v === 'string') {
		const b = Buffer.from(v, 'utf8');
		parts.push(Buffer.from([T.String]), vql(b.length), b);
	} else if (Buffer.isBuffer(v) || v instanceof Uint8Array) {
		// always send binary as VSBuffer so the renderer gets a VSBuffer instance
		const b = Buffer.from(v.buffer, v.byteOffset, v.byteLength);
		parts.push(Buffer.from([T.VSBuffer]), vql(b.length), b);
	} else if (Array.isArray(v)) {
		parts.push(Buffer.from([T.Array]), vql(v.length));
		for (const e of v) { ser(parts, e); }
	} else if (typeof v === 'number' && (v | 0) === v) {
		parts.push(Buffer.from([T.Int]), vql(v));
	} else {
		const b = Buffer.from(JSON.stringify(v === null ? null : v), 'utf8');
		parts.push(Buffer.from([T.Object]), vql(b.length), b);
	}
}

class Reader {
	constructor(buf) { this.b = buf; this.o = 0; }
	byte() { return this.b[this.o++]; }
	take(n) { const r = this.b.subarray(this.o, this.o + n); this.o += n; return r; }
	vql() {
		let value = 0;
		for (let n = 0; ; n += 7) {
			const x = this.byte();
			value |= (x & 0x7f) << n;
			if (!(x & 0x80)) { return value; }
		}
	}
}

function des(r) {
	const t = r.byte();
	switch (t) {
		case T.Undefined: return undefined;
		case T.String: return r.take(r.vql()).toString('utf8');
		case T.Buffer:
		case T.VSBuffer: return Buffer.from(r.take(r.vql()));
		case T.Array: {
			const n = r.vql();
			const a = [];
			for (let i = 0; i < n; i++) { a.push(des(r)); }
			return a;
		}
		case T.Object: return JSON.parse(r.take(r.vql()).toString('utf8'));
		case T.Int: return r.vql();
		default: throw new Error('ipc-codec: unknown type ' + t);
	}
}

/** encode(header, body) -> Buffer (one protocol message) */
function encode(header, body) {
	const parts = [];
	ser(parts, header);
	if (arguments.length > 1) { ser(parts, body); }
	return Buffer.concat(parts);
}

/** decode(buf) -> { header, body } ; header may be a string (initial ctx message) */
function decode(buf) {
	const r = new Reader(Buffer.from(buf));
	const header = des(r);
	const body = r.o < r.b.length ? des(r) : undefined;
	return { header, body };
}

module.exports = { encode, decode };
