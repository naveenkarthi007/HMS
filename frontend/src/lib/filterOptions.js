import { roomsApi } from '../api/rooms';
import { studentsApi } from '../api/students';
import { YEARS } from './constants';

const ROOMS_PER_PAGE = 200;

/** Every floor that has rooms, in order. Reads all pages: one page misses floors in larger hostels. */
export async function listFloors(params) {
  const first = await roomsApi.list({ ...params, page: 1, limit: ROOMS_PER_PAGE });
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, (first.meta?.totalPages ?? 1) - 1) }, (_, i) =>
      roomsApi.list({ ...params, page: i + 2, limit: ROOMS_PER_PAGE }),
    ),
  );
  const floors = [first, ...rest].flatMap((res) => res.data.map((room) => room.floor));
  return [...new Set(floors)].filter((floor) => typeof floor === 'number').sort((a, b) => a - b);
}

/** Every study year that has at least one student. */
export async function listYears(params) {
  const found = await Promise.all(
    YEARS.map(async ({ value }) => {
      const res = await studentsApi.list({ ...params, year: value, limit: 1 });
      return res.meta?.total ? value : null;
    }),
  );
  return found.filter(Boolean);
}
