import type Nedb from '@seald-io/nedb'

// The package's types declare a default export, but it is `module.exports = Datastore`, so `import Datastore from` gives undefined here.
// eslint-disable-next-line @typescript-eslint/no-var-requires
export const Datastore = require('@seald-io/nedb') as typeof Nedb
