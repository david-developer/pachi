CREATE FUNCTION valid_property_amenities(items jsonb, kind text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE
  item jsonb;
  seen text[] := ARRAY[]::text[];
  code text;
BEGIN
  IF jsonb_typeof(items) <> 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(items) > 6 THEN RETURN false; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(items) LOOP
    IF jsonb_typeof(item) <> 'object' THEN RETURN false; END IF;
    code := item->>'id';
    IF code IS NULL OR code = ANY(seen)
      OR code NOT IN ('WATER_CONNECTION','ELECTRICITY_CONNECTION','FENCED','PARKING','BACKUP_POWER','AIR_CONDITIONING')
      OR (kind = 'LAND' AND code NOT IN ('WATER_CONNECTION','ELECTRICITY_CONNECTION','FENCED'))
      OR item->>'state' IS NULL OR item->>'state' NOT IN ('PRESENT','ABSENT')
      OR item - 'id' - 'state' <> '{}'::jsonb THEN RETURN false;
    END IF;
    seen := array_append(seen, code);
  END LOOP;
  RETURN true;
END;
$$;
--> statement-breakpoint
ALTER TABLE properties ADD COLUMN amenities jsonb NOT NULL DEFAULT '[]'::jsonb
  CONSTRAINT property_amenities_valid CHECK (valid_property_amenities(amenities, property_type::text));
--> statement-breakpoint
-- Keep pre-existing empty declarations byte-compatible with approved snapshots.
CREATE OR REPLACE FUNCTION listing_current_material_snapshot(listing uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('provider',l.provider_account_id,'relationship',l.provider_property_relationship_id,'purpose',l.purpose,
    'revision',l.current_revision_id,'offering_version',o.current_version_id,
    'property',jsonb_build_array(p.id,p.property_type,p.region,p.city,p.neighborhood,p.bedrooms,p.bathrooms,p.size_sqm,p.furnishing),
    'media',COALESCE((SELECT jsonb_agg(jsonb_build_array(lm.id,lm.media_asset_id,lm.display_order,lm.is_cover) ORDER BY lm.id) FROM listing_media lm WHERE lm.listing_id=l.id AND lm.removed_at IS NULL),'[]'::jsonb))
    || CASE WHEN p.amenities = '[]'::jsonb THEN '{}'::jsonb ELSE jsonb_build_object('amenities', p.amenities) END
  FROM listings l JOIN properties p ON p.id=l.property_id JOIN offerings o ON o.listing_id=l.id WHERE l.id=listing
$$;
