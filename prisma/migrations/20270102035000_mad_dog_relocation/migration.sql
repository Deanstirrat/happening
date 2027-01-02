-- The trivia feed lists the former Lower Haight address on Thursdays.
-- Census Public_AR_Current street match for the reopened Upper Haight venue.
UPDATE events e SET
  "qualityOriginal" = coalesce(e."qualityOriginal", '{}'::jsonb) ||
    jsonb_build_object('haightRelocation', jsonb_build_object('venueAddress',e."venueAddress",
      'latitude',latitude,'longitude',longitude,'neighborhood',neighborhood,'venueId',e."venueId")),
  "venueAddress"='1568 Haight St, San Francisco, CA', "venueId"=NULL,
  latitude=37.769922, longitude=-122.448059, neighborhood='Haight Ashbury',
  geocoded=true, "updatedAt"=CURRENT_TIMESTAMP
WHERE status='PUBLISHED' AND "mergedIntoId" IS NULL AND "startDate">=timestamp '2027-01-01'
  AND lower("venueName")='mad dog in the fog'
  AND "sourceUrl"='https://badslava.com/san-francisco-trivia-nights.php'
  AND "venueAddress" IN ('530 Haight St, San Francisco, CA','1568 Haight St, San Francisco, CA')
  AND abs(latitude-37.7723082)<0.00001 AND abs(longitude+122.4309643)<0.00001;
