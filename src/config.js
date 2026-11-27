// Site-wide settings. Keep the domain here, never hard-coded elsewhere.
export const SITE_URL = 'https://quakecanvas.smartism.art';

// First day in the archive (UTC). The launch week.
export const ARCHIVE_START = '2026-11-20';

// USGS FDSN event service query for one UTC day.
export const MIN_MAGNITUDE = 2.5;
export function usgsDayUrl(date, nextDate) {
  return (
    'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson' +
    `&starttime=${date}&endtime=${nextDate}` +
    `&minmagnitude=${MIN_MAGNITUDE}&eventtype=earthquake&orderby=time-asc`
  );
}
