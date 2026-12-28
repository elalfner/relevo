// Ported from OpenSpec 2.4.1, (c) 2025 Fission AI Inc, MIT License
// Which lines of a Markdown file are inside a fenced code block.

function getFenceMarker(line) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})(.*)/);
    if (!fenceMatch) {
        return null;
    }
    if (fenceMatch[1][0] === '`' && fenceMatch[2].includes('`')) {
        return null;
    }
    return {
        marker: fenceMatch[1][0],
        length: fenceMatch[1].length,
    };
}
function isClosingFence(line, activeFence) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})\s*$/);
    return Boolean(fenceMatch &&
        fenceMatch[1][0] === activeFence.marker &&
        fenceMatch[1].length >= activeFence.length);
}
export function buildCodeFenceMask(lines) {
    const mask = new Array(lines.length).fill(false);
    let activeFence = null;
    for (let i = 0; i < lines.length; i++) {
        if (!activeFence) {
            const fence = getFenceMarker(lines[i]);
            if (fence) {
                activeFence = fence;
                mask[i] = true;
            }
            continue;
        }
        mask[i] = true;
        if (isClosingFence(lines[i], activeFence)) {
            activeFence = null;
        }
    }
    return mask;
}
