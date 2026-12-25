// The part of the database connection that depends on where MySQL is.
//
// MySQL 8 proves a password with its RSA key, which the driver has to ask
// the server for when that account has not signed in since MySQL started.
// Asking over an open network would let someone in the middle answer with a
// key of their own, so mysql2 refuses unless told otherwise - and an API that
// worked for weeks could not reach its database after a reboot. On the same
// machine there is no network in between. A database elsewhere should be
// reached over TLS, where the question never comes up.
export function mysqlConnectionExtra(
  host: string | undefined = process.env.DB_HOST,
): { allowPublicKeyRetrieval?: true } {
  return /^(localhost|127(\.\d+){3}|::1)$/i.test(host ?? '')
    ? { allowPublicKeyRetrieval: true }
    : {};
}
