import { mysqlConnectionExtra } from './mysql-connection';

describe('mysqlConnectionExtra', () => {
  it.each(['127.0.0.1', 'localhost', '::1'])(
    'asks a server on this machine (%s) for its key',
    (host) => {
      expect(mysqlConnectionExtra(host)).toEqual({
        allowPublicKeyRetrieval: true,
      });
    },
  );

  it.each(['db.example.ir', '10.0.0.5', '127.0.0.1.evil.com', ''])(
    'never over a network (%s)',
    (host) => {
      expect(mysqlConnectionExtra(host)).toEqual({});
    },
  );
});
