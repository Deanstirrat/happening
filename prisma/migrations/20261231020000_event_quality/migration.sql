-- Dec 30 SF audit. UTC timestamps, ID and old-value guards. No event is deleted.
-- Each invalidated interval keeps the original values for review.
BEGIN;
ALTER TABLE events ADD COLUMN "qualityOriginal" JSONB;
ALTER TABLE events ADD COLUMN "reviewed" BOOLEAN NOT NULL DEFAULT false;

CREATE TEMP TABLE audit_pairs ON COMMIT DROP AS
SELECT a.id AS old_id,b.id AS new_id FROM (VALUES
('cmw59hkr300dl0okdpfhloknh', 'cmvzif7n300080okdjnaal962', '2026-12-31T00:00:00.000'::timestamp, '2027-01-01T06:00:00.000'::timestamp, 'NYE 2026 → 2027 with Sarah de Warren', 'Sarah De Warren, Tara, Elvin Love'),
('cmvzj9nqe00280okdj0091rfe', 'cmvzif8cp00090okdbydzkipx', '2027-01-01T06:00:00.000'::timestamp, '2027-01-02T06:00:00.000'::timestamp, 'AYYBO', 'Ayybo'),
('cmw2eihzy00950okdj5zqd0kk', 'cmw9ihtjp00190okd8xrfm9ik', '2027-01-02T00:00:00.000'::timestamp, '2027-01-03T04:00:00.000'::timestamp, 'Club Darc NYE Week: Four Tet 4HR Set', 'Four Tet w/ Hagop Tchaparian'),
('cmwjjobzu00590okdgaaqxdhp', 'cmwtil3z6000m0okd38j4r3hz', '2027-01-08T06:00:00.000'::timestamp, '2027-01-09T06:00:00.000'::timestamp, 'Pluko + Umru', 'Pluko + Umru'),
('cmwtjf95q00230okdkkhzgr9s', 'cmxdipyfj00080okdlch3ls3n', '2027-01-15T06:00:00.000'::timestamp, '2027-01-16T06:00:00.000'::timestamp, 'J. Worra', 'J. Worra'),
('cmwtjf8j800210okdvdwtpsd9', 'cmwp9u5el00a40okdxyrz8l07', '2027-01-22T06:00:00.000'::timestamp, '2027-01-23T06:00:00.000'::timestamp, 'Dennis Cruz', 'Dennis Cruz'),
('cmx99t7vu005v0okdcdns4lb9', 'cmxdiq58e000i0okdmguh1rrf', '2027-01-29T06:00:00.000'::timestamp, '2027-01-30T06:00:00.000'::timestamp, 'TYNAN', 'Tynan, Usaybflow, Xaebor'),
('cmxdjfiin004k0okdjn8g4l76', 'cmxdiq8uq000n0okda3mc4q70', '2027-02-05T06:00:00.000'::timestamp, '2027-02-06T06:00:00.000'::timestamp, 'Murda Beatz', 'DJ Murda Beatz'),
('cmxxjnxh800350okd5je2w05w', 'cmxxiz0ee00120okdkmoa6vjj', '2027-02-19T06:00:00.000'::timestamp, '2027-02-20T06:00:00.000'::timestamp, 'Ahmed Spins', 'Ahmed Spins'),
('cmy7jnp2l00200okdxhuhfqc0', 'cmwp9u69f00a50okdilc4w4ap', '2027-02-26T06:00:00.000'::timestamp, '2027-02-27T06:00:00.000'::timestamp, 'Ben Sterling', 'Ben Sterling')
) AS v(old_id,new_id,old_start,new_start,old_title,new_title)
JOIN events a ON a.id=v.old_id AND a.title=v.old_title AND a."startDate"=v.old_start
JOIN events b ON b.id=v.new_id AND b.title=v.new_title AND b."startDate"=v.new_start
WHERE a.status='PUBLISHED' AND b.status='PUBLISHED' AND a."mergedIntoId" IS NULL AND b."mergedIntoId" IS NULL;

-- Retain a narrow pre-change snapshot, also for corrected locations.
CREATE FUNCTION pg_temp.audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW."qualityOriginal" := COALESCE(OLD."qualityOriginal",jsonb_build_object(
 'start',OLD."startDate",'end',OLD."endDate",'venue',OLD."venueName",'address',OLD."venueAddress",
 'lat',OLD.latitude,'lon',OLD.longitude,'area',OLD.neighborhood,'allDay',OLD."allDay",
 'featured',OLD.featured,'blurb',OLD."featuredBlurb",'status',OLD.status,'city',OLD.city));
 NEW."updatedAt" := CURRENT_TIMESTAMP;
 RETURN NEW;
END $$;
CREATE TRIGGER audit_snapshot BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION pg_temp.audit_change();

-- Venue address and original point must still match the audit.
UPDATE events SET latitude=37.778274,longitude=-122.405804,"venueAddress"='1015 Folsom St, San Francisco, CA 94103',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='1015 Folsom' AND "venueAddress" IS NOT DISTINCT FROM '1015 Folsom St, San Francisco, CA 94103'
AND latitude IS NOT DISTINCT FROM 37.7904979 AND longitude IS NOT DISTINCT FROM -122.390793 AND id IN ('cmvzj9nqe00280okdj0091rfe','cmwjjobzu00590okdgaaqxdhp','cmwtjf95q00230okdkkhzgr9s','cmwtjf8j800210okdvdwtpsd9','cmx99t7vu005v0okdcdns4lb9','cmy0edrbm001s0okd5xob6zrd','cmxdjfiin004k0okdjn8g4l76','cmxnjh9zt003i0okd45eoe8rg','cmxxjnyq200380okdnhj9naye','cmxxjnxh800350okd5je2w05w','cmy7jnp2l00200okdxhuhfqc0');
UPDATE events SET latitude=37.803474,longitude=-122.414668,"venueAddress"='988 Columbus Ave, San Francisco, CA',city='San Francisco',neighborhood='North Beach',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Lost Church' AND "venueAddress" IS NOT DISTINCT FROM '2270 Broadway, Oakland, CA, 94612'
AND latitude IS NOT DISTINCT FROM 37.8119399 AND longitude IS NOT DISTINCT FROM -122.2666425 AND id IN ('cmxxjvcgv007f0okdir7o96ne');
UPDATE events SET latitude=37.781701,longitude=-122.415588,"venueAddress"='101 Hyde St, San Francisco, CA',city='San Francisco',neighborhood='Downtown/Civic Center',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='La Cocina on Hyde St' AND "venueAddress" IS NOT DISTINCT FROM NULL
AND latitude IS NOT DISTINCT FROM NULL AND longitude IS NOT DISTINCT FROM NULL AND id IN ('cmx99szwb005n0okdxbb68hmj');
UPDATE events SET latitude=37.803474,longitude=-122.414668,"venueAddress"='988 Columbus Ave, San Francisco, CA',city='San Francisco',neighborhood='North Beach',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Lost Church' AND "venueAddress" IS NOT DISTINCT FROM '2270 Broadway, Oakland, CA, 94612'
AND latitude IS NOT DISTINCT FROM 37.8114543 AND longitude IS NOT DISTINCT FROM -122.2667174 AND id IN ('cmy7jtg7x004v0okdji3zs1rz');
UPDATE events SET latitude=37.771595,longitude=-122.413792,"venueAddress"='316 11th St, San Francisco, CA',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Audio (San Francisco)' AND "venueAddress" IS NOT DISTINCT FROM NULL
AND latitude IS NOT DISTINCT FROM 37.7898481 AND longitude IS NOT DISTINCT FROM -122.4224878 AND id IN ('cmxniua7x000j0okdc1n02xmn','cmwtil8kz000s0okd5lka9jsz','cmwtila91000v0okdxebi2a02','cmxniutaa00110okdf2n9ztc6');
UPDATE events SET latitude=37.7753,longitude=-122.437729,"venueAddress"='628 Divisadero St, San Francisco, CA',city='San Francisco',neighborhood='Western Addition',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Independent, S.F.' AND "venueAddress" IS NOT DISTINCT FROM NULL
AND latitude IS NOT DISTINCT FROM 37.7866329 AND longitude IS NOT DISTINCT FROM -122.4119521 AND id IN ('cmuoe8oct00co0opni1w77bri','cmuoe891c00c50opn0nqpys7l','cmuoe8efx00cd0opnjx1ebsvz','cmuoe8u8p00cv0opnmhghdeyl','cmuoe8ytk00d00opniilz9wov','cmuoe94q700d70opn1b87t9pi','cmuoe96g500d90opniih66048','cmuoe9n6j00dv0opnpqhc550n');
UPDATE events SET latitude=37.802738,longitude=-122.413821,"venueAddress"='901 Columbus Ave, San Francisco, CA 94133',city='San Francisco',neighborhood='Russian Hill',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='901 Columbus Ave' AND "venueAddress" IS NOT DISTINCT FROM '901 Columbus Ave, San Francisco, CA 94133, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmw59sc6v00gy0okdnzz759jz','cmwf9wfnb00bt0okdphblne8e','cmwpa3pck00ca0okdsl7828eq','cmwz9uvja007p0okdse5wllqm','cmx9aju5700da0okdifh2hxbx','cmxj9xtuc00cd0okdr67n7xfo','cmxt9afj4009r0okdztv15sxi','cmy39s7gv008s0okdxzcakxt7');
UPDATE events SET latitude=37.773132,longitude=-122.403205,"venueAddress"='798 Brannan St, San Francisco, CA 94103',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Mars Bar & Restaurant' AND "venueAddress" IS NOT DISTINCT FROM '798 Brannan St, San Francisco, CA 94103, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmw59sce800h00okdcxne0e4c','cmwf9wftp00bv0okd35kvq2bx','cmwpa3pju00cc0okd2ointmjy','cmwz9uvrg007s0okdad9uak00','cmx9ajubt00dc0okdeliv04t4','cmxj9xu5v00cg0okdarporc66','cmxt9afsk009u0okdmh12g2su','cmy39s7o8008u0okda1zaoglm');
UPDATE events SET latitude=37.770028,longitude=-122.413144,"venueAddress"='398 12th St, San Francisco, CA 94103',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='San Francisco Eagle Bar' AND "venueAddress" IS NOT DISTINCT FROM '398 12th St, San Francisco, CA 94103, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmy7k7k7e007y0okdg1vnggcu');
UPDATE events SET latitude=37.788318,longitude=-122.420303,"venueAddress"='1233 Polk St, San Francisco, CA 94109',city='San Francisco',neighborhood='Downtown/Civic Center',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Mayes Oyster House' AND "venueAddress" IS NOT DISTINCT FROM '1233 Polk St, San Francisco, CA 94109, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmw59scfi00h10okd01o48d6o','cmwcf94se00bx0okdxchnbi30','cmwf9wfv300bw0okduxct9b5s','cmwmfe52300fj0okd6pt5ktls','cmwpa3pl900cd0okdghmcienr','cmwwf18e700a90okdlo0zonhw','cmwz9uvsn007t0okdixcn2j9o','cmx6f94su00c20okd378u3lhg','cmx9ajud700dd0okd3n4shhwt','cmxgf2nlm00bs0okdmr95q8t3','cmxj9xu7900ch0okdrr77u3w2','cmxqf3j6j00b20okddcqa26iv','cmxt9afua009v0okdj02an5y7','cmy0f1kf600bb0okd0o39l5y7','cmy39s7pt008v0okdaopptepk','cmyafh6g100b50okdgweytye8');
UPDATE events SET latitude=37.798186,longitude=-122.435785,"venueAddress"='3111 Fillmore St, San Francisco, CA 94123',city='San Francisco',neighborhood='Marina',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Comet Club' AND "venueAddress" IS NOT DISTINCT FROM '3111 Fillmore St, San Francisco, CA 94123, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmw59sck000h30okdvruhziym','cmwf9wg0h00by0okdvunl8sm3','cmwpa3pps00cf0okdd2os8z56','cmwz9uvym007v0okd0apdmddn','cmx9ajui900df0okdattlxkrv','cmxj9xucv00cj0okdizhrzm02','cmxt9ag2a009x0okdjgt1u4z0','cmy39s7xu008y0okdb9cciqed');
UPDATE events SET latitude=37.743285,longitude=-122.424475,"venueAddress"='1600 Dolores St, San Francisco, CA 94110',city='San Francisco',neighborhood='Noe Valley',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='The BAR – on Dolores' AND "venueAddress" IS NOT DISTINCT FROM '1600 Dolores St, San Francisco, CA 94110, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmw59scm400h40okdm76vfcfm','cmwf9wg2t00bz0okdbsfxr3uq','cmwpa3prs00cg0okdatqlbs5m','cmwz9uw14007w0okd7hwa70yr','cmx9ajukc00dg0okddczc7h49','cmxj9xufe00ck0okdp7gxy2i3','cmxt9ag5m009y0okddn5ztyia','cmy39s80a008z0okd0445yd3y');
UPDATE events SET latitude=37.780836,longitude=-122.393459,"venueAddress"='358 Brannan St, San Francisco, CA 94107',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='The Natural LLC' AND "venueAddress" IS NOT DISTINCT FROM '358 Brannan St, San Francisco, CA 94107, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmw59scpz00h60okdhkuhn555','cmwf9wg7e00c10okdjh54y4d6','cmwpa3pvc00ci0okdhw94vtn4');
UPDATE events SET latitude=37.772519,longitude=-122.413093,"venueAddress"='1425 Folsom St, San Francisco, CA',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='The Foundry (San Francisco)' AND "venueAddress" IS NOT DISTINCT FROM NULL
AND latitude IS NOT DISTINCT FROM 37.6492038 AND longitude IS NOT DISTINCT FROM -122.3897778 AND id IN ('cmw9ihssh00170okdfs0vysyw','cmwz8c72r000p0okddwuqcuh5','cmxxiyj3w000i0okd5q882xxq','cmxdipzxp000a0okd967rrd8x','cmwtil9ga000t0okdvgmmie8y','cmy7iz6en000a0okd5qkwmcpg','cmy7iz8pt000d0okdyqd8cf42','cmxniuosk000w0okdqrekvuu8','cmy7izb95000g0okd0znlk59f','cmxdiqfc9000x0okdaldmhbb7','cmy0dremc00040okd3pm80qtl');
UPDATE events SET latitude=37.775393,longitude=-122.402888,"venueAddress"='312 Harriet St, San Francisco, CA 94103',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Question Mark Bar' AND "venueAddress" IS NOT DISTINCT FROM '312 Harriet St, San Francisco, CA 94103, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmw9k6fo800iw0okdjioy7yg7','cmwjkgdum00g90okdhw1rma3m','cmwtk9prc00gh0okduy3iukmc','cmx3kbwfx00860okdezhd02l2','cmxdk3iy200cx0okde3joeqhx','cmxnk773700an0okdnnf5d9zo','cmxxkc0ps00cr0okdbozx1owr','cmy7k7k8s007z0okdjgsyftb7');
UPDATE events SET latitude=37.76386,longitude=-122.419482,"venueAddress"='2075 Mission St, San Francisco, CA 94110',city='San Francisco',neighborhood='Mission',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Union Station' AND "venueAddress" IS NOT DISTINCT FROM '2075 Mission St, San Francisco, CA 94110, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmw9k6fy900iz0okdqany2ro4','cmwjkge6f00gc0okd4nz9yg2v','cmwtk9q3e00gk0okdtapftp65','cmx3kbwq300890okd6kym3iqp','cmxdk3j9l00d00okdjyqk3up3','cmxnk77dy00aq0okd5re980ct','cmxxkc14000cu0okdcckqwz17','cmy7k7kl900820okdzcerre5c');
UPDATE events SET latitude=37.771595,longitude=-122.413792,"venueAddress"='316 11th St, San Francisco, CA',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Audio (San Francisco)' AND "venueAddress" IS NOT DISTINCT FROM NULL
AND latitude IS NOT DISTINCT FROM 37.7774512 AND longitude IS NOT DISTINCT FROM -122.4004207 AND id IN ('cmx98ji5f001c0okdpbb26g44','cmxxiywn0000y0okdx5k9rdm3','cmxxiz0qa00130okdtltw9pox','cmxxiz4m800180okdg0qjddsw');
UPDATE events SET latitude=37.788018,longitude=-122.417619,"venueAddress"='1049 Sutter St, San Francisco, CA 94109',city='San Francisco',neighborhood='Downtown/Civic Center',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='KnK Contemporary' AND "venueAddress" IS NOT DISTINCT FROM '1049 Sutter St, San Francisco, CA 94109, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmwcf94ds00bt0okd9m3lq3or','cmwmfe4n500ff0okdxls6g00p','cmwwf182e00a50okdetudlydx','cmx6f94fz00by0okd50mn138e','cmxgf2n4r00bo0okdi2a3vie3','cmxqf3ipy00ay0okddlyywqsz','cmy0f1jza00b70okdq66nyaq2','cmyafh5vu00b10okdmf1fvlx6');
UPDATE events SET latitude=37.799058,longitude=-122.40719,"venueAddress"='1326 Grant Ave, San Francisco, CA 94133',city='San Francisco',neighborhood='North Beach',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='1326 Grant Ave' AND "venueAddress" IS NOT DISTINCT FROM '1326 Grant Ave, San Francisco, CA 94133, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmwcf94od00bw0okdhbqlxwwf','cmwmfe4y200fi0okdk6w1pi5e','cmwwf18b200a80okd0fqjroon','cmx6f94pc00c10okdd4v3nsrp','cmxgf2nhi00br0okd53dbw4kx','cmxqf3j2500b10okdrrj7ftwr','cmy0f1kas00ba0okdlm8aiqie','cmyafh6as00b40okdrcncouok');
UPDATE events SET latitude=37.7753,longitude=-122.437729,"venueAddress"='628 Divisadero St, San Francisco, CA',city='San Francisco',neighborhood='Western Addition',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Independent, S.F.' AND "venueAddress" IS NOT DISTINCT FROM NULL
AND latitude IS NOT DISTINCT FROM 37.7776081 AND longitude IS NOT DISTINCT FROM -122.4142345 AND id IN ('cmwtk207w00cq0okdconory8p','cmwtk23o500cu0okdjsz34los','cmxt950n900810okdqdh6vztz','cmwtk27qe00cz0okdrsax7748','cmwtk28k600d00okdjqcl9qqb','cmwtk29eq00d10okdvyf8dzl8','cmw59lub400fn0okdej0lfw9q','cmwtk2b3t00d30okd859u9wqn','cmwtk2dmc00d60okdk1tccbm4','cmwtk2ffo00d80okd9n41l8lj','cmwtk2h3h00da0okd6zxbrijl','cmwtk2hxq00db0okdh9dopwt9','cmwtk2jos00dd0okdxw4m19y8','cmwtk2kgw00de0okd3kncyfv9','cmwtk2o9g00di0okdy9oukdw5','cmwtk2p2700dj0okdbx4gvpc0','cmwtk2qsk00dl0okdiypfk9r7','cmwtk2rld00dm0okdolostly2','cmwtk2sf900dn0okdqzsmv4om','cmwtk2tba00do0okdhjrhztv3','cmwtk2u5c00dp0okdikquqq9l','cmwtk2v1k00dq0okd5y8dstyy','cmwtk2vwt00dr0okd6pt5e5aa','cmwtk2wpg00ds0okduh62u9i7','cmwtk2ygf00du0okdnpe3z6nk','cmwtk303g00dw0okdwmd1xnff','cmwtk310500dx0okd518s7tzn','cmwtk31rp00dy0okdte7dhzeo','cmwtk33jo00e00okdpypvhpyt','cmwtk34ep00e10okdhty28gw6','cmwtk362f00e30okdl44o7q1z','cmwtk36yi00e40okdfhosd8di','cmwtk39hb00e70okdn8jtgxwi','cmwtk3afb00e80okd9ey02ot8','cmwf9rcsc00ad0okdh5cv3tpu','cmwtk3b8o00e90okdu1zh6uvy','cmvv9ii9a00dw0okdxbixgu6r','cmwtk3c1r00ea0okd0reij7i7','cmwtk3cv200eb0okd0ca47k1s','cmwtk3dpa00ec0okdie0i36d6','cmwtk3ek800ed0okdaol5ga82','cmwtk3few00ee0okd6srrh0q1','cmwtk3g8c00ef0okd24tkf9n9','cmwtk3i0d00eh0okdq7gfkt98','cmxt95fvd008n0okdv7hpramv','cmvl9neve00at0op8u2vc0egt','cmwtk3itt00ej0okdik9n7rb3','cmwjkahyp00f10okdmmnmvki0','cmwtk3lav00em0okd2qfkp4z2','cmwtk3n3u00eo0okdlaxu8gmy','cmwtk3ot000eq0okdop5xlw5d','cmwtk3plh00er0okdjqdvzacu','cmwtk3qge00es0okdwgjv96qv','cmwtk3rac00et0okd7lp9pad6','cmwtk3s4w00eu0okdbis8jujc','cmwtk3sxs00ev0okd1f3eyevn','cmwtk3tty00ew0okdirga7jqo','cmwtk3uo200ex0okdpsqwmdhy');
UPDATE events SET latitude=37.803474,longitude=-122.414668,"venueAddress"='988 Columbus Ave, San Francisco, CA',city='San Francisco',neighborhood='North Beach',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='The Lost Church San Francisco' AND "venueAddress" IS NOT DISTINCT FROM '988 Columbus Avenue, San Francisco, CA, 94133'
AND latitude IS NOT DISTINCT FROM 37.76578300000001 AND longitude IS NOT DISTINCT FROM -122.418409 AND id IN ('cmxdjmfxl008b0okdpef86t6u');
UPDATE events SET latitude=37.772519,longitude=-122.413093,"venueAddress"='1425 Folsom St, San Francisco, CA',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='The Foundry SF' AND "venueAddress" IS NOT DISTINCT FROM '1425 Folsom St, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7780411 AND longitude IS NOT DISTINCT FROM -122.405683 AND id IN ('cmxj98b90003r0okduo2mgjr3','cmxqedxfu002t0okdy90imcs7','cmy0ee1j3002j0okd3zg7b90k');
UPDATE events SET latitude=37.771595,longitude=-122.413792,"venueAddress"='316 11th St, San Francisco, CA 94103',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Audio (San Francisco)' AND "venueAddress" IS NOT DISTINCT FROM '316 11th St, San Francisco, CA 94103'
AND latitude IS NOT DISTINCT FROM 37.7898481 AND longitude IS NOT DISTINCT FROM -122.4224878 AND id IN ('cmwtil333000l0okdna1acsyh','cmwtil4lv000n0okdcj71gieg','cmwtil5ir000o0okd648kwvja','cmwtil6cm000p0okd54de8hw1','cmwtilc09000x0okdahs2i4bp');
UPDATE events SET latitude=37.7753,longitude=-122.437729,"venueAddress"='628 Divisadero St, San Francisco, CA',city='San Francisco',neighborhood='Western Addition',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Independent, S.F.' AND "venueAddress" IS NOT DISTINCT FROM NULL
AND latitude IS NOT DISTINCT FROM 37.77192 AND longitude IS NOT DISTINCT FROM -122.4112922 AND id IN ('cmvb901l200at0opnlyg85kro','cmx9ac2st00c10okdubqfxwzx','cmuvjakxi00c80opn0lk7ujwg','cmviev47800ld0op8lbxy0aqa');
UPDATE events SET latitude=37.783011,longitude=-122.464125,"venueAddress"='406 Clement St, San Francisco, CA 94118',city='San Francisco',neighborhood='Inner Richmond',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Neck of the Woods' AND "venueAddress" IS NOT DISTINCT FROM '406 Clement St, San Francisco, CA 94118, USA, San Francisco, CA'
AND latitude IS NOT DISTINCT FROM 37.7879363 AND longitude IS NOT DISTINCT FROM -122.4075201 AND id IN ('cmwz9uvp7007r0okd0ntojcwc','cmx9aju9u00db0okd7089z39y','cmxj9xu2e00cf0okdyk3hi3kf','cmxt9afpy009t0okdzh4bkg68','cmy39s7lv008t0okdxt8xviif');
UPDATE events SET latitude=37.771595,longitude=-122.413792,"venueAddress"='316 11th St, San Francisco, CA',city='San Francisco',neighborhood='South of Market',geocoded=true
WHERE status='PUBLISHED' AND "venueName"='Audio (San Francisco)' AND "venueAddress" IS NOT DISTINCT FROM NULL
AND latitude IS NOT DISTINCT FROM 37.7511131 AND longitude IS NOT DISTINCT FROM -122.4339296 AND id IN ('cmxdiq3lw000f0okdhtw8kw2g','cmxdiq4d3000h0okdad6dx1aw','cmy7iz41t00060okd6a7m1cvx','cmxdiqasa000q0okdaw9bqb5d','cmwf896fl00150okdqs65euhl');

-- Organizer-confirmed times, stale copy and placeholder.
UPDATE events SET "startDate"='2027-01-01 04:00', "allDay"=false WHERE id='cmy7jruxo004e0okdp3dwo18f' AND status='PUBLISHED' AND "startDate"='2026-12-31T20:00:00.000'::timestamp;
UPDATE events SET "startDate"='2027-01-02 22:00', "endDate"='2027-01-03 00:00' WHERE id='cmvv9itgr00ea0okdtcc8oonr' AND status='PUBLISHED' AND "startDate"='2027-01-03T03:00:00.000'::timestamp;
UPDATE events SET "startDate"='2027-01-22 02:30', "endDate"=NULL WHERE id='cmx99szwb005n0okdxbb68hmj' AND status='PUBLISHED' AND "startDate"='2027-01-22T03:00:00.000'::timestamp;
UPDATE events SET "startDate"="startDate"+interval '1 day', "endDate"=NULL WHERE id='cmy0edrbm001s0okd5xob6zrd' AND status='PUBLISHED' AND "startDate"='2027-02-04T05:00:00.000'::timestamp;
UPDATE events SET "startDate"="startDate"+interval '1 day', "endDate"=NULL WHERE id='cmxnjh9zt003i0okd45eoe8rg' AND status='PUBLISHED' AND "startDate"='2027-02-12T06:00:00.000'::timestamp;
UPDATE events SET "startDate"="startDate"+interval '1 day', "endDate"=NULL WHERE id='cmxxjnyq200380okdnhj9naye' AND status='PUBLISHED' AND "startDate"='2027-02-18T05:00:00.000'::timestamp;
UPDATE events SET status='PENDING' WHERE id='cmnfmqit500qpiqomehs4c7ei' AND status='PUBLISHED' AND "startDate"='2030-01-02T02:30:00.000'::timestamp AND title LIKE '%INSERT BAND NAME%';
UPDATE events SET "featuredBlurb"=NULL WHERE id='cmwtikzzr000h0okd3nfpzgg4' AND status='PUBLISHED' AND "startDate"='2026-12-31T04:00:00.000'::timestamp AND "featuredBlurb"='justice doing a dj set new year''s eve at the biggest shed on the waterfront.';
UPDATE events e SET "endDate"=NULL, tags=array_append(e.tags,'check-end')
FROM (VALUES
('cmx99svvl005g0okddjdt3xzz','2027-01-20T03:00:00.000'::timestamp,'2027-01-03T05:00:00.000'::timestamp),
('cmuydw0qy00aa0opnotv9nq11','2027-01-02T22:00:00.000'::timestamp,'2027-01-02T08:00:00.000'::timestamp),
('cmw2dy2ya002s0okdfjs086co','2027-01-03T04:00:00.000'::timestamp,'2027-01-03T00:30:00.000'::timestamp),
('cmsqdb0p6009u0onqgwy52a77','2027-01-08T03:00:00.000'::timestamp,'2027-01-07T08:00:00.000'::timestamp),
('cmxxk6zg700b90okdowu6jyrk','2027-01-10T03:00:00.000'::timestamp,'2027-01-10T01:00:00.000'::timestamp),
('cmwcedjb9002k0okd24y47auk','2027-01-10T04:00:00.000'::timestamp,'2027-01-10T00:30:00.000'::timestamp),
('cmwmegjwo004u0okd08bm56eh','2027-01-17T04:00:00.000'::timestamp,'2027-01-17T00:30:00.000'::timestamp),
('cmxniua7x000j0okdc1n02xmn','2027-01-17T23:00:00.000'::timestamp,'2027-01-17T08:00:00.000'::timestamp),
('cmwweanx7002r0okdv5hf71m8','2027-01-24T04:00:00.000'::timestamp,'2027-01-24T00:30:00.000'::timestamp),
('cmrmjokbt0016xvomqxq09q3n','2027-01-29T03:30:00.000'::timestamp,'2027-01-29T01:30:00.000'::timestamp),
('cmy0et6mo00880okdtp1pzsyi','2027-01-30T03:30:00.000'::timestamp,'2027-01-29T09:00:00.000'::timestamp),
('cmrmjoklf001exvoml94rdokx','2027-01-31T03:30:00.000'::timestamp,'2027-01-31T01:30:00.000'::timestamp),
('cmx6efps6002z0okdu3ksubj4','2027-01-31T04:00:00.000'::timestamp,'2027-01-31T00:30:00.000'::timestamp),
('cmuoe8oct00co0opni1w77bri','2027-02-06T03:00:00.000'::timestamp,'2027-02-05T22:00:00.000'::timestamp),
('cmrmjoknl001gxvomlj6c9yd5','2027-02-06T03:30:00.000'::timestamp,'2027-02-06T01:30:00.000'::timestamp),
('cmxgeazbr002q0okd8ar9wiy4','2027-02-07T04:00:00.000'::timestamp,'2027-02-07T00:30:00.000'::timestamp),
('cmx99t1i6005p0okdwqyu8y5l','2027-02-12T03:00:00.000'::timestamp,'2027-02-02T05:00:00.000'::timestamp),
('cmrmjokol001hxvomwovzgte3','2027-02-12T03:30:00.000'::timestamp,'2027-02-12T01:30:00.000'::timestamp),
('cmxxjnmwq002a0okd7sz93mj8','2027-02-13T05:00:00.000'::timestamp,'2027-01-25T05:00:00.000'::timestamp),
('cmxqee7os003e0okdkbjc8qgs','2027-02-14T04:00:00.000'::timestamp,'2027-02-14T00:30:00.000'::timestamp),
('cmuoe8yea00cz0opn69rm6j83','2027-02-19T03:00:00.000'::timestamp,'2027-02-18T22:00:00.000'::timestamp),
('cmy0eea8h00340okdpw4aafpr','2027-02-21T04:00:00.000'::timestamp,'2027-02-21T00:30:00.000'::timestamp),
('cmy0f1wwn00bg0okd8qirkrns','2027-02-21T05:30:00.000'::timestamp,'2027-02-21T03:00:00.000'::timestamp),
('cmy38nua6000n0okd73s1osrk','2027-02-28T03:00:00.000'::timestamp,'2027-02-27T12:30:00.000'::timestamp),
('cmyaey2k600470okderktq1lp','2027-02-28T04:00:00.000'::timestamp,'2027-02-28T00:30:00.000'::timestamp)
) v(id,s,f) WHERE e.id=v.id AND e.status='PUBLISHED' AND e."startDate"=v.s AND e."endDate"=v.f AND v.f<v.s;

-- Reconcile saves without removing a second session record. For a duplicate
-- same-session vote, retain the redundant vote on the archived source.
UPDATE event_interests i SET "eventId"=p.new_id FROM audit_pairs p
WHERE i."eventId"=p.old_id AND NOT EXISTS (SELECT 1 FROM event_interests j WHERE j."sessionId"=i."sessionId" AND j."eventId"=p.new_id);
UPDATE event_interactions i SET "eventId"=p.new_id FROM audit_pairs p WHERE i."eventId"=p.old_id;
UPDATE event_reports i SET "eventId"=p.new_id FROM audit_pairs p WHERE i."eventId"=p.old_id;
UPDATE event_corrections i SET "eventId"=p.new_id FROM audit_pairs p WHERE i."eventId"=p.old_id;
UPDATE events b SET featured=b.featured OR a.featured, "featuredAt"=COALESCE(b."featuredAt",a."featuredAt"),
 "featuredBlurb"=COALESCE(b."featuredBlurb",a."featuredBlurb"), "imageUrl"=COALESCE(b."imageUrl",a."imageUrl"),
 "externalInterest"=GREATEST(a."externalInterest",b."externalInterest"),
 "mergeProvenance"=COALESCE(b."mergeProvenance",'{}'::jsonb) || jsonb_build_object('audit20261230',a.id)
FROM audit_pairs p JOIN events a ON a.id=p.old_id WHERE b.id=p.new_id;
UPDATE events a SET status='ARCHIVED',"mergedIntoId"=p.new_id,featured=false
FROM audit_pairs p WHERE a.id=p.old_id;
DROP TRIGGER audit_snapshot ON events;
UPDATE events SET reviewed=true WHERE "qualityOriginal" IS NOT NULL AND status='PUBLISHED';
COMMIT;
