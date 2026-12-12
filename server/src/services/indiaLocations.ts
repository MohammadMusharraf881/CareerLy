export interface IndianCityDefinition {
  canonical: string;
  state: string;
  aliases: string[];
  nearby: string[];
}

export const MAJOR_INDIAN_CITIES: IndianCityDefinition[] = [
  { canonical: 'Bengaluru', state: 'Karnataka', aliases: ['bengaluru', 'bangalore', 'blr'], nearby: ['Hyderabad', 'Chennai', 'Coimbatore'] },
  { canonical: 'Hyderabad', state: 'Telangana', aliases: ['hyderabad', 'hyd', 'secunderabad'], nearby: ['Bengaluru', 'Pune', 'Chennai'] },
  { canonical: 'Pune', state: 'Maharashtra', aliases: ['pune'], nearby: ['Mumbai', 'Hyderabad', 'Bengaluru'] },
  { canonical: 'Mumbai', state: 'Maharashtra', aliases: ['mumbai', 'bombay', 'navi mumbai', 'thane'], nearby: ['Pune', 'Ahmedabad', 'Bengaluru'] },
  { canonical: 'Delhi NCR', state: 'Delhi NCR', aliases: ['delhi ncr', 'ncr', 'new delhi', 'delhi', 'gurugram', 'gurgaon', 'noida', 'greater noida', 'faridabad', 'ghaziabad'], nearby: ['Gurugram', 'Noida', 'Jaipur'] },
  { canonical: 'Gurugram', state: 'Haryana', aliases: ['gurugram', 'gurgaon'], nearby: ['Delhi NCR', 'Noida', 'Jaipur'] },
  { canonical: 'Noida', state: 'Uttar Pradesh', aliases: ['noida', 'greater noida'], nearby: ['Delhi NCR', 'Gurugram', 'Chandigarh'] },
  { canonical: 'Chennai', state: 'Tamil Nadu', aliases: ['chennai', 'madras'], nearby: ['Bengaluru', 'Coimbatore', 'Hyderabad'] },
  { canonical: 'Kolkata', state: 'West Bengal', aliases: ['kolkata', 'calcutta'], nearby: ['Hyderabad', 'Bengaluru', 'Pune'] },
  { canonical: 'Ahmedabad', state: 'Gujarat', aliases: ['ahmedabad', 'gandhinagar'], nearby: ['Mumbai', 'Pune', 'Indore'] },
  { canonical: 'Jaipur', state: 'Rajasthan', aliases: ['jaipur'], nearby: ['Delhi NCR', 'Gurugram', 'Ahmedabad'] },
  { canonical: 'Kochi', state: 'Kerala', aliases: ['kochi', 'cochin', 'ernakulam'], nearby: ['Bengaluru', 'Coimbatore', 'Chennai'] },
  { canonical: 'Chandigarh', state: 'Chandigarh', aliases: ['chandigarh', 'mohali', 'panchkula'], nearby: ['Delhi NCR', 'Gurugram', 'Noida'] },
  { canonical: 'Indore', state: 'Madhya Pradesh', aliases: ['indore'], nearby: ['Pune', 'Ahmedabad', 'Mumbai'] },
  { canonical: 'Coimbatore', state: 'Tamil Nadu', aliases: ['coimbatore'], nearby: ['Chennai', 'Bengaluru', 'Kochi'] },
];

export const INDIAN_LOCATION_FILTER_OPTIONS = [
  'Bengaluru',
  'Hyderabad',
  'Pune',
  'Mumbai',
  'Delhi NCR',
  'Gurugram',
  'Noida',
  'Chennai',
  'Kolkata',
  'Ahmedabad',
  'Jaipur',
  'Kochi',
  'Chandigarh',
  'Indore',
  'Coimbatore',
  'Remote — India',
  'All India',
];

const DELHI_NCR_MEMBERS = new Set([
  'delhi ncr',
  'new delhi',
  'delhi',
  'gurugram',
  'gurgaon',
  'noida',
  'greater noida',
  'faridabad',
  'ghaziabad',
]);

export function normalizeLocationQuery(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (!lower) return '';
  if (lower === 'all india' || lower === 'pan india' || lower === 'pan-india' || lower === 'india') {
    return 'India';
  }
  if (/\bremote\b/.test(lower) && /\bindia\b/.test(lower)) {
    return 'Remote — India';
  }
  if (/\bhybrid\b/.test(lower) && /\bindia\b/.test(lower)) {
    return 'Hybrid — India';
  }
  // Check specific cities before Delhi NCR umbrella
  for (const city of MAJOR_INDIAN_CITIES) {
    if (city.canonical === 'Delhi NCR') continue;
    if (city.aliases.some((a) => lower === a || lower.includes(a))) {
      return city.canonical;
    }
  }
  if (DELHI_NCR_MEMBERS.has(lower) || lower.includes('delhi ncr') || lower.includes('new delhi') || /\bdelhi\b/.test(lower) || /\bncr\b/.test(lower)) {
    return 'Delhi NCR';
  }
  return raw.trim();
}

export function inferIndianLocationParts(location: string): {
  city: string;
  state: string;
  country: string;
} {
  const raw = location.trim();
  const lower = raw.toLowerCase();

  // Check specific Indian cities first (excluding umbrella 'Delhi NCR')
  for (const city of MAJOR_INDIAN_CITIES) {
    if (city.canonical === 'Delhi NCR') continue;
    if (city.aliases.some((a) => new RegExp(`\\b${a.replace(/\s+/g, '\\s+')}\\b`, 'i').test(lower))) {
      return { city: city.canonical, state: city.state, country: 'India' };
    }
  }
  if (/\b(new delhi|delhi|ncr|faridabad|ghaziabad)\b/i.test(lower)) {
    return { city: 'Delhi NCR', state: 'Delhi NCR', country: 'India' };
  }

  const mentionsIndia = /\bindia\b|\bpan[\s-]?india\b/i.test(lower);
  if (mentionsIndia) {
    if (/\bremote\b/i.test(lower)) {
      return { city: 'Remote — India', state: '', country: 'India' };
    }
    if (/\bhybrid\b/i.test(lower)) {
      return { city: 'Hybrid — India', state: '', country: 'India' };
    }
    return { city: 'Pan-India', state: '', country: 'India' };
  }

  // Explicitly distinguish worldwide remote from India remote
  if (/\b(remote|worldwide|anywhere|global|apac|emea|latam)\b/i.test(lower)) {
    return { city: 'Remote', state: '', country: 'Global / Remote' };
  }

  return {
    city: raw.split(',')[0]?.trim() || '',
    state: '',
    country: 'International',
  };
}

export function matchesIndianLocationFilter(
  job: { location: string; city: string; state: string; country: string; workArrangement: string },
  rawFilter: string
): boolean {
  const normalized = normalizeLocationQuery(rawFilter);
  if (!normalized) return true;

  const locLower = `${job.location} ${job.city} ${job.state}`.toLowerCase();

  if (normalized === 'India') {
    return job.country === 'India' || /\bindia\b|\bpan[\s-]?india\b/i.test(locLower);
  }

  if (normalized === 'Remote — India') {
    const isIndia = job.country === 'India' || /\bindia\b/i.test(locLower);
    const isRemote = job.workArrangement === 'remote' || /\bremote\b/i.test(locLower);
    return isIndia && isRemote;
  }

  if (normalized === 'Hybrid — India') {
    const isIndia = job.country === 'India' || /\bindia\b/i.test(locLower);
    const isHybrid = job.workArrangement === 'hybrid' || /\bhybrid\b/i.test(locLower);
    return isIndia && isHybrid;
  }

  if (normalized === 'Delhi NCR') {
    return Array.from(DELHI_NCR_MEMBERS).some((alias) =>
      new RegExp(`\\b${alias.replace(/\s+/g, '\\s+')}\\b`, 'i').test(locLower)
    );
  }

  const cityDef = MAJOR_INDIAN_CITIES.find((c) => c.canonical.toLowerCase() === normalized.toLowerCase());
  if (cityDef) {
    if (job.city.toLowerCase() === cityDef.canonical.toLowerCase()) return true;
    return cityDef.aliases.some((alias) =>
      new RegExp(`\\b${alias.replace(/\s+/g, '\\s+')}\\b`, 'i').test(locLower)
    );
  }

  return `${locLower} ${job.country.toLowerCase()}`.includes(normalized.toLowerCase());
}

export function getAlternativeLocationSuggestions(rawFilter: string): string[] {
  const normalized = normalizeLocationQuery(rawFilter);
  const cityDef = MAJOR_INDIAN_CITIES.find((c) => c.canonical.toLowerCase() === normalized.toLowerCase());
  if (cityDef) {
    return ['Remote — India', 'All India', ...cityDef.nearby];
  }
  return ['Remote — India', 'Bengaluru', 'Hyderabad', 'Pune', 'All India'];
}

export function normalizeCompanyKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(private|pvt|limited|ltd|inc|llc|corp|corporation|technologies|technology|services|solutions|india|global)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}
