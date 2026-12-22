CREATE TABLE palito.calves (
  animal_id uuid PRIMARY KEY REFERENCES palito.animals(id),
  mother_id uuid REFERENCES palito.animals(id),
  origin text NOT NULL CHECK (origin IN ('born','purchased')),
  birth_weight numeric(8,3) CHECK (birth_weight > 0),
  matured_at timestamptz,
  CHECK (animal_id <> mother_id)
);
CREATE INDEX calves_mother_idx ON palito.calves(mother_id);
CREATE TABLE palito.growth_measurements (
  animal_id uuid NOT NULL REFERENCES palito.calves(animal_id),
  version integer NOT NULL CHECK (version > 0),
  kg numeric(8,3) NOT NULL CHECK (kg > 0),
  measured_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (animal_id, version)
);
GRANT SELECT, INSERT ON palito.calves, palito.growth_measurements TO palito_runtime;
GRANT UPDATE (matured_at) ON palito.calves TO palito_runtime;
