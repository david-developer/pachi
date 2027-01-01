-- NULL is reserved for submissions made before this migration. Never infer history.
ALTER TABLE listing_submissions ADD COLUMN submitted_property jsonb,
  ADD CONSTRAINT submitted_property_shape CHECK (submitted_property IS NULL OR (
    jsonb_typeof(submitted_property) = 'object'
    AND submitted_property ?& ARRAY['property_type','amenities']
    AND submitted_property - 'property_type' - 'amenities' = '{}'::jsonb
    AND COALESCE(submitted_property->>'property_type' IN ('APARTMENT','HOUSE','ROOM','COMMERCIAL','LAND'),false)
    AND valid_property_amenities(submitted_property->'amenities',submitted_property->>'property_type')
  ));
--> statement-breakpoint
CREATE FUNCTION capture_submitted_property() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Submitted material is immutable';
  END IF;
  SELECT jsonb_build_object('property_type',p.property_type,'amenities',p.amenities)
    INTO STRICT NEW.submitted_property
    FROM listings l JOIN properties p ON p.id=l.property_id
    WHERE l.id=NEW.listing_id FOR SHARE OF l,p;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER capture_submitted_property BEFORE INSERT OR DELETE OR UPDATE OF
  id,listing_id,listing_revision_id,offering_id,offering_version_id,provider_property_relationship_id,
  submitted_property,media_snapshot ON listing_submissions
  FOR EACH ROW EXECUTE FUNCTION capture_submitted_property();
--> statement-breakpoint
-- Existing actions remain append-only and have no historical acknowledgement.
ALTER TABLE listing_revision_moderation_actions
  ADD COLUMN review_binding text,
  ADD COLUMN reviewed_version integer,
  ADD CONSTRAINT reviewed_material_required CHECK (
    reviewed_version IS NOT NULL AND reviewed_version > 0 AND
    review_binding IS NOT NULL AND review_binding ~ '^[0-9a-f]{64}$'
  ) NOT VALID;
