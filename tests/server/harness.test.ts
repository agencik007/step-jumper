// Pomocnik testów serwera: dzielenie plików migracji na polecenia SQL.
import { expect, test } from 'vitest';
import { sqlStatements } from './harness';

test('komentarze znikają także w plikach z końcami wierszy CRLF (Windows)', () => {
  expect(sqlStatements('-- a; b\r\nCREATE TABLE x (i INT); -- c\r\n')).toEqual(['CREATE TABLE x (i INT)']);
});
