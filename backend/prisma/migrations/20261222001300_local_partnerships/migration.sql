CREATE TABLE palito.investors(
  user_id uuid PRIMARY KEY REFERENCES palito.users(id),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined')),
  reviewed_by uuid REFERENCES palito.users(id),
  CHECK(reviewed_by<>user_id)
);
CREATE TABLE palito.projects(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id uuid NOT NULL REFERENCES palito.users(id),
  investor_id uuid REFERENCES palito.investors(user_id),
  district text NOT NULL,
  farm_id uuid NOT NULL REFERENCES palito.farms(id),
  title text NOT NULL,
  requested bigint NOT NULL CHECK(requested>0),
  contribution bigint NOT NULL CHECK(contribution>=0),
  terms text NOT NULL,
  months integer NOT NULL CHECK(months BETWEEN 1 AND 120),
  photo_id uuid REFERENCES palito.private_files(id),
  stage text NOT NULL DEFAULT 'open' CHECK(stage IN ('open','active','finished','cancelled')),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(farmer_id<>investor_id),
  CHECK((stage IN ('active','finished'))=(investor_id IS NOT NULL))
);
CREATE INDEX project_queue ON palito.projects(district,stage,created_at);
CREATE TABLE palito.project_animals(
 project_id uuid NOT NULL REFERENCES palito.projects(id),
 animal_id uuid NOT NULL REFERENCES palito.animals(id),
 released boolean NOT NULL DEFAULT false,
 PRIMARY KEY(project_id,animal_id)
);
CREATE UNIQUE INDEX one_partnership_per_animal ON palito.project_animals(animal_id) WHERE NOT released;
CREATE TABLE palito.project_interest(
 project_id uuid NOT NULL REFERENCES palito.projects(id),
 investor_id uuid NOT NULL REFERENCES palito.investors(user_id),
 accepted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(project_id,investor_id)
);
CREATE TABLE palito.project_updates(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES palito.projects(id),
 actor_id uuid NOT NULL REFERENCES palito.users(id),
 kind text NOT NULL CHECK(kind IN ('expense','progress','milestone','outcome')),
 note text NOT NULL,
 amount bigint CHECK(amount>=0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_timeline ON palito.project_updates(project_id,created_at);
GRANT SELECT,INSERT ON palito.investors,palito.projects,palito.project_animals,palito.project_interest,palito.project_updates TO palito_runtime;
GRANT UPDATE(status,reviewed_by) ON palito.investors TO palito_runtime;
GRANT UPDATE(stage,investor_id,version) ON palito.projects TO palito_runtime;
GRANT UPDATE(released) ON palito.project_animals TO palito_runtime;
