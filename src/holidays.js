// Demo holiday source for Colombia (static list; swap for API/db later).
const HOLIDAYS_BY_YEAR = {
  2024: [
    '2024-01-01',
    '2024-01-08',
    '2024-03-25',
    '2024-03-28',
    '2024-03-29',
    '2024-05-01',
    '2024-05-13',
    '2024-06-03',
    '2024-06-10',
    '2024-07-01',
    '2024-07-20',
    '2024-08-07',
    '2024-08-19',
    '2024-10-14',
    '2024-11-04',
    '2024-11-11',
    '2024-12-08',
    '2024-12-25'
  ],
  2025: [
    '2025-01-01',
    '2025-01-06',
    '2025-03-24',
    '2025-04-17',
    '2025-04-18',
    '2025-05-01',
    '2025-06-02',
    '2025-06-23',
    '2025-06-30',
    '2025-07-20',
    '2025-08-07',
    '2025-08-18',
    '2025-10-13',
    '2025-11-03',
    '2025-11-17',
    '2025-12-08',
    '2025-12-25'
  ]
};

export const getColombiaHolidays = (year) => HOLIDAYS_BY_YEAR[year] || [];

export const isColombiaHoliday = (dateStr) => {
  if (!dateStr) return false;
  const year = parseInt(dateStr.slice(0, 4), 10);
  return getColombiaHolidays(year).includes(dateStr);
};
