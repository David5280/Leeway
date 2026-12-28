// A holding's name as people say it. Banks write the trust that runs a fund
// before it and its currency after: "Acme Street Trust - Acme Total Market
// Index Fund USD" is the Acme Total Market Index Fund. Pure.

const TRUST = /^.*\bTrust - (?=\S)/
/** The currency, and a code some funds carry after it. */
const CURRENCY = / USD(?: [A-Z]{3})?$/

export const fundName = (name: string): string => name.replace(TRUST, '').replace(CURRENCY, '')
