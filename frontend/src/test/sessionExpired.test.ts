import { afterEach, expect, it } from 'vitest';
import {
  clearSessionExpired,
  noteSessionExpired,
  readSessionExpired,
} from '../auth/sessionExpired';

afterEach(() => sessionStorage.clear());

it('remembers where the person was until they are back', () => {
  noteSessionExpired('ana@example.com', '/nutrition?fecha=2026-12-01');
  expect(readSessionExpired()).toEqual({
    email: 'ana@example.com',
    path: '/nutrition?fecha=2026-12-01',
  });
  clearSessionExpired();
  expect(readSessionExpired()).toBeNull();
});

it.each(['//evil.example', 'https://evil.example', '/\\\\evil.example', ''])(
  'never goes out of the app: %s',
  (path) => {
    noteSessionExpired('ana@example.com', path);
    expect(readSessionExpired()).toBeNull();
  },
);
