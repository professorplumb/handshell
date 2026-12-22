const plain = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Do two translations say the same thing, apart from punctuation and capitals? */
export const isSame = (a, b) => plain(a) === plain(b)
