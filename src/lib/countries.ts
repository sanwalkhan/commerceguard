/** Importing countries Pricemend computes duty for: the US, the UK and the 27 EU members. */
export const EU_COUNTRIES = [
  "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU",
  "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK",
] as const;

export const DESTINATIONS = ["US", "GB", ...EU_COUNTRIES] as const;

/**
 * Written out rather than read from Intl.DisplayNames: the server's and the
 * browser's locale data disagree on some names, which breaks hydration.
 */
const NAMES: Record<string, string> = {
  AE: "United Arab Emirates", AF: "Afghanistan", AL: "Albania", AM: "Armenia", AO: "Angola", AR: "Argentina",
  AT: "Austria", AU: "Australia", AZ: "Azerbaijan", BA: "Bosnia & Herzegovina", BD: "Bangladesh", BE: "Belgium",
  BG: "Bulgaria", BH: "Bahrain", BJ: "Benin", BN: "Brunei", BO: "Bolivia", BR: "Brazil", BS: "Bahamas",
  BW: "Botswana", BY: "Belarus", BZ: "Belize", CA: "Canada", CD: "Congo - Kinshasa", CG: "Congo - Brazzaville",
  CH: "Switzerland", CI: "Côte d’Ivoire", CL: "Chile", CM: "Cameroon", CN: "China", CO: "Colombia",
  CR: "Costa Rica", CU: "Cuba", CY: "Cyprus", CZ: "Czechia", DE: "Germany", DK: "Denmark", DO: "Dominican Republic",
  DZ: "Algeria", EC: "Ecuador", EE: "Estonia", EG: "Egypt", ES: "Spain", ET: "Ethiopia", FI: "Finland", FJ: "Fiji",
  FR: "France", GA: "Gabon", GB: "United Kingdom", GE: "Georgia", GH: "Ghana", GR: "Greece", GT: "Guatemala",
  GY: "Guyana", HK: "Hong Kong SAR China", HN: "Honduras", HR: "Croatia", HT: "Haiti", HU: "Hungary",
  ID: "Indonesia", IE: "Ireland", IL: "Israel", IN: "India", IQ: "Iraq", IR: "Iran", IS: "Iceland", IT: "Italy",
  JM: "Jamaica", JO: "Jordan", JP: "Japan", KE: "Kenya", KG: "Kyrgyzstan", KH: "Cambodia", KR: "South Korea",
  KW: "Kuwait", KZ: "Kazakhstan", LA: "Laos", LB: "Lebanon", LK: "Sri Lanka", LT: "Lithuania", LU: "Luxembourg",
  LV: "Latvia", LY: "Libya", MA: "Morocco", MD: "Moldova", ME: "Montenegro", MG: "Madagascar",
  MK: "North Macedonia", ML: "Mali", MM: "Myanmar (Burma)", MN: "Mongolia", MO: "Macao SAR China", MT: "Malta",
  MU: "Mauritius", MX: "Mexico", MY: "Malaysia", MZ: "Mozambique", NA: "Namibia", NG: "Nigeria", NI: "Nicaragua",
  NL: "Netherlands", NO: "Norway", NP: "Nepal", NZ: "New Zealand", OM: "Oman", PA: "Panama", PE: "Peru",
  PG: "Papua New Guinea", PH: "Philippines", PK: "Pakistan", PL: "Poland", PT: "Portugal", PY: "Paraguay",
  QA: "Qatar", RO: "Romania", RS: "Serbia", RU: "Russia", RW: "Rwanda", SA: "Saudi Arabia", SE: "Sweden",
  SG: "Singapore", SI: "Slovenia", SK: "Slovakia", SN: "Senegal", SV: "El Salvador", SY: "Syria", TH: "Thailand",
  TN: "Tunisia", TR: "Türkiye", TT: "Trinidad & Tobago", TW: "Taiwan", TZ: "Tanzania", UA: "Ukraine", UG: "Uganda",
  US: "United States", UY: "Uruguay", UZ: "Uzbekistan", VE: "Venezuela", VN: "Vietnam", YE: "Yemen",
  ZA: "South Africa", ZM: "Zambia", ZW: "Zimbabwe",
};

export function countryName(code: string | null | undefined): string {
  return code ? (NAMES[code.toUpperCase()] ?? code) : "Unknown";
}

const byName = (codes: readonly string[]) =>
  codes.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name, "en"));

export const originOptions = byName(Object.keys(NAMES));
export const destinationOptions = [
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  ...byName(EU_COUNTRIES),
];

/** The currency Pricemend expects `value` in, and answers in, for each destination. */
export function dutyCurrency(destination: string): "USD" | "GBP" | "EUR" {
  if (destination === "US") return "USD";
  return destination === "GB" ? "GBP" : "EUR";
}
