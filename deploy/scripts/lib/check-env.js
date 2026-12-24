// The API's own startup rules, applied to the environment this runs in:
//   node check-env.js <backend folder of a built release>
// Lets a deploy or a changed setting be refused while the old one still runs.
const { join, resolve } = require('node:path');

const backend = resolve(process.argv[2] || '.');
const { envValidationSchema } = require(join(backend, 'dist/config/env.validation.js'));
const { error } = envValidationSchema.validate(process.env, { allowUnknown: true, abortEarly: false });
if (error) {
  for (const { message } of error.details) console.error(`  - ${message}`);
  process.exit(1);
}
if (process.env.NODE_ENV !== 'production') {
  console.error(`  - NODE_ENV is '${process.env.NODE_ENV || ''}': on a server it must be production (anything else lets the API change the database's tables by itself)`);
  process.exit(1);
}
