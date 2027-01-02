-- Address points matched to public listings with Census Public_AR_Current.
-- Preserve the walk club's explicit meeting instructions instead of pinning the cafe.
UPDATE events e SET
  "qualityOriginal" = coalesce(e."qualityOriginal", '{}'::jsonb) ||
    jsonb_build_object('meetingPoint', jsonb_build_object('venueName',e."venueName",
      'venueAddress',e."venueAddress",'neighborhood',e.neighborhood,'venueId',e."venueId")),
  "venueName"=coalesce(p.place,e."venueName"), "venueId"=CASE WHEN p.place IS NULL THEN e."venueId" END,
  "venueAddress"=coalesce(p.street,e."venueAddress"),
  latitude=p.lat, longitude=p.lon, neighborhood=p.area,
  geocoded=p.lat IS NOT NULL, "updatedAt"=CURRENT_TIMESTAMP
FROM (VALUES
 ('cmy0dsemz00120okd89tb3stk','AMC Metreon 16',NULL,NULL,37.784044,-122.403609,'Financial District'),
 ('cmxxj023d001u0okdtvezlg5b','AMC Metreon 16',NULL,NULL,37.784044,-122.403609,'Financial District'),
 ('cmxdis74k002x0okdw442rmz8','Martin Luther King Jr. Civic Center Park',NULL,NULL,37.87015,-122.272753,NULL),
 ('cmyafbf3t00a90okdg6gjgglu','Thrillhouse Reoorcs, S.F.','Thrillhouse Records','3422 Mission St, San Francisco, CA',37.742061,-122.422254,'Bernal Heights'),
 ('cmy0dsiae001c0okdkbdpbnw0','Flywheel Coffee Roasters','Across the Street from Flywheel Coffee (the big tree)',NULL,NULL,NULL,NULL)
) AS p(id,old_name,place,street,lat,lon,area)
WHERE e.id=p.id AND e."venueName"=p.old_name AND e.status='PUBLISHED'
  AND e."mergedIntoId" IS NULL AND e.latitude IS NULL AND e.longitude IS NULL;
