-- Reconcile spelling variants after date reconciliation at 1015 Folsom.
BEGIN;
CREATE TEMP TABLE audit_pairs ON COMMIT DROP AS
SELECT a.id AS old_id,b.id AS new_id FROM (VALUES
('cmvfjpmlp00f50opnh78nszg8','cmvzif8cp00090okdbydzkipx','2027-01-01T20:00:00'::timestamp,'2027-01-02T06:00:00'::timestamp,'AYYBO','Ayybo'),
('cmwceyg4i00930okdudn0w14i','cmxnjh9zt003i0okd45eoe8rg','2027-02-13T06:00:00'::timestamp,'2027-02-13T06:00:00'::timestamp,'OMAR+','Omar +'),
('cmwwesfjz007s0okd0gbpu41c','cmxxjnyq200380okdnhj9naye','2027-02-19T05:00:00'::timestamp,'2027-02-19T05:00:00'::timestamp,'Throttle presents Alarico','THROTTLE: Alarico')
) AS v(old_id,new_id,old_start,new_start,old_title,new_title)
JOIN events a ON a.id=v.old_id AND a.title=v.old_title AND a."startDate"=v.old_start
JOIN events b ON b.id=v.new_id AND b.title=v.new_title AND b."startDate"=v.new_start
WHERE a.status='PUBLISHED' AND b.status='PUBLISHED' AND a."mergedIntoId" IS NULL AND b."mergedIntoId" IS NULL AND a.latitude BETWEEN 37.777 AND 37.779 AND b.latitude BETWEEN 37.777 AND 37.779 AND a.longitude BETWEEN -122.407 AND -122.405 AND b.longitude BETWEEN -122.407 AND -122.405;
-- Reconcile saves without removing a second session record. For a duplicate
-- same-session vote, retain the redundant vote on the archived source.
UPDATE event_interests i SET "eventId"=p.new_id FROM audit_pairs p
WHERE i."eventId"=p.old_id AND NOT EXISTS (SELECT 1 FROM event_interests j WHERE j."sessionId"=i."sessionId" AND j."eventId"=p.new_id);
UPDATE event_interactions i SET "eventId"=p.new_id FROM audit_pairs p WHERE i."eventId"=p.old_id;
UPDATE event_reports i SET "eventId"=p.new_id FROM audit_pairs p WHERE i."eventId"=p.old_id;
UPDATE event_corrections i SET "eventId"=p.new_id FROM audit_pairs p WHERE i."eventId"=p.old_id;
UPDATE events b SET "updatedAt"=CURRENT_TIMESTAMP,reviewed=true,featured=b.featured OR a.featured, "featuredAt"=COALESCE(b."featuredAt",a."featuredAt"),
 "featuredBlurb"=COALESCE(b."featuredBlurb",a."featuredBlurb"), "imageUrl"=COALESCE(b."imageUrl",a."imageUrl"),
 "externalInterest"=GREATEST(a."externalInterest",b."externalInterest"),
 "mergeProvenance"=COALESCE(b."mergeProvenance",'{}'::jsonb) || jsonb_build_object('audit20261230',a.id)
FROM audit_pairs p JOIN events a ON a.id=p.old_id WHERE b.id=p.new_id;
UPDATE events a SET "updatedAt"=CURRENT_TIMESTAMP,status='ARCHIVED',"mergedIntoId"=p.new_id,featured=false
FROM audit_pairs p WHERE a.id=p.old_id;

COMMIT;
