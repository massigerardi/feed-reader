// A feed's source country (D-06, D-07): the app suggests one from the feed's addresses and language,
// and the user can choose another, or none, in Feed settings. Only codes from ISO_COUNTRIES are ever
// suggested, so a hostile host or language tag cannot produce any other text.

// The ISO 3166-1 alpha-2 codes: column 1 of the public-domain tzdata iso3166.tab.
export const ISO_COUNTRIES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS ' +
  'BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE ' +
  'EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM ' +
  'HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC ' +
  'LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA ' +
  'NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO ' +
  'TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

const COUNTRIES: ReadonlySet<string> = new Set(ISO_COUNTRIES);

// Country-code endings used as generic domains (Google's list), which say nothing about the country
// unless under com, net, org, gov or edu. eu and asia are not countries, so the list never has them.
const GENERIC_ENDINGS = new Set(
  'ad ai as bz cc cd co dj fm io la me ms nu sc sr su tv tk ws'.split(' '),
);
const COUNTRY_SECOND_LEVEL = /^(com|net|org|gov|edu)$/;

// A bare language spoken as a main language in one country only.
const SINGLE_COUNTRY_LANGUAGES: Readonly<Record<string, string>> = {
  it: 'IT',
  ja: 'JP',
  pl: 'PL',
  he: 'IL',
  th: 'TH',
  vi: 'VN',
  hu: 'HU',
  cs: 'CZ',
  da: 'DK',
  uk: 'UA',
  bg: 'BG',
  sk: 'SK',
  sl: 'SI',
  lt: 'LT',
  lv: 'LV',
  et: 'EE',
  ka: 'GE',
  hy: 'AM',
  id: 'ID',
};

function known(code: string): string | null {
  return COUNTRIES.has(code) ? code : null;
}

// The country of the host's country-code ending, or null.
function fromHost(url: string | null): string | null {
  if (url === null) {
    return null;
  }
  let labels: string[];
  try {
    labels = new URL(url).hostname.split('.');
  } catch {
    return null;
  }
  const ending = labels.at(-1) ?? '';
  if (GENERIC_ENDINGS.has(ending) && !COUNTRY_SECOND_LEVEL.test(labels.at(-2) ?? '')) {
    return null;
  }
  return known(ending === 'uk' ? 'GB' : ending.toUpperCase());
}

// The region of the language tag, except en-US, a common software default; else a bare language that
// points to one country. Never Intl.Locale.maximize, which guesses a likely region for any language.
function fromLanguage(language: string | null): string | null {
  if (language === null) {
    return null;
  }
  let parsed: Intl.Locale;
  try {
    parsed = new Intl.Locale(language.trim().replaceAll('_', '-'));
  } catch {
    return null;
  }
  const { language: bare, region } = parsed;
  const fromRegion =
    region === undefined || (bare === 'en' && region === 'US')
      ? null
      : known(region === 'UK' ? 'GB' : region);
  const single = Object.hasOwn(SINGLE_COUNTRY_LANGUAGES, bare)
    ? SINGLE_COUNTRY_LANGUAGES[bare]
    : null;
  return fromRegion ?? single;
}

// The first rule that gives a code: the site's host, the feed's host, then the feed's language.
export function suggestCountry({
  url,
  siteUrl,
  language,
}: {
  url: string;
  siteUrl: string | null;
  language: string | null;
}): string | null {
  return fromHost(siteUrl) ?? fromHost(url) ?? fromLanguage(language);
}
