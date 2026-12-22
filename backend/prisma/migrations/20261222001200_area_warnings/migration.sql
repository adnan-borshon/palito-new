CREATE TABLE palito.local_areas (
 user_id uuid PRIMARY KEY REFERENCES palito.users(id),
 area text NOT NULL, district text NOT NULL,
 version integer NOT NULL DEFAULT 1 CHECK (version > 0)
);
CREATE INDEX local_district ON palito.local_areas(district,area);
CREATE TABLE palito.outbreaks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 vet_id uuid NOT NULL REFERENCES palito.vet_credentials(user_id),
 area text NOT NULL, district text NOT NULL, district_wide boolean NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE palito.outbreak_revisions (
 outbreak_id uuid NOT NULL REFERENCES palito.outbreaks(id),
 version integer NOT NULL CHECK (version>0),
 state text NOT NULL CHECK (state IN ('suspected','confirmed','resolved','withdrawn')),
 disease text NOT NULL, species text NOT NULL, severity text NOT NULL,
 precaution text NOT NULL, private_finding text NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (outbreak_id,version)
);
CREATE INDEX outbreak_author ON palito.outbreaks(vet_id);
CREATE INDEX outbreak_area ON palito.outbreaks(district,area);
GRANT SELECT,INSERT,UPDATE ON palito.local_areas TO palito_runtime;
GRANT SELECT,INSERT ON palito.outbreaks,palito.outbreak_revisions TO palito_runtime;
