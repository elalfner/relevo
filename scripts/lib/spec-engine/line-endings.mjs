// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// A rewritten specification keeps the line ending it had.

export function detectLineEnding(content) {
    const crlf = content.match(/\r\n/g)?.length ?? 0;
    const lf = content.match(/(?<!\r)\n/g)?.length ?? 0;
    if (crlf === 0 && lf === 0)
        return undefined;
    return crlf >= lf ? '\r\n' : '\n';
}
export function applyLineEnding(content, ending) {
    const normalized = content.replace(/\r\n/g, '\n');
    return ending === '\n' ? normalized : normalized.replace(/\n/g, '\r\n');
}
export function matchLineEnding(content, original) {
    const ending = detectLineEnding(original);
    return ending === undefined ? content : applyLineEnding(content, ending);
}
