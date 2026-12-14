/** Hostel on one line, floor and room on the next: narrow enough for a table without breaking names apart. */
export default function PlaceCell({ hostelName, floor, roomNumber }) {
  if (!hostelName) return <span className="text-gray-400">No room</span>;
  const place = [floor, roomNumber && `Room ${roomNumber}`].filter(Boolean).join(' · ');
  return (
    <div className="md:whitespace-nowrap">
      <p>{hostelName}</p>
      {place && <p className="text-xs text-gray-500">{place}</p>}
    </div>
  );
}
