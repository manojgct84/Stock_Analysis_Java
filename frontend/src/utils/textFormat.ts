export const cleanSummaryText = (
    raw?: string | null,
    fallback: string = 'Analysis complete.'
): string => {
    if (!raw) return fallback;

    let text = raw
        .replace(/```/g, ' ')
        .replace(/^>\s?/gm, '')
        .replace(/^\s*#{1,6}\s+/gm, '')
        .replace(/^\s*[-*•]\s+/gm, '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/\*(.*?)\*/g, '$1')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/\s+/g, ' ')
        .replace(/(\d)\.\s+(\d)/g, '$1.$2')
        .trim();

    text = text.replace(/^executive summary[\s:\-]*/i, '').trim();
    text = enforceCompleteSentences(text);

    return text || fallback;
};

const enforceCompleteSentences = (input: string): string => {
    if (!input) return input;

    let text = input.replace(/[\s,;:\-]+$/g, '').trim();
    if (!text) return text;

    if (/[.!?]$/.test(text)) return text;

    const lastStop = Math.max(text.lastIndexOf('.'), text.lastIndexOf('!'), text.lastIndexOf('?'));
    if (lastStop >= 20) {
        const tail = text.slice(lastStop + 1).trim();
        const tailWords = tail ? tail.split(/\s+/).length : 0;
        const tailLooksFragment = tailWords > 0 && tailWords <= 4 && !/\d/.test(tail);
        if (tailLooksFragment) {
            const trimmed = text.slice(0, lastStop + 1).trim();
            if (trimmed) return trimmed;
        }
    }

    return `${text}.`;
};
